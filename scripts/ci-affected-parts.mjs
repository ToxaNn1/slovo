#!/usr/bin/env node
/**
 * Which test parts of `ci.yml` a pull request, or a branch whose run is started
 * by hand, can affect. Writes one
 * `true`/`false` flag per part, the `--filter` arguments of the part "other
 * packages" and `matrix`, the jobs of the affected parts for the test job of
 * `ci.yml`, to GITHUB_OUTPUT when it is set, and prints them.
 *
 *   EVENT_NAME=pull_request BASE_SHA=<base sha> node scripts/ci-affected-parts.mjs
 *   EVENT_NAME=workflow_dispatch REF=refs/heads/<branch> node scripts/ci-affected-parts.mjs
 *
 * A branch is compared with where it left `origin/main`. Everything runs on any
 * other event, `main` started by hand included, when a changed file lies
 * outside the workspace packages and is not documentation (an Edition's
 * content, a root config, the lockfile, a workflow, a script), and when the
 * detection fails. A pull request of documentation alone runs nothing.
 * Otherwise a part runs when Turborepo counts its package as affected: changed,
 * or depending on a changed package.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The packages a part of its own tests; "other packages" tests the rest. */
const OWN_PARTS = {
  core: '@slovo/core',
  ui: '@slovo/ui',
  site: '@slovo/site',
  admin: '@slovo/admin',
  mobile: '@slovo/mobile',
  backend: '@slovo/backend',
};
/** Tested by a part or a job of their own, never by "other packages". */
const NOT_OTHER = ['@slovo/backend', '@slovo/core', '@slovo/ui', '@slovo/mobile', '@slovo/site'];
/** Deprecated and postponed by the owner (CLAUDE.md, «Deprecated: Студія Рупора»): never tested. */
const DEPRECATED = ['@slovo/studio', '@slovo/studio-render', '@slovo/studio-scenes'];

const DOCS = /^docs\/|\.md$/;
const IN_PACKAGES = /^(apps|packages|tools)\//;
// The app links to the legal pages by address and never reads them.
const SITE_ONLY = /^(editions\/[^/]+\/legal\/|\.github\/workflows\/pages\.yml$)/;
const MOBILE_ONLY = /^\.github\/workflows\/(maestro|ota-update)\.yml$/;

/**
 * The jobs of the test matrix and the part each one tests. `turbo` names the
 * job's Turborepo cache, `jest` the package whose Jest transforms the job
 * keeps; the commands read OTHER_FILTERS, SITE, ADMIN and MOBILE.
 */
const JOBS = [
  { name: 'Core', for: 'core', turbo: 'core', run: 'pnpm test --filter=@slovo/core' },
  // The UI's Jest tests, cut in three like the app's; its few Vitest tests run
  // once, in the first.
  {
    name: 'UI 1/3',
    for: 'ui',
    jest: 'packages/ui',
    shard: 1,
    run: 'pnpm --filter=@slovo/ui exec vitest run && pnpm --filter=@slovo/ui exec jest --shard=1/3',
  },
  ...[2, 3].map((shard) => ({
    name: `UI ${String(shard)}/3`,
    for: 'ui',
    jest: 'packages/ui',
    shard,
    run: `pnpm --filter=@slovo/ui exec jest --shard=${String(shard)}/3`,
  })),
  // The other packages but the backend, whose tests need Postgres: the job
  // "Backend" runs them. OTHER_FILTERS names the affected ones, or leaves out
  // the packages tested elsewhere when every part runs.
  { name: 'other packages', for: 'other', turbo: 'other', run: 'pnpm test $OTHER_FILTERS' },
  // Three small parts in one job, each run when it is affected: the site's
  // tests, the admin build and the app's Vitest tests.
  {
    name: 'site, admin build, app Vitest',
    for: 'small',
    turbo: 'small',
    run: [
      'status=0',
      'if [ "$SITE" = true ]; then pnpm test --filter=@slovo/site || status=1; fi',
      'if [ "$ADMIN" = true ]; then pnpm --filter=@slovo/admin build || status=1; fi',
      'if [ "$MOBILE" = true ]; then pnpm --filter=@slovo/mobile exec vitest run || status=1; fi',
      'exit $status',
    ].join('\n'),
  },
  // The app's Jest tests, the slowest part, cut in three.
  ...[1, 2, 3].map((shard) => ({
    name: `app ${String(shard)}/3`,
    for: 'mobile',
    jest: 'apps/mobile',
    shard,
    run: `pnpm --filter=@slovo/mobile exec jest --shard=${String(shard)}/3`,
  })),
];

const ALL_OTHER_FILTERS = [...NOT_OTHER, ...DEPRECATED]
  .map((name) => `--filter=!${name}`)
  .join(' ');

/** Every part on. */
function all(reason) {
  const flags = Object.fromEntries([...Object.keys(OWN_PARTS), 'other'].map((p) => [p, true]));
  return { reason, flags, otherFilters: ALL_OTHER_FILTERS };
}

/**
 * The parts for the changed files and the names of the affected packages.
 * `affected` is called only when the packages decide.
 */
function partsFor(changed, affected) {
  const files = changed.filter(Boolean);
  // The legal pages are Markdown, but the site builds them.
  const code = files.filter((file) => SITE_ONLY.test(file) || !DOCS.test(file));
  const outside = code.filter(
    (file) => !IN_PACKAGES.test(file) && !SITE_ONLY.test(file) && !MOBILE_ONLY.test(file),
  );
  if (outside.length > 0) return all(`changed outside the packages: ${outside[0]}`);
  const names = code.length === 0 ? [] : affected();
  const flags = Object.fromEntries(
    Object.entries(OWN_PARTS).map(([part, name]) => [part, names.includes(name)]),
  );
  if (code.some((file) => SITE_ONLY.test(file))) flags.site = true;
  if (code.some((file) => MOBILE_ONLY.test(file))) flags.mobile = true;
  const others = names
    .filter((name) => !NOT_OTHER.includes(name) && !DEPRECATED.includes(name))
    .sort();
  flags.other = others.length > 0;
  return {
    reason: `affected: ${names.join(' ') || 'none'}`,
    flags,
    otherFilters: others.map((name) => `--filter=${name}`).join(' '),
  };
}

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8' });
}

/** The packages Turborepo counts as affected since the base, dependents included. */
function turboAffected(base) {
  const { devDependencies } = JSON.parse(readFileSync('package.json', 'utf8'));
  const version = devDependencies.turbo.replace(/^[^\d]*/, '');
  const out = execFileSync(
    'npx',
    ['--yes', `turbo@${version}`, 'ls', '--affected', '--output=json'],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        TURBO_SCM_BASE: base,
        TURBO_SCM_HEAD: 'HEAD',
        TURBO_TELEMETRY_DISABLED: '1',
      },
    },
  );
  const { packages } = JSON.parse(out.slice(out.indexOf('{')));
  return packages.items.map((item) => item.name);
}

/** The matrix jobs of the parts the flags turn on; "small" runs with the site, the admin or the app. */
export function matrixFor(flags) {
  const on = { ...flags, small: flags.site || flags.admin || flags.mobile };
  return JOBS.filter((job) => on[job.for]);
}

/** The commit to compare with, or undefined when every part runs. */
function baseOf({ EVENT_NAME: event, BASE_SHA: base, REF: ref }) {
  if (event === 'pull_request') return base || undefined;
  if (event === 'workflow_dispatch' && ref?.startsWith('refs/heads/') && ref !== 'refs/heads/main')
    return git('merge-base', 'origin/main', 'HEAD').trim();
  return undefined;
}

function detect() {
  try {
    const base = baseOf(process.env);
    if (base === undefined) return all(`event ${process.env.EVENT_NAME ?? 'unknown'}`);
    const changed = git('diff', '--name-only', base, 'HEAD').split('\n');
    return partsFor(changed, () => turboAffected(base));
  } catch (error) {
    console.log(`::warning::Affected parts not detected, running every part: ${error.message}`);
    return all('detection failed');
  }
}

// Run as a script, also from a path with spaces or through a symlink.
if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  const { reason, flags, otherFilters } = detect();
  const lines = [
    ...Object.entries(flags).map(([part, on]) => `${part}=${on}`),
    `other_filters=${otherFilters}`,
    `matrix=${JSON.stringify(matrixFor(flags))}`,
  ];
  console.log(reason);
  console.log(lines.join('\n'));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
}
