import type { EngineInterface } from 'claude-code'

// Mod oturuma sonradan geldiyse yarım işin izini tek seferde çıkarır.

const SCAN_BUDGET_MS = 2000
const RECORD_FRESH_MS = 3 * 24 * 3600 * 1000
const MAX_NAME_CHARS = 120
// Kök (/), sürücü (C:\) ve ters eğik çizgiyle başlayan yollar mutlaktır.
const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|[\\/])/
// Satır sonu ve kaçış dizisi gibi denetim karakterleri modele giden notu bozabilir.
const CONTROL = /\p{C}/u
const SKIP = new Set(['node_modules', 'vendor', 'dist', 'build', 'target', '__pycache__'])

/** Yarım iş taramasının kullanıcı ayarları. */
export type TakeoverOptions = { recordDir: string; isNested: boolean }

// Depo ayarındaki fsmonitor ve imza denetimi komutları kapatılır, dizin kilidi alınmaz.
const GIT = ['git', '-c', 'core.fsmonitor=false', '-c', 'log.showSignature=false', '--no-optional-locks']

async function git(
  $: EngineInterface,
  repo: string,
  args: string[],
  timeoutMs: number,
): Promise<string> {
  try {
    const ran = await $.process.run([...GIT, '-C', repo, ...args], { timeoutMs })
    return ran.exitCode === 0 ? ran.stdout.trimEnd() : ''
  } catch {
    return ''
  }
}

type Dirty = { line: string; newest: number }

async function dirty($: EngineInterface, repo: string, timeoutMs: number): Promise<Dirty | null> {
  const rows = (await git($, repo, ['status', '--porcelain'], timeoutMs)).split('\n').filter(Boolean)
  if (rows.length === 0) return null
  const fresh = rows.filter(row => row.startsWith('??')).length
  const changed = rows.length - fresh
  const head = [changed && `${changed} changed`, fresh && `${fresh} untracked`].filter(Boolean).join(', ')
  const last = (await git($, repo, ['log', '-1', '--format=%h %s'], timeoutMs)).replace(/\p{C}/gu, '').slice(0, 80)
  const times = await Promise.all(
    rows.slice(0, 30).map(async row => {
      try {
        return (await $.fs.stat(`${repo}/${row.slice(3).replace(/^"|"$/g, '')}`)).mtimeMs
      } catch {
        return 0
      }
    }),
  )
  return {
    line: `in flight in ${repo}: ${head}${last ? `; last commit ${last}` : ''}`,
    newest: Math.max(0, ...times),
  }
}

// Kök tek depo değilse (~/Projects gibi) altındaki depolar, en fazla 2 seviye.
async function nested($: EngineInterface, root: string, until: number): Promise<string[]> {
  const found: string[] = []
  let layer = [root]
  for (let depth = 0; depth <= 2 && layer.length > 0; depth += 1) {
    const below: string[] = []
    for (const folder of layer) {
      if ((await $.clock.now()) > until) return found
      const entries = await $.fs.list(folder).catch(() => [])
      if (entries.some(entry => entry.name === '.git')) {
        found.push(folder)
        continue
      }
      for (const { kind, name } of entries)
        if (kind === 'dir' && !name.startsWith('.') && !SKIP.has(name) && !CONTROL.test(name)) below.push(`${folder}/${name}`)
    }
    layer = below
  }
  return found
}

async function inFlight($: EngineInterface, cwd: string, isNested: boolean): Promise<string> {
  const top = await git($, cwd, ['rev-parse', '--show-toplevel'], SCAN_BUDGET_MS)
  if (top !== '') return (await dirty($, top, SCAN_BUDGET_MS))?.line ?? ''
  // Tanınmayan bir deponun .git/config dosyası `git status` sırasında komut çalıştırabilir;
  // bu yüzden alt klasörlerdeki depolara yalnız kullanıcı isterse girilir.
  if (!isNested) return ''
  const until = (await $.clock.now()) + SCAN_BUDGET_MS
  const seen: Dirty[] = []
  for (const repo of await nested($, cwd, until)) {
    const left = until - (await $.clock.now())
    if (left <= 0) break
    const one = await dirty($, repo, left)
    if (one) seen.push(one)
  }
  seen.sort((a, b) => b.newest - a.newest)
  const more = seen.length > 2 ? ` (+${seen.length - 2} more)` : ''
  return seen.slice(0, 2).map(one => one.line).join('; ') + more
}

// Ayardaki yolu açar: `~` ev klasörü, mutlak yol olduğu gibi, gerisi çalışma klasörünün altı.
async function recordFolder($: EngineInterface, cwd: string, recordDir: string): Promise<string> {
  const dir = recordDir.trim().replace(/(?<=[^:\\/])[\\/]+$/, '')
  if (dir === '') return ''
  if (/^~(?:[\\/]|$)/.test(dir)) {
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
    return home ? `${home}${dir.slice(1)}` : ''
  }
  return ABSOLUTE.test(dir) ? dir : `${cwd}/${dir}`
}

// Kayıt klasörü kişiye özeldir, o yüzden ayardan gelir; ayar boşsa kayıt aranmaz.
async function record($: EngineInterface, cwd: string, recordDir: string): Promise<string> {
  const folder = await recordFolder($, cwd, recordDir)
  if (folder === '') return ''
  const notes = (await $.fs.list(folder).catch(() => []))
    .filter(entry => entry.kind === 'file' && entry.name.endsWith('.md'))
    .filter(entry => entry.name.length <= MAX_NAME_CHARS && !CONTROL.test(entry.name))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
  const newest = notes[0]
  if (!newest || (await $.clock.now()) - newest.mtimeMs > RECORD_FRESH_MS) return ''
  return `current work record at ${folder}/${newest.name}; read its state before proposing work.`
}

export async function takeover(
  $: EngineInterface,
  turns: number,
  tool: string,
  { recordDir, isNested }: TakeoverOptions,
): Promise<string> {
  const cwd = await $.session.cwd()
  const flight = await inFlight($, cwd, isNested)
  return [
    `bascavus joined this session after it started, so its rule may be missing from the system prompt: close a reply that leaves real next steps with the \`${tool}\` tool (2-4 short imperative options, each with a subtitle), called as the very last thing, after the complete final reply is written, never with a list of offers in prose. It opens a question card and its result is the user's next instruction. This session already has ${turns} prompts behind it; take the work over, do not restart it.`,
    flight && `${flight}; read \`git diff\` before proposing new work.`,
    await record($, cwd, recordDir),
  ]
    .filter(Boolean)
    .join('\n')
}
