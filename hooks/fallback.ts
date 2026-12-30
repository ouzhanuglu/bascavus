import type { Args, EngineInterface } from 'claude-code'

import type { ChipSet } from '../types'
import { pickLang, textsOf } from './labels'
import { cleanOptions, cleanSubs, flat, MAX_OPTIONS } from './tips'

/** Bundan kısa yanıtın ardından öneri istenmez: "Tamam." için model çağrısı israftır. */
const MIN_ANSWER_CHARS = 80

// Metin Unicode etiket karakteri taşıyorsa tümüyle atılır: görünmez talimat gizlemekten başka işe yaramaz.
const TAG_CHARACTERS = /[\u{E0000}-\u{E007F}]/u
// Hangul dolgusu ve boş Braille harf sayılır ama boş çizilir; uzun boşluk kalan metni ekrandan taşırabilir.
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\u2800\p{Cf}\p{Cn}\p{Co}\p{Cs}\p{Variation_Selector}]|(?!\s)\p{Cc}/gu
// Basılan çip istem kutusuna yazılır; komut, kabuk ve hafıza kısayoluyla başlayan öneri alınmaz.
const SHORTCUT = /^[/!#]/
// Kapanıştaki kalın, tırnak ya da parantez işareti soruyu gizlemesin.
const ENDS_ASKING = /[?？][\s*_`"'”’)\]]*$/

// Araç yok ve uzun düşünme yok: efor vermek bazı modellerde önbelleği baştan yazdırırdı.
const PROMPT = `Do not continue the task and do not call tools. Answer straight away, without thinking it over.
The turn ended without offering the user next steps. List the 2 to ${MAX_OPTIONS} most useful next steps for this conversation, most likely first, never an irreversible one first. Write them in the user's language as short imperative labels that make sense when sent alone as a prompt. Do not start one with "/", "!" or "#". Add a one-sentence note on what it does and costs.
If the work is finished, or the reply is waiting for the user's approval or answer, return [].
Answer with ONLY a JSON array: [{"label":"…","note":"…"}]`

const clean = (value: unknown): string => {
  const text = typeof value === 'string' ? value : ''
  return TAG_CHARACTERS.test(text) ? '' : flat(text.replace(UNSEEN, ''))
}

// Yanıtın içindeki JSON dizisini bulur; dizi yoksa ya da bozuksa öneri yoktur.
const readList = (reply: string): unknown[] => {
  const from = reply.indexOf('[')
  const to = reply.lastIndexOf(']')
  if (from === -1 || to <= from) return []
  try {
    const parsed: unknown = JSON.parse(reply.slice(from, to + 1))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** Model yanıtını çip kümesine çevirir. İkiden az geçerli öneri kalırsa null döner. `setting` dil ayarıdır. */
export const parseFallback = (reply: string, setting?: unknown): ChipSet | null => {
  const rows = readList(reply)
    .map(row => (typeof row === 'object' && row !== null ? (row as { label?: unknown; note?: unknown }) : {}))
    .map(row => ({ label: clean(row.label), note: clean(row.note) }))
    .filter(row => row.label !== '' && !SHORTCUT.test(row.label))
  const key = (label: string) => label.toLocaleLowerCase('tr')
  const unique = rows
    .filter((row, index) => rows.findIndex(one => key(one.label) === key(row.label)) === index)
    .slice(0, MAX_OPTIONS)
  const options = cleanOptions(unique.map(row => row.label))
  if ('error' in options) return null
  const subs = cleanSubs(unique.map(row => row.note), options.length)
  const lang = pickLang(setting, [...options, ...subs].join('\n'))
  return { options, subs, multi: false, lang, question: textsOf(lang).fallback, picked: [], other: '', isDraft: true }
}

/** İstemi kullanıcı mı verdi: bildirim, zamanlanmış iş ya da başka oturum başlattıysa ekranda bekleyen yoktur. */
export const isFromUser = ({ origin }: Args<'prompt.submit'>): boolean =>
  origin.kind === 'composer' || origin.kind === 'bridge' || origin.kind === 'sdk' ||
  (origin.kind === 'plugin' && origin.asUser === true)

/** Bu tur sonu yedek öneriye uygun mu: ana konuşmada, tamamlanmış ve soru sormayan bir yanıt. */
export const isEligible = (e: Args<'turn.complete'>): boolean =>
  e.agentId === undefined &&
  e.reason === 'answer' &&
  e.answer.trim().length >= MIN_ANSWER_CHARS &&
  !ENDS_ASKING.test(e.answer)

/** Çip ya da kart çizecek bir yer var mı. */
export async function canDraw($: EngineInterface): Promise<boolean> {
  // Masaüstü uygulaması ilk çizim isteğinde bağlanır, yani araç çalışırken yüzey listesi
  // boş olabilir; onu `claude -p`den giriş noktası ayırır.
  const surfaces = await $.session.surfaces()
  return surfaces.length > 0 || (await $.env.get('CLAUDE_CODE_ENTRYPOINT')) === 'claude-desktop'
}

// Süren yedek isteği. Yeni tur başlayınca kesilir ki atılacak yanıta kota harcanmasın.
let running: AbortController | null = null

export const stopFallback = (): void => running?.abort()

/** Konuşmayı gören modelden önerileri ister. Hata kullanıcıyı durdurmaz, nedeni loga yazılır. */
export async function askFallback($: EngineInterface, setting?: unknown): Promise<ChipSet | null> {
  const mine = new AbortController()
  running = mine
  try {
    const reply = await $.model.fork({ prompt: PROMPT }, { signal: mine.signal })
    if (reply.isAnswered) return parseFallback(reply.text, setting)
    $.ui.log(`yedek öneri alınamadı: ${reply.reason}`, { to: 'debug' })
  } catch (error) {
    $.ui.log(`yedek öneri alınamadı: ${String(error)}`, { to: 'debug' })
  } finally {
    if (running === mine) running = null
  }
  return null
}
