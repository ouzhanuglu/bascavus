# Başçavuş

**English** · [Türkçe](README.tr.md)

Başçavuş ("bash-cha-voosh", Turkish for sergeant major) is a Claude Code plugin for the end of a turn. When Claude
finishes its reply, it asks what to do next in the app's own question card, with a short explanation under each
option. Your choice becomes the next instruction **in the same turn**, so work starts right away.

![The Başçavuş card in a Claude Code terminal: three options under the reply, each with its explanation](docs/en/card.png)

```mermaid
flowchart LR
  A[Claude finishes its reply] --> B[Card opens with 2-4 options]
  B -->|you choose| C[Claude starts it in the same turn]
  C --> A
  B -->|you close it| D[Turn ends, nothing is started]
```

The pictures on this page were taken in a real Claude Code terminal with a sample conversation. The desktop app shows
the same question in its own card.

## Features

### One recommendation, your decision

The card holds 2 to 4 options. The first is marked "(Önerilen)", which means "(Recommended)". Nothing starts until you
choose, and you can always type your own answer. When options can be done together, you can pick several:

![The card with several options ticked](docs/en/multi-select.png)

### What you did not pick is not lost

Unchosen options wait one more turn in a folded row above the prompt box. "Önceki turdan (2)" means "2 from the
previous turn"; click it to open the list.

![The folded row with two options left from the previous card](docs/en/leftovers.png)

### Fallback when Claude forgets the card

The card opens when Claude calls the plugin's tool. If it ends a turn without doing so, you see no suggestions. With
`include_fallback` on, the plugin asks the session's own model for 2 to 4 next steps and draws them as chips above the
prompt box. The turn does not wait for this. Clicking a chip writes its text into
the prompt box as a draft; nothing is sent until you press Enter.

![Fallback suggestions drawn as chips above the prompt box](docs/en/fallback.png)

It is off by default because each such turn costs one extra model call from your usage, and more in long
conversations. The call is skipped when:

- the tool was already called in that turn
- the reply is shorter than 80 characters or ends in a question
- the turn was interrupted, or background or scheduled work is still pending
- you sent another prompt while the turn was running
- you did not start the turn: a notification, a scheduled task or another session did
- options from the previous turn are still showing
- there is nowhere to draw the chips

If the model thinks the work is finished, no suggestions appear.

### Local hints

When it helps, the plugin suggests an installed skill, a model tier, and what is missing from a short prompt. These are
worked out on your computer without a model call.

If no card can be opened, the options are drawn as chips. Where nothing can be drawn (`claude -p`), Claude writes them
as a numbered list.

## The name

In the barracks a sergeant major has an official job and an unofficial one everybody knows. Officers rotate every few
years; the sergeant major stays, and knows the unit's history and how things are really done. The new lieutenant hears
"That's not how it works, sir, this is how we do it." The commander still decides.

The plugin takes that role. You are the commander:

| Sergeant major | Plugin |
| --- | --- |
| Reports when the job is done and waits for orders. | Opens the card after the reply and waits for your choice. |
| Speaks plainly, leaves the decision to the commander. | Marks one option as recommended and starts none until you choose. |
| Does not forget unfinished work. | Keeps what you did not pick, and tells Claude about unfinished work when it joins a session late. |
| Knows who should do which job. | Suggests a fitting skill and model. |
| Asks when an order is incomplete. | Says what is missing from a short or vague prompt. |

## Install

Tested with Claude Code 2.1.358 on Linux. In a terminal session:

```
/plugin install bascavus --marketplace ouzhanuglu/bascavus
```

From a shell:

```bash
claude plugin install bascavus --marketplace ouzhanuglu/bascavus
```

In the desktop app, click + next to the prompt box, then Plugins, Add marketplace (`ouzhanuglu/bascavus`), then
Add plugin.

If you have the zip, unpack it and give the folder's path. Do not move or delete the folder afterwards: the plugin is
read from there.

```bash
claude plugin install bascavus --marketplace /full/path/bascavus
```

To remove it: `claude plugin uninstall bascavus@bascavus`

The options come in the language you write in. The plugin's own labels are Turkish:

| Label | Meaning |
| --- | --- |
| Sıradaki iş | Next up |
| (Önerilen) | (Recommended) |
| Önceki turdan | From the previous turn |
| Yedek öneri: sırada ne var? | Fallback suggestion: what's next? |
| tek seçim / çoklu seçim | pick one / pick several |
| Diğer, Gönder, Kapat | Other, Send, Close |

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `include_skills` | on | Suggests the installed skills closest to the task. |
| `include_route` | on | Suggests a model tier. It does not change the model. |
| `include_prompt` | on | Names what is missing from a short or vague prompt. |
| `include_fallback` | off | Suggests next steps with an extra model call when Claude ends a turn without the card. |
| `max_skill_rows` | 3 | The most skills to suggest. |
| `record_dir` | empty | Folder of your work notes: a relative path, an absolute path or `~`. When empty, no notes are looked up. |
| `scan_nested` | off | When the working folder is not a repository, also scans repositories up to two levels below it. Read the warning below. |

To set one while installing, add `--config record_dir=notes` to the command.

## What it can reach

- The plugin makes no network requests of its own. With `include_fallback` off it makes no extra model calls either.
  With it on, the conversation goes once more to the model your session already uses.
- It adds one rule on closing a turn to the system prompt and offers the model one tool.
- For suggestions it reads the names and descriptions of installed commands and skills. To recognise the desktop app it
  reads the `CLAUDE_CODE_ENTRYPOINT` variable.
- If it joins a session late, it runs `git status` and `git log -1` once when the working folder is a repository, and
  checks the dates of changed files. Claude gets the number of changes and the last commit's title as context.
- If `record_dir` is set, it looks at the file names there and tells Claude the path of the newest `.md` file from the
  last 3 days. It does not read the contents itself.
- In the app's question card it adds explanations only to the card it opened.
- Pressing an unchosen option, or one drawn because no card could open, sends its text as your prompt. A fallback chip only writes it into the prompt box.

**Warning about `scan_nested`:** git can run commands written in a repository's own `.git/config` during `git status`.
Turn this on only where you trust every repository below the folder. The same risk applies, with the setting off, to
the repository you open as the working folder: check `.git/config` before opening one from an archive you do not know.

## Development

- `hooks/register.tsx`: the tool, the system prompt rule, the chip row
- `hooks/card.ts`: opening the question card, adding explanations, separating what was not picked
- `hooks/fallback.ts`: suggestions for a turn that ended without the card
- `hooks/leftover.ts`: carrying options over from the previous turn
- `hooks/tips.ts`: prompt, skill and model hints
- `hooks/takeover.ts`: adding unfinished work to the context when the plugin joins late

```bash
claude plugin validate --strict --profile directory .
claude plugin test .
python3 -I scripts/kart_denemesi.py . [--coklu | --kapat | --durdur]
```

`kart_denemesi.py` stands in for the desktop app and tries the card end to end. It talks to a local fake model, stays
off the network and writes only to its temporary folder.

The pictures come from `ekran_goruntusu.py`, which runs the same fake model in a real terminal. It needs Chrome and the
`@xterm/xterm` package.

```bash
python3 scripts/ekran_goruntusu.py . docs/en/card.png --dil en --sahne kart --xterm /path/node_modules/@xterm/xterm
```

Scenes: `kart` (card), `coklu` (multi-select), `onceki` (leftovers), `yedek` (fallback).

## Contributors

- [ouzhanuglu](https://github.com/ouzhanuglu): idea, design decisions and maintenance.
- [Claude](https://github.com/claude): code, tests and documentation.

## License

MIT
