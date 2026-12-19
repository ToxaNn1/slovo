/**
 * `source:idioms --from nomis`: the sayings of Номис 1864 as Idiom candidates
 * for the owner's review (ADR 0196). Reads the pinned OCR text and the word
 * forms from the sourcing cache, checks every saying against the forms and
 * the content snapshot, and writes `candidates.tsv`, `flagged.tsv` and
 * `dropped.tsv` to the `idioms-nomis/` folder of the review folder.
 * `--review <tsv>` takes the editor's fixes and drops of flagged sayings.
 * Nothing is written to the content database.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defaultCacheDir, fetchBytes } from './node-ports';
import { readNomis } from './nomis';
import { nomisCandidates, nomisTables, parseReview, type ReviewDecision } from './nomis-ocr';
import { loadNomisOcr, loadWordForms } from './nomis-sources';
import { contentSnapshot } from './snapshot';

const toolDir = fileURLToPath(new URL('../', import.meta.url));

export interface NomisCliInput {
  readonly edition: string;
  readonly snapshot: string | undefined;
  readonly apiUrl: string | undefined;
  readonly review: string | undefined;
  readonly out: string | undefined;
  readonly cache: string | undefined;
}

export async function runNomis(input: NomisCliInput): Promise<number> {
  const cwd = process.env['INIT_CWD'] ?? process.cwd();
  const snapshot = await contentSnapshot({
    editionId: input.edition,
    file: input.snapshot === undefined ? undefined : resolve(cwd, input.snapshot),
    apiUrl: input.apiUrl,
  });
  if (!snapshot.ok) {
    console.error(snapshot.error);
    return 2;
  }
  let review: ReadonlyMap<string, ReviewDecision> = new Map();
  if (input.review !== undefined) {
    const path = resolve(cwd, input.review);
    if (!existsSync(path)) {
      console.error(`No review file at ${path}`);
      return 2;
    }
    const parsed = parseReview(readFileSync(path, 'utf8'));
    if (!parsed.ok) {
      console.error(parsed.errors.join('\n'));
      return 1;
    }
    review = parsed.decisions;
  }
  const sources = {
    cacheDir: input.cache === undefined ? defaultCacheDir() : resolve(cwd, input.cache),
    download: fetchBytes,
    log: (message: string) => {
      console.error(message);
    },
  };
  const sayings = readNomis(await loadNomisOcr(sources));
  const check = nomisCandidates({
    sayings,
    lexicon: await loadWordForms(sources),
    existing: snapshot.snapshot.idioms.map((idiom) => idiom.expression),
    review,
  });
  const outDir = join(
    input.out === undefined ? join(toolDir, 'review') : resolve(cwd, input.out),
    'idioms-nomis',
  );
  mkdirSync(outDir, { recursive: true });
  const tables = nomisTables(check);
  writeFileSync(join(outDir, 'candidates.tsv'), tables.candidates);
  writeFileSync(join(outDir, 'flagged.tsv'), tables.flagged);
  writeFileSync(join(outDir, 'dropped.tsv'), tables.dropped);
  console.log(
    `${String(sayings.length)} sayings: ${String(check.candidates.length)} candidates, ` +
      `${String(check.flagged.length)} flagged, ${String(check.dropped.length)} dropped; see ${outDir}`,
  );
  return 0;
}
