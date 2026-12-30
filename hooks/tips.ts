// Yerel öneriler: prompt, plan sıkıştırma, model tier, skill. Ağ ve LLM çağrısı yok.

import type { Lang } from '../types'
import { langOf, textsOf } from './labels'

// Uygulamanın soru kartı en çok dört seçenek alır; "Something else" satırını kendi ekler.
export const MAX_OPTIONS = 4
const MAX_OPTION_CHARS = 120
const MAX_SUBTITLE_CHARS = 300

export type Skill = { name: string; description: string }

export const flat = (value: unknown): string =>
  String(value ?? '').replace(/\s+/g, ' ').trim()

// Seçenekleri temizler: tek boşluk, kırpma, yinelenenleri atma, 2-4 sınırı.
export function cleanOptions(raw: unknown): string[] | { error: string } {
  const list = typeof raw === 'string' ? raw.split('\n') : raw
  if (!Array.isArray(list)) return { error: 'options must be a list of 2-4 strings' }
  const out = list
    .map(flat)
    .filter(text => text !== '')
    // Kod noktasıyla kesilir: birimle kesmek emojiyi ortadan bölüp bozuk karakter bırakırdı.
    .map(text => {
      const points = [...text]
      return points.length > MAX_OPTION_CHARS
        ? points.slice(0, MAX_OPTION_CHARS - 1).join('').trimEnd() + '…'
        : text
    })
  // Kart aynı etiketi iki kez kabul etmez; açıklamalar kaymasın diye eleme değil ret.
  if (new Set(out.map(one => one.toLocaleLowerCase('tr'))).size !== out.length)
    return { error: 'every option needs a different label, at least 2 of them' }
  if (out.length < 2) return { error: 'at least 2 options are required' }
  if (out.length > MAX_OPTIONS)
    return { error: `at most ${MAX_OPTIONS} options fit the card` }
  return out
}

export function cleanSubs(raw: unknown, count: number): string[] {
  const list = Array.isArray(raw) ? raw : []
  return Array.from({ length: count }, (_, i) =>
    flat(list[i]).slice(0, MAX_SUBTITLE_CHARS),
  )
}

const words = (text: string): string[] => text.split(' ').filter(Boolean)

// JS'in \w'si Türkçe harfleri tanımaz; kelime sınırı elle yazılır.
const W = '[\\p{L}\\p{N}_]'
const whole = (list: string): RegExp =>
  new RegExp(`(?<!${W})(${list})(?!${W})`, 'iu')

const GRILL =
  /(?<![\p{L}\p{N}_])(plan|tasar|mimar|migra|şema|schema|refactor|architecture|ödeme|payment|auth(?!or))/u

export const isPlanShaped = (text: string): boolean =>
  GRILL.test(text.toLowerCase()) || words(text).length > 40

const ACTION = whole(
  'ekle|düzelt|kaldır|yaz|kur|taşı|yenile|incele|test et|çevir|temizle|refactor|fix|add|remove|rename|write|create|update|implement|delete|move',
)
const PATH = /[\w./-]+\.(?:php|tsx?|js|py|md|sql|json|ya?ml|css|html)\b|@[\w./-]+/
const FORMAT = whole('json|tablo|madde madde|kısa|uzun|başlık|rapor|özet|diff|patch|short|summary|report')
const LIMITS = whole(
  'sadece|dokunma|değiştirme|kapsam|kısıt|bütçe|en fazla|without|only|do not|don[\'’]t|at most|keep',
)
const ACCEPT = whole(
  'test|doğrula|çalıştır|kabul|kanıt|verify|assert|build|typecheck|tests|passes',
)

// İstem için tek satır: eksik parçaları, verilen dilde ya da istemin kendi dilinde adlandırır.
export function promptTip(text: string, lang: Lang = langOf(text)): string {
  const texts = textsOf(lang)
  if (words(text).length < 6)
    return texts.short
  const gaps = [
    !ACTION.test(text) && texts.action,
    !PATH.test(text) && texts.path,
    !ACCEPT.test(text) && texts.accept,
    !FORMAT.test(text) && texts.format,
    !LIMITS.test(text) && texts.limits,
  ].filter(Boolean)
  return gaps.length === 0
    ? texts.full
    : `${texts.gaps} ${gaps.join(', ')}`
}

const HEAVY = ['mimari', 'architecture', 'migration', 'migrasyon', 'refactor', 'şema', 'schema', 'ödeme', 'payment', 'auth', 'güvenlik', 'security', 'tasarım', 'design', 'plan']
const MEDIUM = ['ekle', 'düzelt', 'fix', 'bug', 'test', 'endpoint', 'api', 'query', 'sorgu', 'component', 'bileşen', 'form', 'rapor', 'review', 'incele']
const LIGHT = ['nedir', 'ne demek', 'listele', 'göster', 'bul', 'ara', 'grep', 'rename', 'yeniden adlandır', 'biçimlendir', 'format', 'özet', 'summary']

// Her zorluk düzeyinin Claude ailesindeki karşılığı.
const MODEL = {
  trivial: 'haiku',
  small: 'haiku',
  standard: 'sonnet',
  complex: 'opus',
  architectural: 'fable',
} as const

export function level(text: string): keyof typeof MODEL {
  const low = flat(text).toLowerCase()
  const count = words(low).length
  const hits = (list: string[]) => list.filter(word => low.includes(word)).length
  if (count === 0) return 'small'
  const heavy = hits(HEAVY)
  if (heavy >= 2 || (heavy === 1 && count > 25) || count > 60)
    return heavy >= 2 && count > 40 ? 'architectural' : 'complex'
  if (heavy === 1 || hits(MEDIUM) >= 2 || count > 25) return 'standard'
  return count <= 6 ? 'trivial' : 'small'
}

export function route(text: string): string {
  const tier = level(text)
  return `route: ${tier} -> ${MODEL[tier]}`
}

const STOP = new Set('bir ve ile için bu şu the a an of to for and in on with how what when use using skill task'.split(' '))

const tokens = (text: string): Set<string> =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
      token => token.length > 1 && !STOP.has(token),
    ),
  )

// Sorguya en yakın skill adları: ad eşleşmesi 4, açıklama eşleşmesi 1.5 puan.
export function searchSkills(query: string, skills: readonly Skill[], limit: number): string[] {
  const wanted = [...tokens(query)]
  const scored = skills
    .map(skill => {
      const inName = tokens(skill.name)
      const inText = tokens(skill.description)
      const score = wanted.reduce(
        (sum, token) => sum + (inName.has(token) ? 4 : inText.has(token) ? 1.5 : 0),
        0,
      )
      return { name: skill.name, score }
    })
    .filter(row => row.score >= 2)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  return [...new Set(scored.map(row => row.name))].slice(0, limit)
}

export function numbered(options: string[], subs: string[], question: string): string {
  const rows = options.map((label, i) => `${i + 1}. ${label}${subs[i] ? ` — ${subs[i]}` : ''}`)
  return [question, ...rows].filter(Boolean).join('\n')
}
