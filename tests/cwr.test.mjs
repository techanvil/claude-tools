// `cwr`, run for real in a throwaway repo, with a stand-in for the `claude` command that says how it was called.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

const RESUME = resolve(import.meta.dirname, '../bin/cwr');
let root, repo, tree, env;

const git = (...args) => execFileSync('git', args, { cwd: repo, env, stdio: 'pipe' });
const call = (cwd, command, ...args) => {
  const { status, stdout, stderr } = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
  return { status, out: stdout + stderr };
};
const resume = (name = 'x', cwd = repo) => call(cwd, process.execPath, RESUME, name);

const open = (...sessions) => writeFileSync(join(root, 'sessions.json'), JSON.stringify(sessions));
const job = (id, state) => {
  mkdirSync(join(root, 'config/jobs', id), { recursive: true });
  writeFileSync(join(root, 'config/jobs', id, 'state.json'), JSON.stringify(state));
};
const conversation = (id, time) => {
  const saved = join(root, 'config/projects', tree.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(saved, { recursive: true });
  writeFileSync(join(saved, `${id}.jsonl`), '');
  utimesSync(join(saved, `${id}.jsonl`), time, time);
};

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'resume-')));
  repo = join(root, 'repo');
  tree = join(repo, '.claude/worktrees/x');
  mkdirSync(repo);
  mkdirSync(join(root, 'bin'));
  open();
  writeFileSync(
    join(root, 'bin/claude'),
    `#!/bin/sh\nif [ "$1" = agents ]; then cat '${root}/sessions.json'; else echo "ran: $* in $(pwd -P)"; fi\n`,
  );
  chmodSync(join(root, 'bin/claude'), 0o755);
  env = {
    ...process.env,
    PATH: join(root, 'bin') + delimiter + process.env.PATH,
    CLAUDE_CONFIG_DIR: join(root, 'config'),
    GIT_CONFIG_GLOBAL: '/dev/null',
    ...Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap((w) => [[`GIT_${w}_NAME`, 'A'], [`GIT_${w}_EMAIL`, 'a@example.com']])),
  };
  git('init', '-qb', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'start');
  git('worktree', 'add', '-qb', 'worktree-x', tree);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test('attaches to the latest session running in the worktree, before any that has exited', () => {
  open({ id: 'old', cwd: tree, startedAt: 1 }, { id: 'new', name: 'a job', cwd: join(tree, 'src'), startedAt: 2 });
  job('gone', { worktreePath: tree, updatedAt: '2026-01-01T00:00:00Z' });
  const { status, out } = resume();
  assert.equal(status, 0);
  assert.ok(out.includes('"a job"') && out.includes('ran: attach new'));
});

test('attaches to the latest background session that has exited, before any saved conversation', () => {
  job('old', { worktreePath: tree, updatedAt: '2026-01-01T00:00:00Z' });
  job('new', { worktreePath: tree, updatedAt: '2026-01-02T00:00:00Z' });
  job('broken', null);
  conversation('talk', 1);
  assert.ok(resume().out.includes('ran: attach new'));
});

test('otherwise resumes the latest conversation, in the worktree', () => {
  conversation('old', 1);
  conversation('new', 2);
  assert.ok(resume().out.includes(`ran: --resume new in ${tree}`));
});

test('only says what it would run, with --print', () => {
  conversation('talk', 1);
  const print = () => JSON.parse(call(repo, process.execPath, RESUME, '--print', 'x').out);
  assert.deepEqual(print(), { command: ['claude', '--resume', 'talk'], cwd: tree });
  open({ id: 'new', cwd: tree, startedAt: 1 });
  assert.deepEqual(print(), { command: ['claude', 'attach', 'new'], cwd: repo });
});

test('leaves a session that is already open in a terminal', () => {
  open({ sessionId: 'abc', name: 'typed', cwd: tree, kind: 'interactive' });
  conversation('abc', 1);
  const { status, out } = resume();
  assert.equal(status, 1);
  assert.ok(out.includes('"typed" is already open') && !out.includes('ran:'));
});

test('ignores sessions elsewhere, even in a worktree whose name starts the same', () => {
  open({ id: 'a', cwd: `${tree}yz` }, { id: 'b', cwd: repo });
  job('c', { worktreePath: `${tree}yz` });
  const { status, out } = resume();
  assert.equal(status, 1);
  assert.ok(out.includes('No Claude session'));
});

test('works from another worktree', () => {
  git('worktree', 'add', '-qb', 'worktree-y', join(repo, '.claude/worktrees/y'));
  conversation('talk', 1);
  assert.ok(resume('x', join(repo, '.claude/worktrees/y')).out.includes(`ran: --resume talk in ${tree}`));
});

test('turns down an unknown name, and being outside a repo', () => {
  assert.ok(resume('nope').out.includes('no worktree called nope'));
  assert.ok(resume('x', root).out.includes("isn't a git repo"));
});
