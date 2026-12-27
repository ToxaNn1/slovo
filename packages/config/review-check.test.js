import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The script lives with the other CI scripts; it reads the repository it runs in.
const script = fileURLToPath(new URL('../../scripts/review-check.mjs', import.meta.url));

const CORE = 'packages/core/src/sync.ts';
const SCREEN = 'apps/mobile/src/feed/feed.tsx';

let repo;

function git(...args) {
  const identity = ['-c', 'user.name=test', '-c', 'user.email=test@example.com'];
  const run = spawnSync('git', [...identity, ...args], { cwd: repo, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.trim();
}

/** Commits `count` lines, each naming `word`, as the whole of `file`. */
function write(file, count, word = 'line') {
  const target = path.join(repo, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, Array.from({ length: count }, (_, i) => `${word} ${i}\n`).join(''));
  git('add', '-A');
  git('commit', '--quiet', '-m', `${word} in ${file}`);
  return git('rev-parse', 'HEAD');
}

/** Runs the check of the branch against `main` with the PR body. */
function check(body = '') {
  git('update-ref', 'refs/remotes/origin/main', 'main');
  const run = spawnSync('node', [script], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, HEAD_SHA: 'HEAD', PR_BODY: body },
  });
  assert.equal(run.stderr, '');
  return { due: run.status === 1, output: run.stdout };
}

beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), 'review-check-'));
  git('init', '--quiet', '-b', 'main');
  write('README.md', 1);
  git('checkout', '--quiet', '-b', 'change');
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

test('lets a small change of the Core through, and asks a review of a larger one', () => {
  write(CORE, 100);
  assert.equal(check().due, false);
  write(CORE, 101);
  assert.equal(check().due, true);
});

test('gives a screen more room than the Core', () => {
  write(SCREEN, 400);
  assert.equal(check().due, false);
  write(SCREEN, 401);
  assert.equal(check().due, true);
});

test('asks no review of tests, documentation, content and the lockfile', () => {
  write('packages/core/src/sync.test.ts', 500);
  write('docs/deploy.md', 500);
  write('editions/uk/strings.json', 500);
  write('pnpm-lock.yaml', 500);
  assert.equal(check().due, false);
});

test('passes once the PR body names the commit reviewed', () => {
  const sha = write(CORE, 300);
  assert.equal(check(`Summary\n\nReviewed: ${sha} (2 findings, both fixed)\n`).due, false);
  assert.equal(check(`- \`Reviewed: ${sha.slice(0, 9)}\`\r\n`).due, false);
});

test('asks a review of what came after the reviewed commit, and of that alone', () => {
  const sha = write(CORE, 300);
  write('packages/core/src/small.ts', 100);
  assert.equal(check(`Reviewed: ${sha}`).due, false);
  write('packages/core/src/large.ts', 1, 'other');
  const { due, output } = check(`Reviewed: ${sha}`);
  assert.equal(due, true);
  assert.match(output, /101 in the Core/);
  assert.match(output, /packages\/core\/src\/small\.ts/);
  assert.doesNotMatch(output, /packages\/core\/src\/sync\.ts/);
});

test('takes the last review of several', () => {
  const first = write(CORE, 300);
  const second = write('packages/core/src/more.ts', 300, 'other');
  assert.equal(check(`Reviewed: ${first}\nReviewed: ${second}`).due, false);
  assert.equal(check(`Reviewed: ${second}\nReviewed: ${first}`).due, true);
});

test('asks a review when reviewed lines are taken out again', () => {
  const sha = write(CORE, 300);
  write(CORE, 150);
  assert.equal(check(`Reviewed: ${sha}`).due, true);
});

test('counts a deleted file, and a moved one by the lines it changes', () => {
  git('checkout', '--quiet', 'main');
  write(CORE, 300);
  git('checkout', '--quiet', '-B', 'change');
  git('mv', CORE, 'packages/core/src/moved file.ts');
  git('commit', '--quiet', '-m', 'move');
  assert.equal(check().due, false);
  git('rm', '--quiet', 'packages/core/src/moved file.ts');
  git('commit', '--quiet', '-m', 'delete');
  const { due, output } = check();
  assert.equal(due, true);
  assert.match(output, /300 in the Core/);
});

test('counts a line that looks like a file header', () => {
  write(CORE, 101, '++ b/docs/a.md');
  assert.equal(check().due, true);
});

test('never counts what a merge of main brings', () => {
  const sha = write(CORE, 300);
  git('checkout', '--quiet', 'main');
  write('packages/core/src/from-main.ts', 300);
  git('checkout', '--quiet', 'change');
  git('merge', '--quiet', '--no-edit', 'main');
  assert.equal(check(`Reviewed: ${sha}`).due, false);
});

test('keeps a review through an amended commit message', () => {
  const sha = write(CORE, 300);
  git('commit', '--quiet', '--amend', '-m', 'a better message');
  assert.equal(check(`Reviewed: ${sha}`).due, false);
});

test('asks a review when the commit named is unknown', () => {
  write(CORE, 300);
  const { due, output } = check('Reviewed: 0123456789abcdef0123456789abcdef01234567');
  assert.equal(due, true);
  assert.match(output, /not in the repository/);
});

test('reads no review from a sentence that only mentions one', () => {
  const sha = write(CORE, 300);
  assert.equal(check(`Not yet Reviewed: ${sha}`).due, true);
  assert.equal(check('Reviewed: yes').due, true);
});
