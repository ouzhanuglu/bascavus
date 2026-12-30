import type { Args, EngineInterface } from 'claude-code'

import type { ChipSet } from '../types'
import { textsOf } from './labels'
import { freshCount } from './leftover'

const NOTE = /no answer \([\s\S]*the user said:\s*([\s\S]+?)\)?$/
const BLOCKED = /PreToolUse|\bhooks? (error|denied|blocked)/i

/** Kartın sonucu: verilen yanıt, kapatılması ya da hiç açılamaması. */
export type CardOutcome =
  | { kind: 'answered'; answer: string }
  | { kind: 'closed'; reason: string }
  | { kind: 'failed'; reason: string }

type Option = { label: string; description?: string }
type Question = { question: string; options: Option[] }

// `$.ui.ask` yalnız etiket alır. Açıklamalar burada bekler, kart açılırken `describe` ekler.
let pending: { question: string; labels: string[]; subs: string[] } | null = null

const isPending = (one: Question): boolean =>
  pending !== null &&
  one.question === pending.question &&
  one.options.length === pending.labels.length &&
  one.options.every((option, index) => option.label === pending?.labels[index])

/** Açılan kart bizimse açıklama satırlarını ekler; modelin kendi sorusu olduğu gibi geçer. */
export const describe = (e: Args<'tool.call'>): Args<'tool.call'> => {
  const questions = (e as unknown as { questions?: Question[] }).questions
  const one = questions?.[0]
  if (questions?.length !== 1 || one === undefined || !isPending(one)) return e
  const subs = pending?.subs ?? []
  const options = one.options.map((option, index) => ({ ...option, description: subs[index] ?? '' }))
  return { ...e, questions: [{ ...one, options }] } as unknown as Args<'tool.call'>
}

/** Önerileri uygulamanın kendi soru kartında sorar ve yanıtı bekler. */
export async function askCard($: EngineInterface, set: ChipSet): Promise<CardOutcome> {
  const texts = textsOf(set.lang ?? 'tr')
  const question = set.question || texts.question
  // İlk seçenek önerilendir; kart bunu yalnız etiketin içinde gösterebilir.
  // Claude yazıyı kendi eklediyse ikinci kez eklenmez; yanıttan da yalnız bizim eklediğimiz silinir.
  const tag = /\((önerilen|recommended)\)$/iu.test(set.options[0] ?? '') ? '' : texts.cardTag
  const labels = set.options.map((label, index) => (index === 0 ? `${label}${tag}` : label))
  const mine = { question, labels, subs: set.subs }
  pending = mine
  try {
    const answer = await $.ui.ask(question, {
      options: labels,
      header: texts.header,
      ...(set.multi ? { multiSelect: true as const } : {}),
    })
    return { kind: 'answered', answer: answer.replace(tag, '').trim() }
  } catch (error) {
    const reason = String(error)
    // Uygulama, notla reddedilen kartta notu bu ekle gönderir; not kullanıcının yanıtıdır.
    const note = NOTE.exec(reason)?.[1]?.trim()
    if (note) return { kind: 'answered', answer: note }
    // Motor hem kapatmayı hem bir kancanın engellemesini "no answer (neden)" diye bildirir.
    // Engellenen kart hiç görünmemiştir: onu kapatılmış saymak önerileri sessizce yutardı.
    const isClosed = reason.includes('no answer') && !BLOCKED.test(reason)
    return { kind: isClosed ? 'closed' : 'failed', reason }
  } finally {
    if (pending === mine) pending = null
  }
}

// Çoklu yanıt virgülle birleşik gelir ve etiketin kendisinde de virgül olabilir.
// Uzun etiket önce ayrılır ki içinde geçen kısa etiket seçilmiş sanılmasın.
const chosen = (labels: string[], answer: string, isMulti: boolean): Set<string> => {
  if (!isMulti) return new Set([answer])
  const found = [...labels].sort((a, b) => b.length - a.length).reduce(
    (now, label) => now.rest.includes(`, ${label}, `)
      ? { rest: now.rest.replace(`, ${label}, `, () => ', , '), names: [...now.names, label] }
      : now,
    { rest: `, ${answer}, `, names: [] as string[] },
  )
  return new Set(found.names)
}

/** Karttan sonra seçilmeyenler: hepsi "Önceki turdan" satırına iner, yeni öneri kalmaz. */
export const afterCard = (set: ChipSet, answer: string): ChipSet | null => {
  const fresh = freshCount(set)
  const said = chosen(set.options.slice(0, fresh), answer, set.multi)
  const isLeft = (label: string, index: number): boolean => index >= fresh || !said.has(label)
  const left = set.options
    .map((label, index) => ({ label, sub: set.subs[index] ?? '', index }))
    .filter(one => isLeft(one.label, one.index))
  if (left.length === 0) return null
  return {
    ...set,
    options: left.map(one => one.label),
    subs: left.map(one => one.sub),
    question: '',
    picked: [],
    other: '',
    fresh: 0,
  }
}
