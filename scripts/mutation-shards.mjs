// The shards of the Mutation testing workflow (.github/workflows/mutation.yml).
// A full Stryker run over the Core takes about ten hours on one runner, more
// than a job may last, so the run is cut into shards and each one is a job.
//
//   node scripts/mutation-shards.mjs plan
//     The matrix: every workspace that has a stryker.config.js, cut into as
//     many shards as its code needs. Written to GITHUB_OUTPUT when it is set.
//   node scripts/mutation-shards.mjs files <workspace> <shard> <of>
//     The files of one shard, comma-separated, for `stryker run --mutate`.
//   node scripts/mutation-shards.mjs report <dir>
//     Reads the shards' reports (<dir>/<artifact>/mutation.json), writes one
//     merged report per workspace into <dir>, prints the scores as Markdown,
//     and exits 1 when a shard gave no report or a score is under the break
//     floor of its stryker.config.js.

import {
  appendFileSync,
  existsSync,
  globSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// The code of one shard: about 1,600 mutants of the Core, an hour of a runner.
const SHARD_BYTES = 140_000;
// The backend's tests run on Postgres, and a mutant of it takes about three
// times as long.
const SHARD_BYTES_OF = { 'apps/backend': 50_000 };

const USAGE =
  'Usage: node scripts/mutation-shards.mjs plan | files <workspace> <shard> <of> | report <dir>';

function fail(message) {
  console.error(`${message}\n${USAGE}`);
  process.exit(2);
}

function workspaces() {
  return globSync('{apps,packages,tools}/*/stryker.config.js', { cwd: root })
    .map((file) => dirname(file))
    .sort();
}

async function configOf(workspace) {
  const { default: config } = await import(
    pathToFileURL(join(root, workspace, 'stryker.config.js')).href
  );
  return config;
}

// The files the workspace's config mutates, the heaviest first.
async function mutatedFiles(workspace) {
  const { mutate } = await configOf(workspace);
  const cwd = join(root, workspace);
  const left = mutate
    .filter((pattern) => pattern.startsWith('!'))
    .map((pattern) => pattern.slice(1));
  return globSync(
    mutate.filter((pattern) => !pattern.startsWith('!')),
    { cwd, exclude: left },
  )
    .map((file) => ({ file, bytes: statSync(join(cwd, file)).size }))
    .sort((a, b) => b.bytes - a.bytes || (a.file < b.file ? -1 : 1));
}

function shardCount(workspace, files) {
  const bytes = files.reduce((sum, file) => sum + file.bytes, 0);
  return Math.max(1, Math.ceil(bytes / (SHARD_BYTES_OF[workspace] ?? SHARD_BYTES)));
}

// Each file goes to the lightest shard so far, the heaviest file first, so
// the shards come out about equal and each holds files of many modules.
function shardsOf(files, count) {
  const shards = Array.from({ length: count }, () => ({ bytes: 0, files: [] }));
  for (const { file, bytes } of files) {
    const lightest = shards.reduce((a, b) => (b.bytes < a.bytes ? b : a));
    lightest.bytes += bytes;
    lightest.files.push(file);
  }
  return shards.map((shard) => shard.files.sort());
}

const slugOf = (workspace) => workspace.replaceAll('/', '-');
const artifactOf = (workspace, shard) => `mutation-${slugOf(workspace)}-${shard}`;

async function plan() {
  const matrix = [];
  for (const workspace of workspaces()) {
    const of = shardCount(workspace, await mutatedFiles(workspace));
    for (let shard = 1; shard <= of; shard += 1) {
      matrix.push({ workspace, shard, of, artifact: artifactOf(workspace, shard) });
    }
  }
  const line = `matrix=${JSON.stringify(matrix)}`;
  console.log(line);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${line}\n`);
}

async function files(workspace, shard, of) {
  if (!workspaces().includes(workspace)) fail(`"${workspace}" has no stryker.config.js.`);
  if (!(Number.isInteger(of) && Number.isInteger(shard) && shard >= 1 && shard <= of)) {
    fail(`Shard "${shard}" of "${of}" is not a shard.`);
  }
  console.log(shardsOf(await mutatedFiles(workspace), of)[shard - 1].join(','));
}

// Stryker's score: the mutants a test caught, of those that could be caught.
function tally(mutants) {
  const count = (status) => mutants.filter((mutant) => mutant.status === status).length;
  const detected = count('Killed') + count('Timeout');
  const valid = detected + count('Survived') + count('NoCoverage');
  return { detected, valid, survived: count('Survived'), uncovered: count('NoCoverage') };
}

const percent = ({ detected, valid }) =>
  valid ? `${((100 * detected) / valid).toFixed(2)} %` : 'n/a';
const ratio = ({ detected, valid }) => (valid ? detected / valid : 1);

// `src/game/round-plan.ts` belongs to `src/game`, `src/local-date.ts` to `src`.
const moduleOf = (file) => file.split('/').slice(0, -1).slice(0, 2).join('/');

function table(head, rows) {
  return [
    `| ${head} | Mutants | Detected | Survived | No test | Score |`,
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...rows.map(
      ([name, t]) =>
        `| ${name} | ${t.valid} | ${t.detected} | ${t.survived} | ${t.uncovered} | ${percent(t)} |`,
    ),
  ];
}

async function report(dir) {
  const lines = ['## Mutation score'];
  let passed = true;
  const found = workspaces();
  if (found.length === 0) passed = false;
  for (const workspace of found) {
    const config = await configOf(workspace);
    const of = shardCount(workspace, await mutatedFiles(workspace));
    const missing = [];
    let merged = { files: {} };
    for (let shard = 1; shard <= of; shard += 1) {
      const file = join(dir, artifactOf(workspace, shard), 'mutation.json');
      if (!existsSync(file)) {
        missing.push(shard);
        continue;
      }
      // A shard's tests carry ids of that run alone, so the merged report
      // keeps the mutants and drops what points at the tests.
      const {
        files: shardFiles,
        testFiles: _testFiles,
        ...rest
      } = JSON.parse(readFileSync(file, 'utf8'));
      for (const source of Object.values(shardFiles)) {
        source.mutants = source.mutants.map(
          ({ coveredBy: _coveredBy, killedBy: _killedBy, ...mutant }) => mutant,
        );
      }
      merged = { ...rest, files: { ...merged.files, ...shardFiles } };
    }
    writeFileSync(join(dir, `${slugOf(workspace)}.json`), JSON.stringify(merged));

    const perFile = Object.entries(merged.files).map(([file, { mutants }]) => [
      file,
      tally(mutants),
    ]);
    const total = tally(Object.values(merged.files).flatMap(({ mutants }) => mutants));
    const floor = config.thresholds?.break ?? null;
    lines.push('', `### ${workspace}: ${percent(total)}`, '');
    lines.push(
      `${total.detected} of ${total.valid} mutants detected; ${total.survived} survived and ${total.uncovered} have no test.`,
    );
    if (missing.length > 0) {
      passed = false;
      lines.push(
        '',
        `**Not the whole workspace:** ${missing.length} of ${of} shards gave no report (${missing.join(', ')}).`,
      );
    }
    if (floor !== null && total.valid > 0 && 100 * ratio(total) < floor) {
      passed = false;
      lines.push('', `**Under the floor of ${floor} %.**`);
    }

    const modules = new Map();
    for (const [file, { mutants }] of Object.entries(merged.files)) {
      modules.set(moduleOf(file), [...(modules.get(moduleOf(file)) ?? []), ...mutants]);
    }
    const byScore = (a, b) => ratio(a[1]) - ratio(b[1]) || (a[0] < b[0] ? -1 : 1);
    lines.push(
      '',
      ...table(
        'Module',
        [...modules].map(([name, mutants]) => [name, tally(mutants)]).sort(byScore),
      ),
    );
    const weakest = perFile
      .filter(([, t]) => t.valid >= 10)
      .sort(byScore)
      .slice(0, 15);
    lines.push('', ...table('Weakest file', weakest));
  }
  console.log(lines.join('\n'));
  process.exit(passed ? 0 : 1);
}

const [command, ...args] = process.argv.slice(2);
if (command === 'plan' && args.length === 0) await plan();
else if (command === 'files' && args.length === 3)
  await files(args[0], Number(args[1]), Number(args[2]));
else if (command === 'report' && args.length === 1) await report(args[0]);
else fail('Unknown command.');
