/**
 * Drafts Idioms from goroh «Фразеологія» for a list of Lemmas, for human review:
 *
 *   pnpm source:idioms <idiom-list> --edition <id> [--snapshot <file>] [--out <dir>] [--cache <dir>]
 *
 * The list has one Lemma per line, `<lemma> [idiom|proverb]` (`idiom` when
 * left out), with `#` comments. Drafts, incomplete drafts and
 * `review-report.md` go to the `idioms/` folder of the review folder,
 * `tools/sourcing/review/` (git-ignored); fetched pages go to the cache
 * `source:words` uses.
 *
 *   pnpm source:idioms --from nomis --edition <id> [--snapshot <file>] [--review <tsv>] [--out <dir>] [--cache <dir>]
 *
 * lists the sayings of Номис 1864 as candidates instead (`cli-nomis.ts`).
 */
import { parseArgs } from 'node:util';

import { prepareRun, printSummary } from './cli-common';
import { runNomis } from './cli-nomis';
import { sourceIdioms } from './index';

const USAGE =
  'Usage: pnpm source:idioms <idiom-list> --edition <id> [--snapshot <file>] [--out <dir>] [--cache <dir>]\n' +
  '       pnpm source:idioms --from nomis --edition <id> [--snapshot <file>] [--review <tsv>] [--out <dir>] [--cache <dir>]';

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      edition: { type: 'string' },
      out: { type: 'string' },
      cache: { type: 'string' },
      snapshot: { type: 'string' },
      from: { type: 'string' },
      review: { type: 'string' },
    },
  });
  if (values.from !== undefined || values.review !== undefined) {
    if (values.from !== 'nomis' || positionals.length > 0 || values.edition === undefined) {
      console.error(USAGE);
      return 2;
    }
    return runNomis({
      edition: values.edition,
      snapshot: values.snapshot,
      apiUrl: process.env['SLOVO_API_URL'],
      review: values.review,
      out: values.out,
      cache: values.cache,
    });
  }
  const [listFile] = positionals;
  const { edition } = values;
  if (listFile === undefined || positionals.length > 1 || edition === undefined) {
    console.error(USAGE);
    return 2;
  }
  const run = await prepareRun({
    listFile,
    edition,
    out: values.out,
    cache: values.cache,
    snapshot: values.snapshot,
    apiUrl: process.env['SLOVO_API_URL'],
  });
  if (!run.ok) return run.exitCode;
  return printSummary(await sourceIdioms({ ...run.options, idiomList: run.list }));
}

process.exitCode = await main();
