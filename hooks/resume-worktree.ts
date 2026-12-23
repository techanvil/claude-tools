// /resume-worktree <name>: cwr, from inside a Claude session. The worktree's session has the terminal until you leave it, then this one carries on.
import type { EngineInterface, Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'resume-worktree',
      description: 'Open the latest Claude session from a worktree',
      argumentHint: '<name>',
      isTerminalOnly: true,
    })

    return next(e)
  })

  on('command.run', { command: 'resume-worktree' }, async ($, e) => {
    const name = e.args.trim()
    if (!name) {
      const names = await worktrees($)

      return { text: names.length ? `Usage: /resume-worktree <name>\nWorktrees: ${names.join(', ')}` : 'There are no worktrees here.' }
    }

    // Looked up first, because nothing printed while the terminal is handed over can be seen afterwards.
    const found = await $.process.run([`${$.plugin.root}/bin/cwr`, '--print', name])
    if (found.exitCode !== 0) return { text: found.stderr.trim() }
    const { command, cwd } = JSON.parse(found.stdout) as { command: string[]; cwd: string }

    try {
      const { exitCode } = await $.process.run(command, { cwd, terminal: true })

      return { text: exitCode === 0 ? `Back from ${name}.` : `The session in ${name} ended with exit code ${exitCode}.` }
    } catch (error) {
      return { text: `Couldn't open ${name} from here: ${error instanceof Error ? error.message : error}\nIn another terminal: cwr ${name}` }
    }
  })

  on('prompt.autocomplete', async ($, e, next) => {
    const { suggestions } = await next(e)
    if (e.text.slice(0, e.start).trim() !== '/resume-worktree') return { suggestions }
    const names = (await worktrees($)).filter(name => name.startsWith(e.token))

    return { suggestions: [...suggestions, ...names.map(text => ({ text, description: 'worktree' }))] }
  })

  // The suggestions above need a letter to go on, so Tab is what shows the names before one is typed.
  on('ui.key', { component: 'Prompt', key: 'tab' }, async ($, e, next) => {
    const { text, cursor } = await $.prompt.read()
    if (e.shift || cursor !== text.length || !TYPING.test(text)) return next(e)
    void complete($, text) // Not waited for, because a key is only held for 50ms.

    return {}
  })
}

const TYPING = /^\/resume-worktree\s+(\S*)$/

/** Completes the name being typed, or shows what it could be. */
async function complete($: EngineInterface, text: string) {
  const typed = TYPING.exec(text)![1]!
  const { name, message } = completion(typed, await worktrees($))
  if ((await $.prompt.read()).text !== text) return // Typing has gone on in the meantime.

  if (name !== typed) await $.prompt.fill({ text: `/resume-worktree ${name}` })
  $.ui.toast(message, { place: 'bar', key: 'worktrees', timeoutMs: 10_000 })
}

/** Goes as far as the matching names agree, as a shell would, with a message unless that settles it. */
export function completion(typed: string, all: string[]): { name: string; message?: string } {
  const names = all.filter(name => name.startsWith(typed))
  if (!names.length) return { name: typed, message: all.length ? `No worktree starts with ${typed}` : 'There are no worktrees here' }

  let name = names[0]!
  while (!names.every(other => other.startsWith(name))) name = name.slice(0, -1)

  return { name, message: names.length > 1 ? names.join('  ') : undefined }
}

/** The names of the repo's worktrees in .claude/worktrees/. */
async function worktrees($: EngineInterface): Promise<string[]> {
  const { stdout } = await $.process.run(['git', 'worktree', 'list', '--porcelain'])

  return [...stdout.matchAll(/^worktree .*\/\.claude\/worktrees\/(.+)$/gm)].map(match => match[1]!)
}
