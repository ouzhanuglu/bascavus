import type { ChipSet } from '../types'

/** Çipler rakam tuşuyla da seçilir; dokuzdan fazlasına tuş kalmaz. */
export const MAX_CHIPS = 9

const same = (label: string) => label.trim().toLocaleLowerCase('tr')

/** Set'in bu turda verilen öneri sayısı. Eski sürümün kaydında alan yoktur: hepsi yenidir. */
export const freshCount = (set: ChipSet) => set.fresh ?? set.options.length

// Seçenekleri açıklamalarıyla birlikte süzer; ikisi aynı sırayı paylaşır.
const pick = (set: ChipSet, isKept: (label: string, index: number) => boolean) => {
  const kept = set.options.map((label, index) => ({ label, sub: set.subs[index] ?? '', index }))
    .filter(one => isKept(one.label, one.index))
  return { options: kept.map(one => one.label), subs: kept.map(one => one.sub) }
}

/**
 * Yeni tur başlarken eldeki çiplerden kalanlar. Yalnız biten turun kendi önerileri taşınır:
 * ondan önceki turdan kalanlar ikinci kez taşınmaz, yoksa liste her turda uzar.
 */
export const carry = (set: ChipSet | null, typed: string): ChipSet | null => {
  // Yedek öneri taşınmaz: kullanıcı istemeden üretildi, yeni tur kendi yedeğini üretir.
  if (set === null || set.isDraft === true) return null
  const gone = new Set([...(set.sent ?? []), typed].map(same))
  const left = pick(set, (label, index) => index < freshCount(set) && !gone.has(same(label)))
  if (left.options.length === 0) return null
  return { ...left, multi: set.multi, question: '', picked: [], other: '', fresh: 0, lang: set.lang }
}

/** Yeni önerilerin altına önceki turdan kalanları ekler; biten ve yeniden önerilen düşer. */
export const withLeftovers = (next: ChipSet, now: ChipSet | null, done: string[]): ChipSet => {
  const fresh = next.options.length
  if (now === null) return { ...next, fresh }
  const gone = new Set([...next.options, ...done].map(same))
  const left = pick(now, (label, index) => index >= freshCount(now) && !gone.has(same(label)))
  const room = Math.max(0, MAX_CHIPS - fresh)
  return {
    ...next,
    fresh,
    options: [...next.options, ...left.options.slice(0, room)],
    subs: [...next.options.map((_, index) => next.subs[index] ?? ''), ...left.subs.slice(0, room)],
  }
}
