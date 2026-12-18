/**
 * Drafts Words for a list of Lemmas, for human review:
 *
 *   pnpm source:words <lemma-list> --edition <id> [--snapshot <file>] [--out <dir>] [--cache <dir>]
 *                     [--sum off|auto|direct|wayback] [--grac on|off] [--plug on|off]
 *
 * The list has one Lemma per line, `<lemma> <category id> <rarity>`, with
 * `#` comments; a Category `?` drafts the Word without one, flagged
 * `category-unassigned`, for the writer to assign after sourcing. Drafts, incomplete drafts and `review-report.md` go to the
 * `words/` folder of the review folder, `tools/sourcing/review/` (git-ignored). Fetched pages go to one cache shared by every worktree and
 * run on the machine: `--cache`, else `$SLOVO_SOURCING_CACHE`, else
 * `$XDG_CACHE_HOME/slovo-sourcing` or `~/.cache/slovo-sourcing`. goroh.pp.ua
 * is the source, after the СУМ-11 articles of the pinned dump; sum.in.ua and the Wayback Machine are asked for Definitions
 * only with `--sum auto|direct|wayback`, each tried once per run. A Lemma whose
 * only article points at another is followed one step, judged by `wordfreq`.
 * A Lemma no explanatory dictionary has is drafted from Грінченко, once
 * `pnpm source:hrinchenko` has built its index, else from ЕСУМ's gloss, both
 * flagged `write-fresh`. With `--grac on`, ГРАК is asked once per Lemma for its
 * hits and lines; with `--plug on`, the PluG index (built once into the cache)
 * gives its sentences: both go to `words/usage/<id>.json` (ADR 0235).
 */
import { parseArgs } from 'node:util';

import { prepareRun, printSummary } from './cli-common';
import { cachedHrinchenko } from './hrinchenko';
import { sourceWords, type SumAccess } from './index';
import { loadPlugIndex, loadSumArticles, loadWordfreq } from './lemma-sources';
import { fetchBytes } from './node-ports';
import { zipfOf } from './wordfreq';

const USAGE =
  'Usage: pnpm source:words <lemma-list> --edition <id> [--snapshot <file>] [--out <dir>] [--cache <dir>] [--sum off|auto|direct|wayback] [--grac on|off] [--plug on|off]';
const SUM_ACCESS: readonly SumAccess[] = ['auto', 'direct', 'wayback', 'off'];
const SWITCH = ['on', 'off'] as const;

async function main(): Promise<number> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      edition: { type: 'string' },
      out: { type: 'string' },
      cache: { type: 'string' },
      snapshot: { type: 'string' },
      sum: { type: 'string', default: 'off' },
      grac: { type: 'string', default: 'off' },
      plug: { type: 'string', default: 'off' },
    },
  });
  const [listFile] = positionals;
  const sumAccess = SUM_ACCESS.find((access) => access === values.sum);
  const { edition } = values;
  const grac = SWITCH.find((value) => value === values.grac);
  const plugSwitch = SWITCH.find((value) => value === values.plug);
  if (
    grac === undefined ||
    plugSwitch === undefined ||
    listFile === undefined ||
    positionals.length > 1 ||
    edition === undefined ||
    sumAccess === undefined
  ) {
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
  // Грінченко's index, once `pnpm source:hrinchenko` has built it (ADR 0207).
  const hrinchenko = cachedHrinchenko(run.options.cacheDir) ?? new Map();
  const files = {
    cacheDir: run.options.cacheDir,
    download: fetchBytes,
    log: (message: string) => {
      console.error(message);
    },
  };
  const frequencies = await loadWordfreq(files);
  // СУМ-11 from the pinned dump, asked before goroh's «Тлумачення» (ADR 0229).
  const sumArticle = await loadSumArticles(files);
  // PluG's sentences, from the index built once into the cache (ADR 0235).
  const plug = plugSwitch === 'on' ? await loadPlugIndex(files) : undefined;
  return printSummary(
    await sourceWords({
      ...run.options,
      lemmaList: run.list,
      sumAccess,
      hrinchenko,
      sumArticle,
      zipf: (lemma) => zipfOf(frequencies, lemma),
      grac,
      ...(plug === undefined ? {} : { plug }),
    }),
  );
}

process.exitCode = await main();
