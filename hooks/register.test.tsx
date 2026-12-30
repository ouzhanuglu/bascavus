import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { level, promptTip, searchSkills } from './tips'

const TOOL = 'mcp__bascavus__bascavus'
const BAND = {
  plugin: 'bascavus',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

type Card = { question: string; header: string; multiSelect: boolean; options: { label: string; description: string }[] }

// Uygulamanın soru kartı yerine geçer: gelen kartı saklar, verilen yanıtı döndürür.
const cardHost = (on: On, answer: (card: Card) => string | { deny: string } | Promise<string>) => {
  const cards: Card[] = []
  on('tool.call', { tool: 'AskUserQuestion' }, async (_, e) => {
    const card = (e as unknown as { questions: Card[] }).questions[0]!
    cards.push(card)
    const said = await answer(card)
    if (typeof said !== 'string') return said as never
    return { result: { questions: [card], answers: { [card.question]: said } } } as never
  })
  return cards
}

const engine = (on: On, surfaces: string[] = ['terminal'], entrypoint = 'cli', hasCard = false) => {
  const sent: { text: string }[] = []
  // Eski çip satırı yalnız kart açılamayınca çizilir; çip testleri bu yolu dener.
  if (!hasCard) on('tool.call', { tool: 'AskUserQuestion' }, () => { throw new Error('kart yok') })
  on('command.list', () => ({
    value: [
      { name: 'grill-me', description: 'Interview a plan', source: 'user' },
      { name: 'merge-conflict-resolution', description: 'Resolve git merge conflict', source: 'user' },
    ],
  }) as never)
  on('session.surfaces', () => ({ value: surfaces }) as never)
  on('env.get', (_, e) => ({ value: JSON.stringify(e).includes('"HOME"') ? '/ev' : entrypoint }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }) as never)
  on('prompt.submit', (_, e) => {
    sent.push(e)
    return { text: e.text, context: e.context }
  })
  return sent
}
const call = { tool: TOOL, options: ['Testleri çalıştır', 'Commit et'], question: 'Sırada ne var?' }

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
  test(`tek seçim gönderir ve satırı kapatır (${surface})`, async ($, on) => {
    const sent = engine(on)
    await $.tool.call(call as never)
    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'chip-0' })
    expect(sent.map(one => one.text)).toEqual(['Testleri çalıştır'])
    expect(await ui.find({ key: 'chip-0' })).toBeUndefined()
    await ui.unmount()
  })
}

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
  test(`çipler alt alta, Kapat kök satırın sonunda (${surface})`, async ($, on) => {
    engine(on)
    await $.tool.call({ ...call, multi: true } as never)
    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'chip-0' })
    expect((await ui.find({ key: 'chip-0' }))?.text).toBe(surface === 'desktop' ? '✓ Testleri çalıştır (önerilen)' : '✓ 1. Testleri çalıştır (önerilen)')
    expect((await ui.find({ key: 'chip-1' }))?.text).toBe(surface === 'desktop' ? 'Commit et' : '2. Commit et')
    // Çipte yazan rakam, ona basan tuştur.
    expect((await ui.find({ key: 'chip-0' }))?.props.hotkey).toBe('1')
    expect((await ui.find({ key: 'chip-1' }))?.props.hotkey).toBe('2')
    const list = await ui.find({ key: 'chips' })
    expect(list?.props.flexDirection).toBe('column')
    expect(list?.props.flexWrap).toBeUndefined()
    expect(list?.props.alignItems).toBe('flex-start')
    expect(list?.children).toHaveLength(2)
    const inChips = JSON.stringify(list?.children)
    expect(inChips).toContain('chip-1')
    expect(inChips).not.toContain('dismiss')
    // Masaüstü, kök satırın son öğesi olan Kapat'ı küçük × olarak çizer; kökte yalnız gap olmalı.
    const root = await ui.drawn() as unknown as { props: object; children: { props: { key?: string } }[] }
    if (surface === 'desktop') expect(Object.keys(root.props)).toEqual(['gap'])
    expect(root.children.at(-1)?.props.key).toBe('dismiss')
    expect((await ui.find({ key: 'send' }))?.props.label).toBe('Gönder (1)')
    await ui.unmount()
  })
}

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
  test(`Diğer yalnız çoklu seçimde var, yazılan gider, boşu gitmez (${surface})`, async ($, on) => {
    const sent = engine(on)
    // Tek seçimde alan yoktur: kendi cevabını istem kutusuna yazar.
    await $.tool.call(call as never)
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /tek seçim/ })).toBeDefined()
    expect(await ui.find({ type: 'Input' })).toBeUndefined()
    expect(await ui.find({ key: 'other-row' })).toBeUndefined()

    await $.tool.call({ ...call, multi: true } as never)
    expect((await ui.find({ type: 'Input' }))?.props.label).toBe('Diğer')
    await ui.input({ key: 'other', text: '   ' })
    expect(sent.length).toBe(0)
    await ui.input({ key: 'other', text: ' önce logu göster ' })
    expect(sent.map(one => one.text)).toEqual(['önce logu göster'])
    expect(await ui.find({ key: 'other' })).toBeUndefined()
    await ui.unmount()
  })
}

test('çoklu seçimde Diğer işaretlilerle birlikte gider', async ($, on) => {
  const sent = engine(on)
  await $.tool.call({ ...call, multi: true } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /çoklu seçim/ })).toBeDefined()
  await ui.input({ key: 'other', text: 'etiketi kısalt', kind: 'change' })
  await ui.press({ key: 'chip-1' })
  // İşaretlemek yeniden çizer; yazılan metin alanda kalmalı.
  expect((await ui.find({ key: 'other' }))?.props.value).toBe('etiketi kısalt')
  await ui.press({ key: 'send' })
  expect(sent.map(one => one.text)).toEqual(['Commit et\netiketi kısalt'])

  // Eski metin yeni çiplere taşınmaz; Enter da işaretlileri gönderir.
  await $.tool.call({ ...call, multi: true } as never)
  expect((await ui.find({ key: 'other' }))?.props.value).toBe('')
  await ui.press({ key: 'chip-0' })
  await ui.input({ key: 'other', text: 'bir de bu' })
  expect(sent[1]?.text).toBe('Testleri çalıştır\nbir de bu')
  await ui.unmount()
})

test('ilk çip önerilen etiketi taşır, renk yalnız işaretlide', async ($, on) => {
  engine(on)
  const looks = async () => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const found = [await ui.find({ key: 'chip-0' }), await ui.find({ key: 'chip-1' })]
    await ui.unmount()
    return found.map(one => [one?.props.variant, one?.text.includes('(önerilen)')])
  }
  for (const multi of [false, true]) {
    await $.tool.call({ ...call, multi } as never)
    expect(await looks()).toEqual([['secondary', true], ['secondary', false]])
  }
})

test('masaüstünde açıklama çipin içinde ikinci satırdır, açıklama yoksa çip ince kalır', async ($, on) => {
  engine(on)
  // İçinde Box olan düğmeyi masaüstü iki satır alabilen karta çevirir.
  const isCard = async (ui: { find: (query: { key: string }) => Promise<{ children: unknown[] } | undefined> }, key: string) =>
    JSON.stringify((await ui.find({ key }))?.children).includes('"Box"')

  await $.tool.call({ ...call, multi: true } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect([await isCard(ui, 'chip-0'), await isCard(ui, 'chip-1')]).toEqual([false, false])
  expect((await ui.find({ key: 'other' }))?.props.rows).toBeUndefined()
  // Sınır olmazsa uzun çip panelden taşar.
  expect((await ui.find({ key: 'body' }))?.props.minWidth).toBe(0)

  // Tek açıklama bile varsa hepsi aynı biçimi alır.
  await $.tool.call({ ...call, subtitles: ['', 'tek commit'] } as never)
  expect([await isCard(ui, 'chip-0'), await isCard(ui, 'chip-1')]).toEqual([true, true])
  const card = (await ui.find({ key: 'chip-1' }))?.children[0] as { props: object; children: unknown[] }
  expect(card.props).toEqual({ flexDirection: 'column' })
  expect(card.children).toHaveLength(2)
  expect(JSON.stringify(card.children[1])).toContain('tek commit')

  // Satıra sığan uzun etiket ince kalır, sığmayan kesilmek yerine alt satıra geçer.
  await $.tool.call({ ...call, options: ['x'.repeat(75), 'y'.repeat(110)] } as never)
  expect(await isCard(ui, 'chip-0')).toBe(true)
  await $.tool.call({ ...call, options: ['x'.repeat(60), 'y'.repeat(75)] } as never)
  expect(await isCard(ui, 'chip-1')).toBe(false)
  await ui.unmount()
})

test('masaüstü dışında açıklama çipin içinde yan yanadır', async ($, on) => {
  engine(on)
  await $.tool.call({ ...call, subtitles: ['', 'tek commit'] } as never)
  for (const surface of ['terminal', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ key: 'chip-1' }))?.text).toBe('2. Commit et tek commit')
    await ui.unmount()
  }
})

test('çoklu seçim birlikte gider', async ($, on) => {
  const sent = engine(on)
  await $.tool.call({ ...call, multi: true, subtitles: ['', 'tek commit'] } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  // Seçim yokken Gönder bir şey yollamaz.
  await ui.press({ key: 'send' })
  await ui.press({ key: 'chip-1' })
  await ui.press({ key: 'chip-0' })
  expect(sent.length).toBe(0)
  await ui.press({ key: 'send' })
  expect(sent.map(one => one.text)).toEqual(['Testleri çalıştır\nCommit et'])
  await ui.unmount()
})

test('çalışırken gizli', async ($, on) => {
  engine(on)
  await $.tool.call(call as never)
  const busy = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: true }, surface: 'desktop' })
  expect(await busy.find({ key: 'chip-0' })).toBeUndefined()
  await busy.unmount()
})

// Kalanlar bir tur daha yaşar; çizimdeki sıra yeni öneriler, sonra önceki turdan kalanlardır.
const labels = async (ui: { find: (query: { key: string }) => Promise<{ text: string } | undefined> }) => {
  const found: string[] = []
  for (let index = 0; index < 12; index++) {
    const one = await ui.find({ key: `chip-${index}` })
    if (one) found.push(one.text)
  }
  return found
}
const turn = (text: string) => ({ text, turnId: text }) as never

for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
  test(`gönderilmeyen öneri yeni önerilerin altında kalır (${surface})`, async ($, on) => {
    const sent = engine(on)
    const at = (index: number, text: string) => (surface === 'desktop' ? text : `${index}. ${text}`)
    await $.tool.call({ ...call, options: ['A', 'B', 'C'] } as never)
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ key: 'old' })).toBeUndefined()
    await ui.press({ key: 'chip-1' })
    expect(await labels(ui)).toEqual([])
    await $.turn.start(turn('B'))
    await $.tool.call({ ...call, options: ['D', 'E'] } as never)
    // Kalanlar kapalı gelir; satıra basınca açılır, yeniden basınca kapanır.
    expect(await labels(ui)).toEqual([at(1, 'D (önerilen)'), at(2, 'E')])
    expect((await ui.find({ key: 'old-toggle' }))?.props.label).toBe('▸ Önceki turdan (2)')
    await ui.press({ key: 'old-toggle' })
    expect((await ui.find({ key: 'old-toggle' }))?.props.label).toBe('▾ Önceki turdan (2)')
    expect(await labels(ui)).toEqual([at(1, 'D (önerilen)'), at(2, 'E'), at(3, 'A'), at(4, 'C')])
    await ui.press({ key: 'old-toggle' })
    expect((await labels(ui)).length).toBe(2)
    await ui.press({ key: 'old-toggle' })
    expect((await ui.find({ key: 'chip-3' }))?.props.hotkey).toBe('4')
    await ui.press({ key: 'chip-3' })
    expect(sent.map(one => one.text)).toEqual(['B', 'C'])

    // Yalnız bir önceki tur: A iki tur eskidi, D ile E kaldı.
    await $.turn.start(turn('C'))
    await $.tool.call({ ...call, options: ['F', 'G'] } as never)
    // Açık bırakılan liste yeni turda yine kapalı gelir.
    expect((await labels(ui)).length).toBe(2)
    await ui.press({ key: 'old-toggle' })
    expect(await labels(ui)).toEqual([at(1, 'F (önerilen)'), at(2, 'G'), at(3, 'D'), at(4, 'E')])
    await ui.unmount()
  })
}

test('yeni öneri gelmezse kalanlar tek başına görünür, sonraki turda silinir', async ($, on) => {
  engine(on)
  await $.tool.call({ ...call, multi: true, subtitles: ['', 'tek commit'] } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'chip-0' })
  // İşaretlenip gönderilmeyen de kalandır; işareti ve önerilen yazısı taşınmaz.
  await $.turn.start(turn('başka bir iş'))
  // Kapalıyken yalnız açma satırı durur; seçim etiketi ve Diğer alanı açılınca gelir.
  expect(await labels(ui)).toEqual([])
  expect(await ui.find({ key: 'header' })).toBeUndefined()
  expect(await ui.find({ key: 'other-row' })).toBeUndefined()
  await ui.press({ key: 'old-toggle' })
  expect(await ui.find({ key: 'header' })).toBeDefined()
  expect(await ui.find({ key: 'other-row' })).toBeDefined()
  expect(await labels(ui)).toEqual(['Testleri çalıştır', 'Commit et tek commit'])
  expect((await ui.find({ key: 'chip-0' }))?.props.variant).toBe('secondary')
  expect(await ui.find({ type: 'Text', text: /Sırada ne var/ })).toBeUndefined()
  await $.turn.start(turn('bir başka iş'))
  expect(await labels(ui)).toEqual([])
  await ui.unmount()
})

test('yapılan, yinelenen ve kapatılan öneri kalmaz', async ($, on) => {
  engine(on)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await $.tool.call({ ...call, options: ['A', 'B', 'C', 'İlk iş'] } as never)
  // Elle aynısı yazılan (A), biten (B) ve yeniden önerilen (İlk iş) düşer.
  await $.turn.start(turn(' a '))
  const ran = JSON.stringify(await $.tool.call({ ...call, options: ['D', 'ilk iş'], done: ['b'] } as never))
  await ui.press({ key: 'old-toggle' })
  expect(await labels(ui)).toEqual(['D (önerilen)', 'ilk iş', 'C'])
  expect(ran).toContain('previous turn: C')
  // Aynı turda ikinci çağrı kalanları korur, ilk çağrının önerilerini değiştirir.
  await $.tool.call({ ...call, options: ['X', 'Y'] } as never)
  await ui.press({ key: 'old-toggle' })
  expect(await labels(ui)).toEqual(['X (önerilen)', 'Y', 'C'])
  await ui.press({ key: 'dismiss' })
  await $.turn.start(turn('devam'))
  expect(await labels(ui)).toEqual([])
  await ui.unmount()
})

test('Diğer metni kalan çiplerle ikinci kez gitmez', async ($, on) => {
  const sent = engine(on)
  await $.tool.call({ ...call, options: ['A', 'B'], multi: true } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'chip-0' })
  await ui.input({ key: 'other', text: 'not', kind: 'change' })
  await ui.press({ key: 'send' })
  await $.turn.start(turn('A\nnot'))
  await ui.press({ key: 'old-toggle' })
  await ui.press({ key: 'chip-0' })
  await ui.press({ key: 'send' })
  expect(sent.map(one => one.text)).toEqual(['A\nnot', 'B'])
  await ui.unmount()
})

for (const how of ['drop', 'throw'] as const) test(`gönderilemeyen seçim çipleri geri getirir (${how})`, async ($, on) => {
  on('session.surfaces', () => ({ value: ['desktop'] }) as never)
  on('env.get', () => ({ value: 'claude-desktop' }))
  on('command.list', () => ({ value: [] }) as never)
  on('ui.toast', () => ({ value: undefined }) as never)
  on('prompt.submit', () => {
    if (how === 'throw') throw new Error('koptu')
    return { drop: 'meşgul' } as never
  })
  await $.tool.call(call as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'chip-1' }).catch(() => undefined)
  expect(await labels(ui)).toEqual(['Testleri çalıştır (önerilen)', 'Commit et'])
  await ui.unmount()
})

test('kapalı kalan görünümü etkilemez, açmak yazılanı ve işareti silmez', async ($, on) => {
  engine(on)
  // Kalanın açıklaması, liste kapalıyken yeni çipleri kalınlaştırmamalı.
  await $.tool.call({ ...call, options: ['A', 'B'], subtitles: ['uzun açıklama', ''] } as never)
  await $.turn.start(turn('x'))
  await $.tool.call({ ...call, options: ['C', 'D'], multi: true } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const isCard = async () => JSON.stringify((await ui.find({ key: 'chip-0' }))?.children).includes('"Box"')
  expect(await isCard()).toBe(false)
  await ui.press({ key: 'chip-1' })
  await ui.input({ key: 'other', text: 'not', kind: 'change' })
  await ui.press({ key: 'old-toggle' })
  expect(await isCard()).toBe(true)
  expect((await ui.find({ key: 'other' }))?.props.value).toBe('not')
  expect((await ui.find({ key: 'send' }))?.props.label).toBe('Gönder (1)')
  await ui.unmount()
})

test('toplam çip rakam tuşlarını aşmaz', async ($, on) => {
  engine(on)
  const four = (name: string) => [1, 2, 3, 4].map(one => `${name}${one}`)
  await $.tool.call({ ...call, options: four('a') } as never)
  await $.turn.start(turn('x'))
  await $.tool.call({ ...call, options: four('b') } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'old-toggle' })
  expect((await labels(ui)).length).toBe(8)
  await ui.unmount()
})

// Masaüstü uygulaması araç çalışırken yüzey listesinde olmayabilir; ilk çizimde bağlanır.
for (const surfaces of [['desktop'], ['terminal', 'desktop'], []]) {
  test(`uygulamada çipi Başçavuş çizer, kapanış sorusu istenmez (${surfaces.join('+') || 'henüz bağlı değil'})`, async ($, on) => {
    engine(on, surfaces, 'claude-desktop')
    const ran = JSON.stringify(await $.tool.call(call as never))
    expect(ran).toContain('2 chips registered')
    expect(ran).toContain('no closing question')
    expect(ran).not.toContain('1. Testleri çalıştır')
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    expect(await ui.find({ key: 'chip-0' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Sırada ne var/ })).toBeDefined()
    await ui.unmount()
  })
}

test('çizen hiçbir yer yoksa numaralı liste verilir', async ($, on) => {
  engine(on, [], 'sdk-cli')
  const ran = JSON.stringify(await $.tool.call(call as never))
  expect(ran).toContain('1. Testleri çalıştır')
  expect(ran).not.toContain('chips registered')
})

test('öneri satırları', async ($, on) => {
  engine(on, [])
  const ran = await $.tool.call({
    ...call,
    query: 'git merge conflict',
    prompt: 'ödeme servisinin yeni mimarisini planla ve anlat bana',
  } as never)
  const text = JSON.stringify(ran)
  expect(text).toContain('skills: merge-conflict-resolution')
  expect(text).toContain('grill-me:')
  expect(text).toContain('route: ')
})

test('tek seçenek reddedilir', async ($, on) => {
  engine(on)
  expect(JSON.stringify(await $.tool.call({ tool: TOOL, options: ['bir'] } as never))).toContain('at least 2')
})

test('sonradan katılınca bağlam bir kez eklenir', async ($, on) => {
  engine(on)
  on('session.turns', () => ({ value: 4 }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('clock.now', () => ({ value: 1000 }))
  on('fs.list', () => ({ value: [] }))
  on('fs.stat', () => ({ value: { mtimeMs: 5 } }) as never)
  on('process.run', (_, e) => {
    const argv = JSON.stringify(e)
    const stdout = argv.includes('rev-parse') ? '/repo\n' : argv.includes('status') ? ' M a.ts\n?? b.ts\n' : 'abc1234 ilk\n'
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  const submit = { text: 'devam', wait: false, origin: { kind: 'composer' } } as never
  const first = JSON.stringify(await $.prompt.submit(submit))
  expect(first).toContain('last thing')
  expect(first).not.toContain('2-6')
  expect(first).toContain('in flight in /repo: 1 changed, 1 untracked; last commit abc1234 ilk')
  expect(JSON.stringify(await $.prompt.submit(submit))).not.toContain('in flight')
})

type Entry = { name: string; kind: 'file' | 'dir'; mtimeMs: number }

const DEVAM = { text: 'devam', wait: false, origin: { kind: 'composer' } } as never
const GUN = 24 * 3600 * 1000

// Yarım iş taramasının dış dünyası: klasör listeleri verilir, okunan klasörler ve git komutları toplanır.
const disk = (on: On, folders: Record<string, Entry[]>, isRepo = true) => {
  const seen = { lists: [] as string[], git: [] as string[] }
  on('session.turns', () => ({ value: 4 }))
  on('session.cwd', () => ({ value: '/repo' }))
  on('clock.now', () => ({ value: 10 * GUN }))
  on('fs.stat', () => ({ value: { mtimeMs: 5 } }) as never)
  on('process.run', (_, e) => {
    const argv = JSON.stringify(e)
    seen.git.push(argv)
    if (argv.includes('rev-parse')) return { value: { exitCode: isRepo ? 0 : 128, stdout: isRepo ? '/repo\n' : '', stderr: '' } } as never
    return { value: { exitCode: 0, stdout: argv.includes('status') ? ' M a.ts\n' : 'abc1234 ilk\u001b[31m\n', stderr: '' } } as never
  })
  on('fs.list', (_, e) => {
    const path = String((e as unknown as { path: string }).path)
    seen.lists.push(path)
    const found = folders[path]
    if (found === undefined) throw new Error('ENOENT')
    return { value: found } as never
  })
  return seen
}

const NOTLAR: Entry[] = [
  { name: 'eski.md', kind: 'file', mtimeMs: 10 * GUN - 2 },
  { name: 'yeni.md', kind: 'file', mtimeMs: 10 * GUN - 1 },
  { name: 'resim.png', kind: 'file', mtimeMs: 10 * GUN },
]

// Kayıt klasörü kişiye özeldir ve ayardan gelir; farklı sistemlerin yol yazımları aynı kurala uyar.
for (const [ayar, klasor] of [
  ['notlar', '/repo/notlar'],
  [' notlar/ ', '/repo/notlar'],
  ['/kayit/', '/kayit'],
  ['~/notlar', '/ev/notlar'],
  ['~', '/ev'],
] as const) {
  test(`kayıt klasörü ayardan gelir (${ayar})`, { options: { record_dir: ayar } }, async ($, on) => {
    engine(on)
    disk(on, { [klasor]: NOTLAR })
    const { context } = await $.prompt.submit(DEVAM) as unknown as { context: string[] }
    expect(context.join('\n')).toContain(`current work record at ${klasor}/yeni.md`)
  })
}

// Linux'ta motor sürücü yolunu kendi klasörüne göre çözer; burada yalnız çalışma klasörünün eklenmediğine bakılır.
test('Windows sürücü yolu mutlak sayılır', { options: { record_dir: 'C:\\notlar\\' } }, async ($, on) => {
  engine(on)
  const seen = disk(on, {})
  await $.prompt.submit(DEVAM)
  expect(seen.lists.length).toBe(1)
  expect(seen.lists[0]!.endsWith('C:\\notlar')).toBe(true)
  expect(seen.lists[0]).not.toContain('/repo')
})

for (const ayar of ['', '   ']) {
  test(`ayar boşken kayıt klasörü okunmaz (${ayar.length})`, { options: { record_dir: ayar } }, async ($, on) => {
    engine(on)
    const seen = disk(on, {})
    expect(JSON.stringify(await $.prompt.submit(DEVAM))).not.toContain('current work record')
    expect(seen.lists).toEqual([])
  })
}

// Kayıt yoksa, eskiyse ya da adı denetim karakteri taşıyorsa bağlama hiçbir şey girmez.
for (const [ad, folders] of [
  ['klasör yok', {}],
  ['md yok', { '/repo/notlar': NOTLAR.slice(2) }],
  ['eski kayıt', { '/repo/notlar': [{ name: 'a.md', kind: 'file', mtimeMs: 6 * GUN }] }],
  ['bozuk ad', { '/repo/notlar': [{ name: 'a\nb.md', kind: 'file', mtimeMs: 10 * GUN }] }],
] as [string, Record<string, Entry[]>][]) {
  test(`kullanılamayan kayıt bildirilmez (${ad})`, { options: { record_dir: 'notlar' } }, async ($, on) => {
    engine(on)
    disk(on, folders)
    const said = JSON.stringify(await $.prompt.submit(DEVAM))
    expect(said).toContain('joined this session')
    expect(said).not.toContain('current work record')
  })
}

const ALT: Record<string, Entry[]> = {
  '/repo': [{ name: 'indirilen', kind: 'dir', mtimeMs: 1 }, { name: 'a\nb', kind: 'dir', mtimeMs: 1 }],
  '/repo/indirilen': [{ name: '.git', kind: 'dir', mtimeMs: 1 }],
  // Adında satır sonu olan klasör modele giden notu bozabilir; içine girilmez.
  '/repo/a\nb': [{ name: '.git', kind: 'dir', mtimeMs: 1 }],
}

// Tanınmayan bir deponun .git/config dosyası git status sırasında komut çalıştırabilir.
test('alt klasörlerdeki depolara varsayılan olarak girilmez', async ($, on) => {
  engine(on)
  const seen = disk(on, ALT, false)
  await $.prompt.submit(DEVAM)
  expect(seen.lists).toEqual([])
  expect(seen.git.length).toBe(1)
})

test('alt depo taraması yalnız ayarla açılır', { options: { scan_nested: true } }, async ($, on) => {
  engine(on)
  const seen = disk(on, ALT, false)
  expect(JSON.stringify(await $.prompt.submit(DEVAM))).toContain('in flight in /repo/indirilen')
  expect(seen.lists).not.toContain('/repo/a\nb')
})

test('git izleyici çalıştırmadan çağrılır, denetim karakteri bağlama girmez', async ($, on) => {
  engine(on)
  const seen = disk(on, {})
  const { context } = await $.prompt.submit(DEVAM) as unknown as { context: string[] }
  expect(seen.git.every(one => one.includes('core.fsmonitor=false') && one.includes('log.showSignature=false') && one.includes('--no-optional-locks'))).toBe(true)
  expect(/[^\P{C}\n]/u.test(context.join('\n'))).toBe(false)
})

// Sürdürülen oturum yeni bir süreçtir; işaret konuşmayla saklanmazsa not her seferinde yeniden gelir.
test('katılma işareti konuşmayla birlikte saklanır', async ($, on) => {
  engine(on)
  disk(on, {})
  const writes: string[] = []
  on('state.set', (_, e, next) => {
    writes.push(JSON.stringify(e))
    return next(e)
  })
  await $.prompt.submit(DEVAM)
  const joined = writes.filter(one => one.includes('"isJoined"'))
  expect(joined.length).toBe(1)
  expect(joined[0]).toContain('"lasts":"transcript"')
})

test('istek sınıflaması korunur', () => {
  expect(level('dosyayı göster')).toBe('trivial')
  expect(level('ödeme mimari değişikliği')).toBe('complex')
  expect(promptTip('düzelt')).toContain('çok kısa')
  expect(searchSkills('zzz', [{ name: 'a', description: 'b' }], 3)).toEqual([])
})

const cardCall = {
  ...call,
  options: ['Testleri çalıştır', 'Commit et', 'Özeti yaz'],
  subtitles: ['Bütün testler koşar.', '', 'Kısa özet.'],
}

for (const [surfaces, entrypoint] of [[['terminal'], 'cli'], [[], 'claude-desktop']] as const) {
  test(`öneriler uygulamanın kendi soru kartında açılır (${entrypoint})`, async ($, on) => {
    engine(on, [...surfaces], entrypoint, true)
    const cards = cardHost(on, () => 'Commit et')
    const ran = JSON.stringify(await $.tool.call(cardCall as never))
    expect(cards).toEqual([{
      question: 'Sırada ne var?',
      header: 'Sıradaki iş',
      multiSelect: false,
      options: [
        { label: 'Testleri çalıştır (Önerilen)', description: 'Bütün testler koşar.' },
        { label: 'Commit et', description: '' },
        { label: 'Özeti yaz', description: 'Kısa özet.' },
      ],
    }])
    expect(ran).toContain('The user answered: Commit et')
    expect(ran).not.toContain('chips registered')
  })
}

test('önerilen seçilince etiketi yanıttan düşer', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop', true)
  cardHost(on, card => card.options[0]!.label)
  const ran = JSON.stringify(await $.tool.call(cardCall as never))
  expect(ran).toContain('The user answered: Testleri çalıştır')
  expect(ran).not.toContain('Önerilen')
})

test('seçilmeyenler kapalı satırda kalır, sonraki turda silinir', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop', true)
  cardHost(on, () => 'Testleri çalıştır (Önerilen), Özeti yaz')
  await $.tool.call({ ...cardCall, multi: true } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await labels(ui)).toEqual([])
  expect((await ui.find({ key: 'old-toggle' }))?.props.label).toBe('▸ Önceki turdan (1)')
  await ui.press({ key: 'old-toggle' })
  expect(await labels(ui)).toEqual(['Commit et'])
  await $.turn.start(turn('başka iş'))
  expect(await ui.find({ key: 'old-toggle' })).toBeUndefined()
  await ui.unmount()
})

test('aynı turda ikinci kart ilkinden kalanı silmez, biten düşer', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop', true)
  cardHost(on, card => card.options[1]!.label)
  await $.tool.call({ ...call, options: ['A', 'B', 'C'] } as never)
  await $.tool.call({ ...call, options: ['D', 'E'], done: ['C'] } as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'old-toggle' })
  expect(await labels(ui)).toEqual(['D', 'A'])
  await ui.unmount()
})

test('kapatılan kart işi başlatmaz, öneriler kapalı satıra iner', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop', true)
  cardHost(on, () => ({ deny: 'The user dismissed the question.' }))
  const ran = JSON.stringify(await $.tool.call(cardCall as never))
  expect(ran).toContain('closed the card')
  expect(ran).not.toContain('The user answered')
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await labels(ui)).toEqual([])
  expect((await ui.find({ key: 'old-toggle' }))?.props.label).toBe('▸ Önceki turdan (3)')
  await ui.unmount()
})

test('elle yazılan yanıt aynen döner', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop', true)
  cardHost(on, () => 'önce logu göster')
  expect(JSON.stringify(await $.tool.call(cardCall as never))).toContain('The user answered: önce logu göster')
})

test('kart açıkken modelin kendi sorusuna dokunulmaz', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop', true)
  const own = { question: 'Silinsin mi?', header: 'Onay', multiSelect: false, options: [{ label: 'Evet', description: 'siler' }, { label: 'Hayır', description: 'kalır' }] }
  // Aynı soru, başka etiketler: yalnız soruya bakan bir eşleştirme bunu bizim sanırdı.
  const twin = { ...own, question: 'Sırada ne var?', options: [...own.options, { label: 'Bekle', description: 'durur' }] }
  const cards = cardHost(on, async card => {
    if (card.header === 'Sıradaki iş') {
      await $.tool.call({ tool: 'AskUserQuestion', questions: [own] } as never)
      await $.tool.call({ tool: 'AskUserQuestion', questions: [twin] } as never)
    }
    return card.options[1]!.label
  })
  await $.tool.call(cardCall as never)
  expect(cards.slice(1)).toEqual([own, twin])
})

test('çoklu seçim karta öyle gider, virgüllü etiket başka seçeneği düşürmez', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop', true)
  const cards = cardHost(on, () => 'Push et, MR aç')
  await $.tool.call({ ...call, multi: true, options: ['Commit et', 'MR aç', 'Push et, MR aç'] } as never)
  expect(cards[0]?.multiSelect).toBe(true)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'old-toggle' })
  expect(await labels(ui)).toEqual(['Commit et', 'MR aç'])
  await ui.unmount()
})

test('kart notla reddedilirse not yanıt sayılır', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop', true)
  cardHost(on, () => ({ deny: "The user doesn't want to proceed with this tool use. To tell you how to proceed, the user said:\nönce (hızlıca) loga bak" }))
  const ran = JSON.stringify(await $.tool.call(cardCall as never))
  expect(ran).toContain('The user answered: önce (hızlıca) loga bak\\n')
  expect(ran).not.toContain('closed the card')
})

test('kancanın engellediği kart kapatılmış sayılmaz', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop', true)
  cardHost(on, () => ({ deny: 'PreToolUse:AskUserQuestion hook error: engellendi' }))
  const ran = JSON.stringify(await $.tool.call(cardCall as never))
  expect(ran).toContain('3 chips registered')
  expect(ran).not.toContain('closed the card')
})

test('kart açılamazsa çip satırına dönülür', async ($, on) => {
  engine(on, ['desktop'], 'claude-desktop')
  expect(JSON.stringify(await $.tool.call(cardCall as never))).toContain('3 chips registered')
})

test('yinelenen ve dörtten çok seçenek reddedilir', async ($, on) => {
  engine(on)
  const deny = async (options: string[]) => JSON.stringify(await $.tool.call({ tool: TOOL, options } as never))
  expect(await deny(['A', 'B', 'C', 'D', 'E'])).toContain('at most 4')
  expect(await deny(['Aynı', 'aynı'])).toContain('at least 2')
})
