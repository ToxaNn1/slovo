#!/usr/bin/env node
/**
 * Whether a pull request needs a code review before it merges, for the
 * required check "Review" (.github/workflows/review.yml). Exits 1 while a
 * review is due and says what to do.
 *
 *   node scripts/review-check.mjs                      # this branch against origin/main
 *   node scripts/review-check.mjs --reviewed <commit>  # … as reviewed up to a commit
 *
 * A review is recorded by a line of the PR body, `Reviewed: <commit>`: every
 * change of the PR up to that commit has been reviewed. The last such line
 * counts. Later commits leave only their own changes due, and what a merge of
 * `main` brings is not the PR's change, so it never counts.
 *
 * Only code counts: tests, documentation, content, assets, manifests and the
 * lockfile need no review. The line keeps a review from being forgotten; it
 * does not prove that one took place.
 */
import { execFileSync } from 'node:child_process';

/**
 * Changed lines of code, added and removed, a PR may carry without a review.
 * Over the PRs of 13–27.12.2026 these asked one of 33 in 113, about two a day.
 */
const LIMITS = { core: 100, all: 400 };

/** The Core, the backend, the contracts, and what the app keeps, syncs or signs in with. */
const CORE = new RegExp(
  [
    '^packages/(core|server-core|contracts|language-pack|content-rules)/',
    '^apps/backend/',
    '^apps/mobile/src/(account|content-update|edition|sync|user-state)/',
    '^apps/mobile/src/(composition|opening)\\.ts$',
  ].join('|'),
);
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|swift|kt|java|sql|sh|css|astro|yml|yaml)$/;
const NO_REVIEW =
  /\.test\.[a-z]+$|(^|\/)(tests?|Tests|__mocks__|hook-test|maestro)\/|(^|\/)pnpm-(lock|workspace)\.yaml$/;

const REVIEWED = /^[ \t]*(?:[-*][ \t]+)?`?Reviewed:[ \t]*`?([0-9a-f]{7,40})\b/gim;

function git(...args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 1024 ** 3,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** The full id of a commit, fetched when a rebase or an amend left it off the branch. */
function commit(ref) {
  const find = () => git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`).trim();
  try {
    return find();
  } catch {
    try {
      git('fetch', '--quiet', 'origin', ref);
      return find();
    } catch {
      return undefined;
    }
  }
}

/** The lines `head` adds to and removes from `base`, counted per file of code: file → line → times. */
function changesOf(base, head) {
  const from = git('merge-base', base, head).trim();
  const options = '--no-ext-diff --no-color --find-renames --src-prefix=a/ --dst-prefix=b/ -U0';
  const diff = git('-c', 'core.quotePath=false', 'diff', ...options.split(' '), from, head);
  const files = new Map();
  let file = '';
  let lines;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      lines = undefined;
    } else if (lines === undefined && /^(---|\+\+\+) [ab]\//.test(line)) {
      // The new name comes second; a deleted file has only its old one.
      file = line.slice('+++ b/'.length).replace(/\t$/, '');
    } else if (lines === undefined && line.startsWith('@@')) {
      lines = new Map();
      if (CODE.test(file) && !NO_REVIEW.test(file)) files.set(file, lines);
    } else if (lines !== undefined && /^[+-].*\S/.test(line)) {
      lines.set(line, (lines.get(line) ?? 0) + 1);
    }
  }
  return files;
}

/** How many lines differ between two sets of changes, in the core and in all, and in which files. */
function due(now, reviewed) {
  const count = { core: 0, all: 0, files: [] };
  for (const file of new Set([...now.keys(), ...reviewed.keys()])) {
    const a = now.get(file) ?? new Map();
    const b = reviewed.get(file) ?? new Map();
    let lines = 0;
    for (const line of new Set([...a.keys(), ...b.keys()]))
      lines += Math.abs((a.get(line) ?? 0) - (b.get(line) ?? 0));
    if (lines === 0) continue;
    count.files.push({ file, lines });
    count.all += lines;
    if (CORE.test(file)) count.core += lines;
  }
  return count;
}

const flag = process.argv.indexOf('--reviewed');
const base = 'origin/main';
// CI checks out the merge of the PR into `main`, so it names the PR's own last commit.
const head = process.env.HEAD_SHA || 'HEAD';
const mark =
  flag === -1
    ? [...(process.env.PR_BODY ?? '').matchAll(REVIEWED)].at(-1)?.[1]
    : (process.argv[flag + 1] ?? '');

const reviewed = mark === undefined ? undefined : commit(mark);
const count = due(
  changesOf(base, head),
  reviewed === undefined ? new Map() : changesOf(base, reviewed),
);
const since = reviewed === undefined ? 'in this change' : `since the review of ${mark}`;
console.log(
  `Lines of code not reviewed ${since}: ${count.core} in the Core, the backend and kept data (limit ${LIMITS.core}), ${count.all} in all (limit ${LIMITS.all}).`,
);
if (mark !== undefined && reviewed === undefined)
  console.log(`The reviewed commit ${mark || '(none given)'} is not in the repository.`);

if (count.core <= LIMITS.core && count.all <= LIMITS.all) {
  console.log('No review is due.');
} else {
  const last = git('rev-parse', head).trim();
  const files = count.files
    .sort((a, b) => b.lines - a.lines)
    .slice(0, 40)
    .map(({ file, lines }) => `   ${String(lines).padStart(5)}  ${file}`)
    .join('\n');
  const range = reviewed === undefined ? `${base}...${last}` : `${reviewed}..${last}`;
  console.log(`${process.env.GITHUB_ACTIONS ? '::error::' : ''}A code review is due before the merge.
1. A fresh subagent that did not write the change reviews it, read-only: git diff ${range}
${files}
2. Fix the findings it confirms, commit and push.
3. Add to the PR body the commit it reviewed and the outcome: Reviewed: ${last} (<n> findings, <what became of them>)
A new commit leaves only its own lines to review. Never add the line without a review.`);
  process.exitCode = 1;
}
