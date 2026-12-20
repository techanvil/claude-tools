// `git land`, run for real in throwaway repos, with a stand-in for the `claude` command.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

const LAND = resolve(import.meta.dirname, '../bin/git-land');
let root, repo, tree, env, pids;

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim();
const land = (name = 'x', input = '', cwd = repo) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [LAND, name], { cwd, env, input, encoding: 'utf8' });
  return { status, out: stdout + stderr };
};
const merged = () => existsSync(join(repo, 'new.txt'));
const gone = () => !existsSync(tree) && git(repo, 'branch', '--list', 'worktree-x') === '';
const stopped = () => existsSync(join(root, 'stopped')) && readFileSync(join(root, 'stopped'), 'utf8').trim();

/** A session in the worktree, with a real process that the stand-in really stops, and a lock like Claude's. */
function open(session = {}) {
  // Not our own child, which would linger as a zombie while we wait for `git land`.
  const pid = Number(execFileSync('sh', ['-c', 'sleep 60 >/dev/null 2>&1 & echo $!'], { encoding: 'utf8' }));
  pids.push(pid);
  const all = [{ pid, id: 'abc', cwd: tree, kind: 'background', name: 'a job', status: 'idle', ...session }];
  writeFileSync(join(root, 'sessions.json'), JSON.stringify(all));
  writeFileSync(join(root, 'pid'), String(pid));
  git(repo, 'worktree', 'lock', '--reason', `claude session x (pid ${pid} start now)`, tree);
}

beforeEach(() => {
  pids = [];
  root = realpathSync(mkdtempSync(join(tmpdir(), 'land-')));
  repo = join(root, 'repo');
  tree = join(repo, '.claude/worktrees/x');
  mkdirSync(repo);
  mkdirSync(join(root, 'bin'));
  writeFileSync(join(root, 'sessions.json'), '[]');
  writeFileSync(
    join(root, 'bin/claude'),
    `#!/bin/sh\ncd '${root}'\nif [ "$1" = agents ]; then cat sessions.json; else echo "$2" > stopped; kill $(cat pid); [ ! -f on-stop ] || sh on-stop; fi\n`,
  );
  chmodSync(join(root, 'bin/claude'), 0o755);
  env = {
    ...process.env,
    PATH: join(root, 'bin') + delimiter + process.env.PATH,
    GIT_CONFIG_GLOBAL: '/dev/null',
    ...Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap((w) => [[`GIT_${w}_NAME`, 'A'], [`GIT_${w}_EMAIL`, 'a@example.com']])),
  };
  git(repo, 'init', '-qb', 'main');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'start');
  git(repo, 'worktree', 'add', '-qb', 'worktree-x', tree);
  writeFileSync(join(tree, 'new.txt'), 'new');
  git(tree, 'add', '.');
  git(tree, 'commit', '-qm', 'new');
});

afterEach(() => {
  for (const pid of pids) spawnSync('kill', [String(pid)]);
  rmSync(root, { recursive: true, force: true });
});

test('lands a worktree that nobody is using, without asking', () => {
  assert.equal(land().status, 0);
  assert.equal(merged() && gone(), true);
});

test('stops an open session and lands, on a yes', () => {
  open();
  const { status, out } = land('x', 'y\n');
  assert.ok(out.includes('"a job" is still open'));
  assert.equal(status, 0);
  assert.equal(stopped(), 'abc');
  assert.equal(merged() && gone(), true);
});

for (const [answer, input] of [['a no', 'n\n'], ['just Enter', '\n'], ['nobody to ask', '']]) {
  test(`changes nothing on ${answer}`, () => {
    open();
    assert.equal(land('x', input).status, 1);
    assert.equal(stopped() || merged() || gone(), false);
  });
}

test('says when the session is busy', () => {
  open({ status: 'busy' });
  assert.ok(land().out.includes('BUSY'));
});

test('leaves a session in a terminal for the user to exit', () => {
  open({ kind: 'interactive', id: undefined });
  const { status, out } = land('x', 'y\n');
  assert.equal(status, 1);
  assert.ok(out.includes('Exit it'));
  assert.equal(stopped() || merged(), false);
});

test('ignores sessions elsewhere, even in a worktree whose name starts the same', () => {
  writeFileSync(join(root, 'sessions.json'), JSON.stringify([{ pid: 1, id: 'b', cwd: `${tree}yz`, kind: 'background' }]));
  assert.equal(land().status, 0);
});

test('merges nothing while there is uncommitted work, or if stopping the session leaves some', () => {
  open();
  writeFileSync(join(root, 'on-stop'), `echo half > '${tree}/half.txt'`);
  assert.ok(land('x', 'y\n').out.includes('half.txt'));
  assert.equal(merged(), false);
  assert.ok(land().out.includes('half.txt'));
  assert.equal(merged() || gone(), false);
});

test('respects a lock that the user made', () => {
  git(repo, 'worktree', 'lock', '--reason', 'mine', tree);
  assert.ok(land().out.includes('mine'));
  assert.equal(merged(), false);
});

test('lands a branch whose folder has gone', () => {
  git(repo, 'worktree', 'remove', tree);
  assert.equal(land().status, 0);
  assert.equal(merged() && gone(), true);
});

test('keeps the worktree when the merge conflicts', () => {
  writeFileSync(join(repo, 'new.txt'), 'different');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'clash');
  assert.equal(land().status, 1);
  assert.equal(gone(), false);
});

test('turns down an unknown name, and being run from a worktree', () => {
  assert.ok(land('nope').out.includes('no branch called worktree-nope'));
  assert.ok(land('x', '', tree).out.includes('main checkout'));
});
