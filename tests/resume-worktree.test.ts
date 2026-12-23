// The plugin's /resume-worktree, run by `claude plugin test`. The hooks given to `on` stand for the engine.
import type { PromptAutocompleteInput, PromptAutocompleteResult } from 'claude-code'
import { expect, test } from 'claude-code/testing'

import { completion } from '../hooks/resume-worktree'

const LIST = 'worktree /r\nbranch refs/heads/main\n\nworktree /r/.claude/worktrees/one\n\nworktree /r/.claude/worktrees/two\n'
const ran = (output: { exitCode?: number; stdout?: string; stderr?: string } = {}) => ({
  value: { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false, ...output },
})
const found = ran({ stdout: JSON.stringify({ command: ['claude', 'attach', 'abc'], cwd: '/r' }) })
const run = (args: string) =>
  ({ command: 'resume-worktree', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 80 } }) as const

test('hands the terminal to the session that cwr finds', async ($, on) => {
  const calls: { argv: readonly string[]; cwd?: string; terminal?: true }[] = []
  on('process.run', (_, e) => {
    calls.push({ argv: e.argv, cwd: e.init?.cwd, terminal: e.init?.terminal })

    return e.argv[0] === 'claude' ? ran() : found
  })

  const { text } = await $.command.run(run(' one '))

  expect(text).toBe('Back from one.')
  expect(calls[0]!.argv[0]!.endsWith('/bin/cwr')).toBe(true)
  expect(calls[0]!.argv.slice(1)).toEqual(['--print', 'one'])
  expect(calls[1]).toEqual({ argv: ['claude', 'attach', 'abc'], cwd: '/r', terminal: true })
})

test('says why when cwr finds nothing', async ($, on) => {
  on('process.run', () => ran({ exitCode: 1, stderr: "There's no worktree called one.\n" }))

  expect((await $.command.run(run('one'))).text).toBe("There's no worktree called one.")
})

test('points to cwr when the terminal cannot be handed over', async ($, on) => {
  on('process.run', (_, e) => {
    if (e.argv[0] === 'claude') throw new Error('no terminal')

    return found
  })

  expect((await $.command.run(run('one'))).text).toContain('In another terminal: cwr one')
})

test('lists the worktrees when given no name', async ($, on) => {
  on('process.run', () => ran({ stdout: LIST }))

  expect((await $.command.run(run(''))).text).toContain('Worktrees: one, two')
})

test('completes names, for this command only', async ($, on) => {
  on('process.run', () => ran({ stdout: LIST }))
  on('prompt.autocomplete', () => ({ suggestions: [] }))
  // The kit can raise this event, though its types leave it out.
  const prompt = $.prompt as unknown as { autocomplete: (e: PromptAutocompleteInput) => Promise<PromptAutocompleteResult> }
  const complete = async (text: string) => {
    const start = text.lastIndexOf(' ') + 1
    const { suggestions } = await prompt.autocomplete({ text, cursor: text.length, token: text.slice(start), start })

    return suggestions.map(s => s.text)
  }

  expect(await complete('/resume-worktree t')).toEqual(['two'])
  expect(await complete('say t')).toEqual([])
})

// The kit can't press a key at the prompt, so this is only what Tab works out, not the pressing of it.
test('Tab goes as far as the names agree, and shows them if there are several', () => {
  const all = ['fix-a', 'fix-b', 'other']

  expect(completion('', all)).toEqual({ name: '', message: 'fix-a  fix-b  other' })
  expect(completion('f', all)).toEqual({ name: 'fix-', message: 'fix-a  fix-b' })
  expect(completion('o', all)).toEqual({ name: 'other', message: undefined })
  expect(completion('z', all)).toEqual({ name: 'z', message: 'No worktree starts with z' })
  expect(completion('', [])).toEqual({ name: '', message: 'There are no worktrees here' })
})
