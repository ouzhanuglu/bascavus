import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { askFallback, parseFallback, stopFallback } from './fallback'

type Engine = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[0]

const TOOL = 'mcp__bascavus__bascavus'
const BAND = {
  plugin: 'bascavus',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 20 }, view: {},
  },
} as const
const ON = { options: { include_fallback: true } }
const ANSWER = 'Giriş hatasını düzelttim ve değişikliği iki dosyada tamamladım. Testleri henüz koşmadım, commit de atmadım.'
const REPLY = '[{"label":"Testleri çalıştır","note":"Bütün paket koşar."},{"label":"Commit et","note":""}]'

// Motorun yerine geçer: model yanıtını verir, kaç kez sorulduğunu ve ne gönderildiğini sayar.
const engine = (on: On, reply: string | (() => Promise<string>) = REPLY, surfaces = ['terminal'], entrypoint = 'cli') => {
  const seen = { forks: 0, sent: [] as string[], drafts: [] as { text: string; mode?: string }[], isFilled: true, drop: '' }
  on('prompt.fill', (_, e) => {
    seen.drafts.push({ text: e.text, mode: e.mode })
    return { isFilled: seen.isFilled } as never
  })
  on('model.fork', async () => {
    seen.forks += 1
    return { value: { isAnswered: true, text: typeof reply === 'string' ? reply : await reply() } } as never
  })
  on('ui.toast', () => ({ value: undefined }) as never)
  on('session.surfaces', () => ({ value: surfaces }) as never)
  on('env.get', () => ({ value: entrypoint }))
  on('command.list', () => ({ value: [] }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('turn.complete', (_, e) => ({ text: e.answer }) as never)
  on('classic.Stop', () => ({}) as never)
  on('tool.call', { tool: 'AskUserQuestion' }, () => { throw new Error('kart yok') })
  on('prompt.submit', (_, e) => {
    if (seen.drop !== '') return { drop: seen.drop }
    seen.sent.push(e.text)
    return { text: e.text, context: e.context }
  })
  return seen
}
// Tur, onu başlatan istemle birlikte gelir; istemin kökeni turun kimin olduğunu söyler.
const begin = async ($: Engine, turnId: string, kind = 'composer') => {
  await $.prompt.submit({ text: 'başla', wait: false, origin: { kind } } as never)
  await $.turn.start({ text: 'başla', turnId } as never)
}
const end = (turnId: string, more: object = {}) =>
  ({ turnId, answer: ANSWER, durationMs: 1, isAborted: false, reason: 'answer', ...more }) as never
// Öneri turu bekletmeden arkada üretilir; bitmesi için olay döngüsüne sıra verilir.
// Beklenmeyen yedek isteğinin bütün adımları bitsin: her durum okuması birkaç mikro görev sürer.
const settle = async () => { for (let i = 0; i < 1000; i += 1) await Promise.resolve() }

test('araç çağrılmadan biten turda yedek öneriler çizilir, basınca taslak olur', ON, async ($, on) => {
  const seen = engine(on)
  await begin($, 't1')
  await $.turn.complete(end('t1'))
  await settle()
  const ui = await $.ui.mount(BAND)
  expect(seen.forks).toBe(1)
  expect(await ui.find({ type: 'Text', text: /Yedek öneri/ })).toBeDefined()
  expect((await ui.find({ key: 'chip-0' }))?.text).toContain('Bütün paket koşar.')
  await ui.press({ key: 'chip-1' })
  // Metni model yazdı: kullanıcı adına gönderilmez, son söz Enter'a basandadır. Yazılmış taslak silinmez.
  expect(seen.sent).toEqual(['başla'])
  expect(seen.drafts).toEqual([{ text: 'Commit et', mode: 'insert' }])
  expect(await ui.find({ key: 'chip-1' })).toBeUndefined()
  await ui.unmount()
})

test('ayar kapalıyken model çağrılmaz', async ($, on) => {
  const seen = engine(on)
  await begin($, 't1')
  await $.turn.complete(end('t1'))
  await settle()
  expect(seen.forks).toBe(0)
})

test('araç çağrıldıysa yedek devreye girmez', ON, async ($, on) => {
  const seen = engine(on)
  await begin($, 't1')
  await $.tool.call({ tool: TOOL, options: ['A işi', 'B işi'] } as never)
  await $.turn.complete(end('t1'))
  await settle()
  expect(seen.forks).toBe(0)
})

test('reddedilen araç çağrısı yedeği kapatmaz', ON, async ($, on) => {
  const seen = engine(on)
  await begin($, 't1')
  await $.tool.call({ tool: TOOL, options: ['tek'] } as never)
  await $.turn.complete(end('t1'))
  await settle()
  expect(seen.forks).toBe(1)
})

for (const [ad, more] of [
  ['kısa yanıt', { answer: 'Tamam.' }],
  ['soruyla biten yanıt', { answer: `${ANSWER} Commit edeyim mi?` }],
  ['kalın yazılmış soru', { answer: `${ANSWER} **Commit edeyim mi?**\n` }],
  ['yarıda kesilen tur', { reason: 'aborted', isAborted: true }],
  ['alt ajan turu', { agentId: 'a1' }],
] as const) {
  test(`gereksiz yerde model çağrılmaz (${ad})`, ON, async ($, on) => {
    const seen = engine(on)
    await begin($, 't1')
    await $.turn.complete(end('t1', more))
    await settle()
    expect(seen.forks).toBe(0)
  })
}

test('çizen yüzey yoksa model çağrılmaz', ON, async ($, on) => {
  const seen = engine(on, REPLY, [])
  await begin($, 't1')
  await $.turn.complete(end('t1'))
  await settle()
  expect(seen.forks).toBe(0)
})

test('arka planda iş sürerken beklenir', ON, async ($, on) => {
  const seen = engine(on)
  await begin($, 't1')
  await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, background_tasks: [{ id: 'b1' }] } as never)
  await $.turn.complete(end('t1'))
  await settle()
  expect(seen.forks).toBe(0)
})

test('geç gelen yedek yeni turun üstüne yazılmaz', ON, async ($, on) => {
  let release = (_: string) => {}
  const seen = engine(on, () => new Promise<string>(done => { release = done }))
  await begin($, 't1')
  await $.turn.complete(end('t1'))
  await settle()
  await begin($, 't2')
  // Çağrı gerçekten yapılmış olmalı; yoksa test boşuna geçerdi.
  expect(seen.forks).toBe(1)
  release(REPLY)
  await settle()
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ key: 'chip-0' })).toBeUndefined()
  await ui.unmount()
})

test('model hatası turu bozmaz, çip çizilmez', ON, async ($, on) => {
  engine(on, () => Promise.reject(new Error('ağ yok')))
  await begin($, 't1')
  expect((await $.turn.complete(end('t1'))).text).toBe(ANSWER)
  await settle()
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ key: 'chip-0' })).toBeUndefined()
  await ui.unmount()
})

test('yanıt ayrıştırma: boş, bozuk ve güvensiz öneri düşer', () => {
  expect(parseFallback('[]')).toBeNull()
  expect(parseFallback('öneri yok')).toBeNull()
  expect(parseFallback('[{"label":"tek"}]')).toBeNull()
  expect(parseFallback('[bozuk]')).toBeNull()
  // Basılan çip doğrudan istem olur: komut çalıştıran öneri alınmaz.
  expect(parseFallback('[{"label":"/clear"},{"label":"! rm -rf x"},{"label":"A işi"},{"label":"B işi"}]')?.options).toEqual(['A işi', 'B işi'])
  // Görünmeyen karakter gönderilecek metinde kalmaz.
  expect(parseFallback('[{"label":"A\\u200b işi"},{"label":"B\\u001b[31m işi"}]')?.options).toEqual(['A işi', 'B[31m işi'])
  expect(parseFallback('[{"label":"A \\udb40\\udc41"},{"label":"B"},{"label":"C"}]')?.options).toEqual(['B', 'C'])
  // Yinelenen ve dörtten fazlası atılır.
  expect(parseFallback('```json\n[{"label":"a"},{"label":"A"},{"label":"b"},{"label":"c"},{"label":"d"},{"label":"e"}]\n```')?.options).toEqual(['a', 'b', 'c', 'd'])
})

test('geç gelen çip rakam tuşuyla seçilmez', ON, async ($, on) => {
  engine(on)
  await begin($, 't1')
  await $.turn.complete(end('t1'))
  await settle()
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    const chip = await ui.find({ key: 'chip-0' })
    expect(chip).toBeDefined()
    expect(chip?.props.hotkey).toBeUndefined()
    // Basılamayan rakam metinde de yazmaz.
    expect(chip?.text).not.toContain('1.')
    await ui.unmount()
  }
})

test('taslak yazılamazsa çipler kalır', ON, async ($, on) => {
  const seen = engine(on)
  seen.isFilled = false
  await begin($, 't1')
  await $.turn.complete(end('t1'))
  await settle()
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'chip-0' })
  expect(await ui.find({ key: 'chip-0' })).toBeDefined()
  await ui.unmount()
})

test('yedek öneri sonraki tura taşınmaz', ON, async ($, on) => {
  engine(on)
  await begin($, 't1')
  await $.turn.complete(end('t1'))
  await settle()
  await begin($, 't2')
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ key: 'old-toggle' })).toBeUndefined()
  await ui.unmount()
})

for (const kind of ['task-notification', 'scheduled-trigger', 'peer']) {
  test(`kullanıcının başlatmadığı turda model çağrılmaz (${kind})`, ON, async ($, on) => {
    const seen = engine(on)
    await begin($, 't1', kind)
    await $.turn.complete(end('t1'))
    await settle()
    expect(seen.forks).toBe(0)
  })
}

test('istemsiz başlayan tur öncekinin kökenini almaz', ON, async ($, on) => {
  const seen = engine(on)
  await begin($, 't1')
  await $.turn.start({ text: '', turnId: 't2' } as never)
  await $.turn.complete(end('t2'))
  await settle()
  expect(seen.forks).toBe(0)
})

test('zamanlanmış iş beklerken model çağrılmaz', ON, async ($, on) => {
  const seen = engine(on)
  await begin($, 't1')
  await $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, session_crons: [{ id: 'c1' }] } as never)
  await $.turn.complete(end('t1'))
  await settle()
  expect(seen.forks).toBe(0)
})

test('görünmeyen ve boş çizilen karakter temizlenir, kesme harfi bölmez', () => {
  const blanks = ['\u3164', '\u115f', '\u1160', '\uffa0', '\u034f', '\u2800', '\u202e', '\u2066']
  for (const one of blanks)
    expect(parseFallback(JSON.stringify([{ label: `A${one}${one} işi` }, { label: 'B' }]))?.options).toEqual(['A işi', 'B'])
  const long = parseFallback(JSON.stringify([{ label: 'a'.repeat(118) + '😀😀😀' }, { label: 'B' }]))?.options[0] ?? ''
  expect(/\p{Cs}/u.test(long)).toBe(false)
  expect(long.endsWith('…')).toBe(true)
})

// Kart açılamayan turda verilen iki öneri sonraki tura kalan olarak taşınır.
const withOld = async ($: Engine) => {
  await begin($, 't1')
  await $.tool.call({ tool: TOOL, options: ['Eski iş A', 'Eski iş B'] } as never)
  await $.turn.complete(end('t1'))
  await begin($, 't2')
}

test('önceki turdan kalanlar görünürken model çağrılmaz', ON, async ($, on) => {
  const seen = engine(on)
  await withOld($)
  await $.turn.complete(end('t2'))
  await settle()
  // Kullanıcı o satırı kullanıyor olabilir; geç gelen yanıt işaretlerini ve yazdığını silerdi.
  expect(seen.forks).toBe(0)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'old-toggle' }))?.props.label).toBe('▸ Önceki turdan (2)')
  await ui.unmount()
})

test('çipten başlayan tur kullanıcınındır', ON, async ($, on) => {
  const seen = engine(on)
  await withOld($)
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'old-toggle' })
  await ui.press({ key: 'chip-0' })
  expect(seen.sent.at(-1)).toBe('Eski iş A')
  await $.turn.start({ text: 'Eski iş A', turnId: 't3' } as never)
  await $.turn.complete(end('t3'))
  await settle()
  expect(seen.forks).toBe(1)
  await ui.unmount()
})

test('gönderilemeyen çip sonraki turu kullanıcının saydırmaz', ON, async ($, on) => {
  const seen = engine(on)
  await withOld($)
  seen.drop = 'kapalı'
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'old-toggle' })
  await ui.press({ key: 'chip-0' })
  await ui.press({ key: 'dismiss' })
  await $.turn.start({ text: '', turnId: 't3' } as never)
  await $.turn.complete(end('t3'))
  await settle()
  expect(seen.forks).toBe(0)
  await ui.unmount()
})

test('sırada istem beklerken model çağrılmaz', ON, async ($, on) => {
  const seen = engine(on)
  await begin($, 't1')
  await $.prompt.submit({ text: 'sıradaki iş', wait: true, turnId: 't1', origin: { kind: 'composer' } } as never)
  await $.turn.complete(end('t1'))
  await settle()
  expect(seen.forks).toBe(0)
})

test('sırada bekleyen istemin kendi turunda yedek öneri çıkar', ON, async ($, on) => {
  const seen = engine(on)
  await begin($, 't1')
  await $.prompt.submit({ text: 'sıradaki iş', wait: true, turnId: 't1', origin: { kind: 'composer' } } as never)
  // Araya düşen bildirim, bekleyen istemin kullanıcıya ait olduğunu unutturmaz.
  await $.prompt.submit({ text: 'bitti', wait: false, turnId: 't1', origin: { kind: 'task-notification' } } as never)
  await $.turn.complete(end('t1'))
  await settle()
  expect(seen.forks).toBe(0)
  await $.turn.start({ text: 'sıradaki iş', turnId: 't2' } as never)
  await $.turn.complete(end('t2'))
  await settle()
  expect(seen.forks).toBe(1)
})

test('süren yedek isteği kesilebilir', async () => {
  // Deneme motoru kesme sinyalini iletmez; bu yüzden istek doğrudan taklit edilir.
  const logs: string[] = []
  const fork = (_: unknown, { signal }: { signal: AbortSignal }) => new Promise((_done, fail) => {
    signal.addEventListener('abort', () => fail(new Error('kesildi')))
  })
  const asked = askFallback({ model: { fork }, ui: { log: (text: string) => logs.push(text) } } as never)
  stopFallback()
  expect(await asked).toBe(null)
  expect(logs).toEqual(['yedek öneri alınamadı: Error: kesildi'])
})

test('dil ayarı yedek önerinin başlığını da zorlar', { options: { include_fallback: true, language: 'en' } }, async ($, on) => {
  engine(on)
  await begin($, 't1')
  await $.turn.complete(end('t1'))
  await settle()
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Text', text: /Fallback: what's next/ })).toBeDefined()
  await ui.unmount()
})
