import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { ChipSet } from '../types'
import { afterCard, askCard, describe } from './card'
import { askFallback, canDraw, isEligible, isFromUser, stopFallback } from './fallback'
import { pickLang, textsOf } from './labels'
import { carry, freshCount, withLeftovers } from './leftover'
import { takeover } from './takeover'
import {
  cleanOptions,
  cleanSubs,
  flat,
  isPlanShaped,
  MAX_OPTIONS,
  numbered,
  promptTip,
  route,
  searchSkills,
} from './tips'

const TOOL = 'mcp__bascavus__bascavus'

const chips = atom({ plugin: 'bascavus', key: 'chips' } as const, null)
// Diğer alanına yazılan metin. Çizimde okunmaz: her tuşta yeniden çizim imleci oynatabilir.
const draft = atom({ plugin: 'bascavus', key: 'draft' } as const, '')
const isJoined = atom({ plugin: 'bascavus', key: 'isJoined' } as const, false)

// Süren tur: kullanıcı başlatmadıysa, araç çağrıldıysa ya da iş beklemedeyse yedek öneri istenmez.
const turn = atom({ plugin: 'bascavus', key: 'turn' } as const, null)
// Sıradaki turu kullanıcının istemi mi başlatıyor; istemsiz başlayan tur kullanıcının sayılmaz.
const isAsked = atom({ plugin: 'bascavus', key: 'isAsked' } as const, false)

const RULE = `# Başçavuş: closing a turn
When a finished reply leaves real next steps, first write the complete final reply as ordinary text, then call the \`${TOOL}\` tool once, as the very last thing. It opens the app's own question card under your reply and waits for the user, so everything they need to choose must already be written above it. For this tool alone, that order replaces any instruction to put the answer after the last tool call or to end with a closing question: do not list the options in the reply and do not end it with a question; the question belongs in the \`question\` field. Pass 2 to ${MAX_OPTIONS} options in the user's language: short imperative labels, most likely first, never an irreversible one first. Give each option a \`subtitles\` entry of one or two sentences saying what choosing it does and what it costs. multi=true when several can be done together. The answer comes back as the tool result and is the user's next instruction: carry it out in the same turn without repeating the reply, and close that work the same way. When the result says the card was closed, start nothing and end with one short plain sentence. When the result says chips were registered or gives a list, follow what it says. Pass query when the task could use a skill you did not load, and prompt with the user's own wording when their request was thin or plan-shaped. Options the user did not choose stay in a folded row above the prompt box until the next turn: do not repeat them, and name in \`done\` those that got finished or made pointless. Skip the call when nothing is left to choose, and in subagents. A decision that blocks the work, or an approval, is still asked the usual way, and then this tool is not called.`

const DESCRIPTION = `Offer next steps in the app's own question card, suggest installed skills for the task, and name the model tier it deserves. Write the full final reply first, then call this once as the very last thing, with 2 to ${MAX_OPTIONS} short imperative options, most likely first, and a one or two sentence subtitle for each. It waits for the user; the answer comes back as the result and is their next instruction. Do not repeat the options in prose and do not end the reply with a question.`

const SCHEMA = {
  type: 'object',
  properties: {
    options: {
      type: 'array',
      items: { type: 'string' },
      minItems: 2,
      maxItems: MAX_OPTIONS,
      description:
        'Short imperative next steps, most likely first, a few words each. The card always lets the user type their own answer, so never add an "other" option.',
    },
    subtitles: {
      type: 'array',
      items: { type: 'string' },
      maxItems: MAX_OPTIONS,
      description: 'One entry per option, in the same order: one or two sentences on what choosing it does and what it costs. Drawn under the label.',
    },
    question: { type: 'string', description: 'The decision in one or two sentences, ending in a question mark, shown at the top of the card. It goes here, not in the reply.' },
    multi: {
      type: 'boolean',
      description: 'True when several options can be done together.',
    },
    done: {
      type: 'array',
      items: { type: 'string' },
      description:
        "Options offered earlier, word for word, that got finished or made pointless. The rest stay in the folded row.",
    },
    query: { type: 'string', description: 'What the task needs, for the skill suggestion.' },
    route: { type: 'string', description: 'The request to classify for a model tier. Defaults to query.' },
    prompt: {
      type: 'string',
      description: "The user's request as they wrote it, when it reads thin, ambiguous or like a plan. A one-line tip comes back.",
    },
  },
  required: ['options'],
}

const GRILL_SKILLS = ['grill-me', 'superpowers:brainstorming', 'turbocharge:brainstorm']

export const register: Register = (on, options) => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'bascavus',
      title: 'Başçavuş',
      description: DESCRIPTION,
      inputSchema: SCHEMA,
      isDeferred: false,
    })
    return next(e)
  })

  // Alt ajan kullanıcıya çip gösteremez; aracı ona sunma.
  on('tool.offer', { tool: TOOL }, ($, e, next) =>
    e.agentId === undefined ? next(e) : { isOffered: false },
  )

  on('prompt.compose', async ($, e, next) => {
    const { sections } = await next(e)
    if (!e.tools.includes(TOOL)) return { sections }
    return { sections: [...sections, { id: 'bascavus:rule', text: RULE, scope: 'session' }] }
  })

  // Mod oturuma sonradan geldiyse kural sistem isteminde yoktur: bir kez bağlam ekle.
  on('prompt.submit', async ($, e, next) => {
    // Süren tura düşen bildirim, kullanıcının sırada bekleyen istemini silmesin.
    const isMine = isFromUser(e)
    if (isMine || e.turnId === undefined) await update($, isAsked, () => isMine)
    if (e.command || (await read($, isJoined))) return next(e)
    // Konuşmayla saklanır: sürdürülen oturum yeni süreçtir, not ikinci kez eklenmesin.
    await update($, isJoined, () => true, { lasts: 'transcript' })
    const turns = await $.session.turns()
    if (turns === 0) return next(e)
    const note = await takeover($, turns, TOOL, {
      recordDir: String(options.record_dir ?? ''),
      isNested: options.scan_nested === true,
    })
    return next({ ...e, context: [...(e.context ?? []), note] })
  })

  // Yeni tur başladı: biten turun gönderilmeyen önerileri bir tur daha kalır.
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      // Önce tur kaydı değişir: süren yedek isteği dönerse eski turun önerisini yazamasın.
      stopFallback()
      const isMine = await read($, isAsked)
      await update($, turn, () => ({ id: e.turnId, isSettled: !isMine }))
      await update($, isAsked, () => false)
      await update($, chips, now => carry(now, e.text))
      // Diğer metni taşınmaz: kalsaydı kalan çiplerle ikinci kez giderdi.
      await update($, draft, () => '')
    }
    return next(e)
  })

  // Arka planda ya da zamanlanmış iş varken durmak bitiş değildir: iş dönünce tur yeniden başlar.
  on('classic.Stop', async ($, e, next) => {
    if ((e.background_tasks?.length ?? 0) + (e.session_crons?.length ?? 0) > 0) await update($, turn, now => now && { ...now, isSettled: true })
    return next(e)
  })

  // Claude aracı çağırmadan bitirdiyse, ayar açıksa önerileri arkada üretip çip olarak çizer.
  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    if (options.include_fallback !== true || !isEligible(e)) return result
    const isOpen = async () => {
      const now = await read($, turn)
      // Sırada kullanıcının istemi varsa yeni tur hemen başlar, öneri boşa giderdi.
      return now !== null && now.id === e.turnId && !now.isSettled && !(await read($, isAsked))
    }
    // Önceki turdan kalanlar zaten öneri gösteriyor; geç gelen yanıt, kullanılan satırın üstüne yazmasın.
    if ((await read($, chips)) !== null || !(await isOpen()) || !(await canDraw($))) return result
    // Beklenmez: tur hemen kapanır. Bu arada yeni tur başladıysa geç kalan öneri atılır.
    void (async () => {
      const set = await askFallback($, options.language)
      if (set !== null && (await isOpen())) await update($, chips, () => set)
    })().catch(error => $.ui.log(`yedek öneri çizilemedi: ${String(error)}`, { to: 'debug' }))
    return result
  })

  // Kendi kartımıza açıklama satırlarını ekler; başka soruya dokunmaz.
  on('tool.call', { tool: 'AskUserQuestion' }, ($, e, next) => next(describe(e) as typeof e))

  on('tool.run', { tool: TOOL }, async ($, e) => {
    const input = e as unknown as Record<string, unknown>
    const labels = cleanOptions(input.options)
    if ('error' in labels) return { deny: `bascavus: nothing done: ${labels.error}` }

    await update($, turn, now => now && { ...now, isSettled: true })

    const subs = cleanSubs(input.subtitles, labels.length)
    const question = flat(input.question)
    const query = flat(input.query)
    const asked = flat(input.prompt)
    const lines: string[] = []

    const wantsSkills = options.include_skills !== false && query !== ''
    const wantsPrompt = options.include_prompt !== false && asked !== ''
    const skills =
      wantsSkills || wantsPrompt
        ? (await $.command.list()).filter(one => one.source === 'user' || one.source === 'plugin')
        : []

    if (wantsPrompt) {
      const lang = pickLang(options.language, asked)
      lines.push(promptTip(asked, lang))
      const grill = GRILL_SKILLS.find(name => skills.some(one => one.name === name))
      if (grill && isPlanShaped(asked))
        lines.push(`${grill}: ${textsOf(lang).grill}`)
    }
    if (wantsSkills) {
      const limit = Math.max(1, Number(options.max_skill_rows ?? 3) || 3)
      lines.push(`skills: ${searchSkills(query, skills, limit).join(', ') || 'none'}`)
    }
    const task = flat(input.route) || query || question
    if (options.include_route !== false && task !== '') lines.push(route(task))

    const done = Array.isArray(input.done) ? input.done.map(flat).filter(one => one !== '') : []
    // Etiketler, seçenekleri Claude hangi dilde yazdıysa o dildedir: kullanıcının dili odur.
    const lang = pickLang(options.language, [question, ...labels, ...subs].join('\n'))
    const fresh: ChipSet = { options: labels, subs, multi: input.multi === true, question, picked: [], other: '', lang }
    const set = withLeftovers(fresh, await read($, chips), done)
    await update($, draft, () => '')
    const hasSurface = await canDraw($)
    // Asıl yol uygulamanın kendi kartıdır; çip satırı yalnız kart açılamazsa kullanılır.
    const outcome = hasSurface ? await askCard($, fresh) : null
    // Kapatma da loglanır: motor nedenini ayrı bir türle değil, yalnız metinle verir.
    if (outcome !== null && outcome.kind !== 'answered')
      $.ui.log(`soru kartı ${outcome.kind === 'closed' ? 'kapatıldı' : 'açılamadı'}: ${outcome.reason}`, { to: 'debug' })
    if (outcome?.kind === 'answered') {
      await update($, chips, () => afterCard(set, outcome.answer))
      lines.push(
        `The user answered: ${outcome.answer}`,
        'This is their next instruction. Carry it out now, in this same turn, without repeating the reply above the card.',
      )
      return { result: lines.join('\n') }
    }
    if (outcome?.kind === 'closed') {
      await update($, chips, () => afterCard(set, ''))
      lines.push('The user closed the card without choosing. Start none of the options; end with one short plain sentence.')
      return { result: lines.join('\n') }
    }
    await update($, chips, () => set)
    if (hasSurface) {
      // Soruyla ya da listeyle biten yanıtta uygulama kendi düğmelerini çizip çipleri kapatır.
      lines.push(
        `options: ${labels.length} chips registered; they show above the prompt box when the turn ends. End the reply with a plain statement: no list of these options and no closing question. Either one makes the desktop app draw its own buttons, which hide the chips.`,
      )
      const old = set.options.slice(labels.length)
      if (old.length > 0) lines.push(`also offered, folded under "${textsOf(lang).old}", left from the previous turn: ${old.join('; ')}`)
    } else {
      lines.push(
        'options: nothing draws chips in this session; end your reply with this numbered list:',
        numbered(labels, subs, question),
      )
    }
    return { result: lines.join('\n') }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const set = await read($, chips)
    const { hasSurvey, isWorking, view } = e.props
    if (set === null || set.sent !== undefined || hasSurvey || isWorking || view.agentId !== undefined) return next(e)

    const { Box, Button, Input, Text } = $.ui.resolve(e)
    // Eski sürümden kalan kayıtta dil yoktur; eldeki seçeneklerden bulunur.
    const texts = textsOf(set.lang ?? pickLang(options.language, [...set.options, ...set.subs].join('\n')))

    const send = async (labels: string[], typed = '') => {
      const other = typed.trim()
      const parts = other === '' ? labels : [...labels, other]
      if (parts.length === 0) return
      // Silmek yerine gizle: tur başlarken kalanlar gönderilenlere bakılarak bulunur.
      await update($, chips, () => ({ ...set, sent: parts }))
      // Eklentinin kendi gönderimi prompt.submit kancasına düşmez; turu kullanıcının başlattığı burada yazılır.
      await update($, isAsked, () => true)
      // Gönderim düşerse ya da hata verirse çipler gizli kalmasın, geri gelsin.
      const failure = await $.prompt.submit({
        text: parts.join('\n'),
        asUser: true,
        consent: `${texts.consent}: ${parts.join(' + ')}`.slice(0, 4000),
      }).then(sent => sent.drop, error => String(error))
      if (failure !== undefined) {
        await update($, chips, () => ({ ...set, other: typed }))
        await update($, isAsked, () => false)
        $.ui.toast(`${texts.notSent}: ${failure}`)
      }
    }
    // Yedek öneriyi kullanıcı istemedi, metnini model yazdı: göndermek yerine taslak olur, son söz
    // Enter'a basandadır. Kutuda yazılı metin silinmesin diye imlece eklenir.
    const isDraft = set.isDraft === true
    const fill = async (label: string) => {
      const failure = await $.prompt.fill({ text: label, mode: 'insert' })
        .then(box => (box.isFilled ? undefined : box.refusal ?? texts.boxClosed), error => String(error))
      if (failure === undefined) await update($, chips, () => null)
      else $.ui.toast(`${texts.notDrafted}: ${failure}`)
    }
    const press = (label: string, index: number) => {
      if (isDraft) return fill(label)
      return set.multi ? toggle(index) : send([label])
    }
    const picked = set.picked.map(index => set.options[index] ?? '')
    const toggle = async (index: number) => {
      const other = await read($, draft)
      await update($, chips, now =>
        now && {
          ...now,
          other,
          picked: now.picked.includes(index)
            ? now.picked.filter(one => one !== index)
            : [...now.picked, index].sort((a, b) => a - b),
        },
      )
    }

    const isDesktop = e.surface === 'desktop'
    const fresh = freshCount(set)
    // Kalanlar kapalı gelir: asıl olan bu turun önerileridir, eskiler istenince açılır.
    const old = set.options.length - fresh
    const isOpen = set.isOpen === true
    const isShown = (index: number) => index < fresh || isOpen
    const hasChips = fresh > 0 || isOpen
    const flip = async () => {
      // Yeniden çizim Diğer alanını saklanan değere döndürür; yazılanı koru.
      const other = await read($, draft)
      await update($, chips, now => now && { ...now, other, isOpen: !now.isOpen })
    }
    const kind = set.multi ? texts.many : texts.one

    // Masaüstünde metin tutan düğme ince ve tek satırdır, sığmayanı keser; içine Box konan
    // düğme karta dönüşür ve satır alır. Açıklama ya da sığmayan etiket varsa hepsini kart
    // çiz ki boyları karışmasın. Harf, sütundan (rakam genişliği) ortalama %15 dardır.
    const room = e.props.bodyColumns - 8
    const isCard = isDesktop && set.options.some((label, index) => isShown(index) && (
      Boolean(set.subs[index]) || (label.length + (index === 0 && fresh > 0 ? texts.chipTag.length + 1 : 0) + (set.multi ? 2 : 0)) * 0.85 > room))
    // İnce düğme satırdan üstte ve altta 4px taşar, aralığı o yüzden bir adım büyüktür.
    const gap = isDesktop && !isCard ? 'md' : 'xs'

    const chip = (label: string, index: number) => {
      const isPicked = set.picked.includes(index)
      // Masaüstü kısayol rakamını rozet olarak çizer; metne ikinci kez yazma. Yedek öneri sonradan belirir:
      // rakamı olsaydı o an yazılan ilk rakam onu seçerdi.
      const text = `${isPicked ? '✓ ' : ''}${isDesktop || isDraft ? '' : `${index + 1}. `}${label}`
      const tag = index === 0 && fresh > 0
        ? <Text {...(isPicked ? { dimColor: true } : { color: 'suggestion' })}>{texts.chipTag}</Text>
        : null
      const sub = set.subs[index] ?? ''
      return (
        <Button
          key={`chip-${index}`}
          {...(isDraft ? {} : { hotkey: `${index + 1}` })}
          variant={isPicked ? 'primary' : 'secondary'}
          onPress={() => press(label, index)}
        >
          {isCard ? (
            <Box flexDirection="column">
              <Text>{text}{tag}</Text>
              {sub === '' ? null : <Text size="caption" dimColor>{sub}</Text>}
            </Box>
          ) : text}
          {isCard ? null : tag}
          {isCard || sub === '' ? null : <Text dimColor> {sub}</Text>}
        </Button>
      )
    }

    // Masaüstü kök satırın son öğesi olan Kapat'ı küçük × çizer; bunun için kökte gap'ten
    // başka prop olmamalı ve Kapat doğrudan kökün çocuğu olmalı.
    return (
      <Box gap="sm">
        <Box key="body" flexDirection="column" gap="sm" flexGrow={1} flexShrink={1} minWidth={0}>
          {hasChips && (
            <Box key="header" gap="sm" alignItems="center">
              {set.question !== '' && <Text>{set.question}</Text>}
              <Text size="caption" dimColor>{e.surface === 'terminal' ? `(${kind})` : kind}</Text>
            </Box>
          )}
          {fresh > 0 && (
            <Box key="chips" flexDirection="column" gap={gap} alignItems="flex-start">
              {set.options.slice(0, fresh).map((label, index) => chip(label, index))}
            </Box>
          )}
          {old > 0 && (
            <Box key="old" flexDirection="column" gap={gap} alignItems="flex-start">
              <Button
                key="old-toggle"
                plain
                dimColor
                label={`${isOpen ? '▾' : '▸'} ${texts.old} (${old})`}
                onPress={flip}
              />
              {isOpen && set.options.slice(fresh).map((label, index) => chip(label, fresh + index))}
            </Box>
          )}
          {/* Tek seçimde alan yok: kendi cevabını istem kutusuna yazar. */}
          {set.multi && hasChips && (
            <Box key="other-row" gap="xs" marginTop="xs" alignItems="center">
              <Input
                key="other"
                label={texts.other}
                placeholder={texts.otherHint}
                value={set.other}
                {...(isDesktop ? {} : { submitLabel: texts.submit })}
                onInput={value => update($, draft, () => value)}
                onSubmit={value => send(picked, value)}
              />
              <Button
                key="send"
                variant={picked.length > 0 ? 'primary' : 'secondary'}
                label={picked.length > 0 ? `${texts.send} (${picked.length})` : texts.send}
                onPress={async () => send(picked, await read($, draft))}
              />
            </Box>
          )}
        </Box>
        <Button key="dismiss" role="dismiss" label={texts.close} onPress={() => update($, chips, () => null)} />
      </Box>
    )
  })
}
