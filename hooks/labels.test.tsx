import { expect, test } from 'claude-code/testing'

import { parseFallback } from './fallback'
import { langOf, pickLang } from './labels'
import { carry } from './leftover'
import { promptTip } from './tips'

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

test('dil metinden bulunur', () => {
  for (const text of ['Testleri çalıştır', 'Şimdi ne var', 'Commit et ve gönder', 'Sonra bir daha dene', 'düzelt', 'Testleri tekrarla', 'Commit et', 'Push et.', 'Devam et\nCommit', 'MR aç', 'Commit at', 'Sırada ne var?'])
    expect(langOf(text)).toBe('tr')
  // Almanca ve Fransızcada da ö, ü ve ç var; bunlar tek başına Türkçe sayılmaz.
  for (const text of ['Run the tests', 'Commit', '', 'Tests ausführen für später', 'Lancer le garçon', 'Commiter et pousser', "Run the tests you've written", 'We’ve fixed it; open the MR', 'Look at it', '日本語'])
    expect(langOf(text)).toBe('en')
})

test('ayar saptanan dilin önüne geçer, tanınmayan ayar yok sayılır', () => {
  expect(pickLang('en', 'Testleri çalıştır')).toBe('en')
  expect(pickLang('tr', 'Run the tests')).toBe('tr')
  for (const odd of ['auto', 'de', '', undefined, 5]) expect(pickLang(odd, 'Run the tests')).toBe('en')
})

test('istem ipucu istemin dilinde gelir', () => {
  expect(promptTip('fix it')).toBe('prompt: very short; add context and how to tell it is done')
  expect(promptTip('şunu düzelt')).toBe('prompt: çok kısa, bağlamı ve kabul ölçütünü ekle')
  // Sıradan bir sözcük, istemde kabul ölçütü ya da çıktı biçimi varmış gibi sayılmaz.
  const vague = promptTip('check why the login fails on the users list')
  expect(vague).toContain('how to check it is done')
  expect(vague).toContain('output format')
  expect(promptTip('fix the login page but don’t touch the styles')).not.toContain('limits')
  expect(promptTip('please have a look at the thing we talked about')).toContain('missing what to do (an action), which file or module')
})

// Kartı açan motor: sorulan soruyu saklar, verilen yanıtı döndürür.
const answering = (on: Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1], answer: (label: string) => string) => {
  const seen: { question: string; header: string; labels: string[] }[] = []
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('env.get', () => ({ value: 'cli' }))
  on('command.list', () => ({ value: [] }) as never)
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const one = (e as unknown as { questions: { question: string; header: string; options: { label: string }[] }[] }).questions[0]
    if (one === undefined) throw new Error('soru yok')
    const labels = one.options.map(option => option.label)
    seen.push({ question: one.question, header: one.header, labels })
    return { result: { answers: { [one.question]: answer(labels[0] ?? '') } } } as never
  })
  return seen
}

test('İngilizce seçeneklerle kart ve kalan satırı İngilizcedir', async ($, on) => {
  const seen = answering(on, label => label)
  const ran = await $.tool.call({ tool: TOOL, options: ['Run the tests', 'Commit', 'Push'] } as never)
  const result = JSON.stringify(ran)
  expect(seen[0]).toEqual({ question: "What's next?", header: 'Next up', labels: ['Run the tests (Recommended)', 'Commit', 'Push'] })
  expect(result).toContain('Run the tests')
  expect(result).not.toContain('Recommended')
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'old-toggle' }))?.props.label).toBe('▸ From the last turn (2)')
  expect((await ui.find({ key: 'dismiss' }))?.props.label).toBe('Close')
  await ui.unmount()
})

test('kalan satır, kalan metin kısa olsa da kartın dilinde kalır', async ($, on) => {
  answering(on, label => label)
  await $.tool.call({ tool: TOOL, options: ['Testleri çalıştır', 'Commit', 'Push'] } as never)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'old-toggle' }))?.props.label).toBe('▸ Önceki turdan (2)')
  await ui.unmount()
})

test('dil ayarı kartı zorlar', { options: { language: 'tr' } }, async ($, on) => {
  const seen = answering(on, label => label)
  await $.tool.call({ tool: TOOL, options: ['Run the tests', 'Commit'] } as never)
  expect(seen[0]?.header).toBe('Sıradaki iş')
})

test('kart açılamazsa çiplerin bütün yazıları İngilizcedir', async ($, on) => {
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('env.get', () => ({ value: 'cli' }))
  on('command.list', () => ({ value: [] }) as never)
  on('tool.call', { tool: 'AskUserQuestion' }, () => { throw new Error('kart yok') })
  await $.tool.call({ tool: TOOL, options: ['Run the tests', 'Commit'], multi: true } as never)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'chip-0' }))?.text).toBe('1. Run the tests (recommended)')
  expect(await ui.find({ type: 'Text', text: /pick several/ })).toBeDefined()
  expect((await ui.find({ key: 'other' }))?.props.label).toBe('Other')
  expect((await ui.find({ key: 'send' }))?.props.label).toBe('Send')
  await ui.unmount()
})

test('yedek öneri de önerilerin dilindedir, ayar onu da zorlar', () => {
  const english = '[{"label":"Run the tests","note":"Two minutes."},{"label":"Commit","note":""}]'
  expect(parseFallback(english)?.question).toBe("Fallback: what's next?")
  expect(parseFallback(english, 'tr')?.question).toBe('Yedek öneri: sırada ne var?')
})

test('sonraki tura taşınan kalanlar dilini korur', () => {
  const set = { options: ['Commit', 'Push'], subs: ['', ''], multi: false, question: '', picked: [], other: '', lang: 'tr' as const }
  expect(carry(set, '')?.lang).toBe('tr')
})

test('dil ayarı istem ipucunu da zorlar', { options: { language: 'tr' } }, async ($, on) => {
  answering(on, label => label)
  const ran = await $.tool.call({ tool: TOOL, options: ['Run the tests', 'Commit'], prompt: 'fix it' } as never)
  expect(JSON.stringify(ran)).toContain('prompt: çok kısa')
})

test('eski sürümün dilsiz kaydı kendi metninin dilinde çizilir', async ($, on) => {
  const old = { options: ['Commit', 'Push'], subs: ['Testler koşmadan atılır.', ''], multi: false, question: '', picked: [], other: '', fresh: 0 }
  on('state.get', (_, e, next) => ((e as { key?: string }).key === 'chips' ? { value: { value: old, version: 1 } } as never : next(e)))
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'old-toggle' }))?.props.label).toBe('▸ Önceki turdan (2)')
  await ui.unmount()
})

test('Claude öneri yazısını kendi eklediyse ikinci kez eklenmez', async ($, on) => {
  const seen = answering(on, label => label)
  await $.tool.call({ tool: TOOL, options: ['Run the tests (Recommended)', 'Commit'] } as never)
  expect(seen[0]?.labels[0]).toBe('Run the tests (Recommended)')
  const ui = await $.ui.mount(BAND)
  // Seçilen, kalanların arasına düşmez.
  expect((await ui.find({ key: 'old-toggle' }))?.props.label).toBe('▸ From the last turn (1)')
  await ui.unmount()
})
