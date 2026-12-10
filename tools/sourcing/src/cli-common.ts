/**
 * What every sourcing command shares: reading the list and opening the
 * Edition with the records of its content snapshot (ADR 0090), the real fetch
 * and clock, the shared cache, and the summary it
 * prints after the run.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  EDITIONS_DIR,
  EditionFolderError,
  openEditionWithSnapshot,
} from '@slovo/language-pack/edition';

import {
  defaultCacheDir,
  fetchPage,
  POLITE_INTERVAL_ENV,
  politeInterval,
  systemClock,
  type PipelineOptions,
  type SourcingResult,
} from './index';
import { runMetrics } from './report';
import { contentSnapshot } from './snapshot';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const toolDir = fileURLToPath(new URL('../', import.meta.url));

export interface CliInput {
  readonly listFile: string;
  readonly edition: string;
  readonly out: string | undefined;
  readonly cache: string | undefined;
  /** The `--snapshot <file>` the existing records are read from, if named. */
  readonly snapshot: string | undefined;
  /** The backend asked for the snapshot when no file is named: `$SLOVO_API_URL`. */
  readonly apiUrl: string | undefined;
}

export type CliRun =
  | { readonly ok: true; readonly list: string; readonly options: PipelineOptions }
  | { readonly ok: false; readonly exitCode: number };

/**
 * Reads the list and opens the Edition with the records of its content
 * snapshot, so every draft is checked against the Edition's real records;
 * prints why and gives the exit code when any of them fails.
 */
export async function prepareRun(input: CliInput): Promise<CliRun> {
  const cwd = process.env['INIT_CWD'] ?? process.cwd();
  const listPath = resolve(cwd, input.listFile);
  if (!existsSync(listPath)) {
    console.error(`No list at ${listPath}`);
    return { ok: false, exitCode: 2 };
  }
  const snapshot = await contentSnapshot({
    editionId: input.edition,
    file: input.snapshot === undefined ? undefined : resolve(cwd, input.snapshot),
    apiUrl: input.apiUrl,
  });
  if (!snapshot.ok) {
    console.error(snapshot.error);
    return { ok: false, exitCode: 2 };
  }
  try {
    const edition = openEditionWithSnapshot(EDITIONS_DIR, input.edition, snapshot.snapshot);
    return {
      ok: true,
      list: readFileSync(listPath, 'utf8'),
      options: {
        edition,
        outDir: input.out === undefined ? join(toolDir, 'review') : resolve(cwd, input.out),
        cacheDir: input.cache === undefined ? defaultCacheDir() : resolve(cwd, input.cache),
        fetch: fetchPage,
        clock: systemClock,
        minIntervalMs: politeInterval(process.env[POLITE_INTERVAL_ENV]),
        random: Math.random,
        log: (message) => {
          console.error(message);
        },
      },
    };
  } catch (error) {
    if (!(error instanceof EditionFolderError)) throw error;
    console.error(error.message);
    return { ok: false, exitCode: 2 };
  }
}

/** The host every kind drafts from: a run that could not reach it drafted nothing it should have. */
const GOROH_HOST = 'goroh.pp.ua';

/**
 * Prints a line per Lemma, the requests made, the run metrics and where the review report is;
 * gives the exit code: 1 for bad input, 3 when a line failed to fetch or
 * goroh.pp.ua was unreachable, so a script tells a dead run from a good one.
 */
export function printSummary(result: SourcingResult): number {
  if (!result.ok) {
    console.error('Nothing fetched; fix the input first:');
    for (const error of result.errors) console.error(`  ${error}`);
    return 1;
  }
  const { lemmas, requests } = result.report;
  for (const lemma of lemmas) {
    const ready = lemma.drafts.filter((draft) => draft.ready).length;
    const kinds = new Set(
      [...lemma.flags, ...lemma.drafts.flatMap((draft) => draft.flags)].map((flag) => flag.kind),
    );
    console.log(
      `${lemma.lemma}: ${String(lemma.drafts.length)} draft(s), ${String(ready)} ready` +
        (kinds.size > 0 ? `; flags: ${[...kinds].join(', ')}` : ''),
    );
  }
  console.log(
    `Requests: ${String(requests.network)} to the network, ${String(requests.cached)} from the cache, ${String(requests.backoffs)} back-off(s)`,
  );
  for (const [host, reason] of Object.entries(requests.unreachable)) {
    console.log(`Skipped for this run: ${host} (${reason})`);
  }
  console.log('Run metrics:');
  for (const metric of runMetrics(result.report)) console.log(`  ${metric}`);
  console.log(`Review report: ${displayPath(result.reportFile)}`);
  const fetchFailed = lemmas.some((lemma) =>
    [...lemma.flags, ...lemma.drafts.flatMap((draft) => draft.flags)].some(
      (flag) => flag.kind === 'fetch-failed',
    ),
  );
  return fetchFailed || GOROH_HOST in requests.unreachable ? 3 : 0;
}

/** A path relative to the repo root when it lies inside the repo, absolute otherwise. */
function displayPath(path: string): string {
  const fromRoot = relative(repoRoot, path);
  return fromRoot.startsWith('..') ? path : fromRoot;
}
