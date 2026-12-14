/**
 * PluG, the public-domain part of ГРАК (Zenodo record 19482961, CC BY 4.0),
 * as a Word source (ADR 0235): an index of Lemma → how often the texts use it
 * and a few sentences with their author, work and year, built once offline
 * from the pinned files and kept in the sourcing cache, never committed.
 */
import { z } from 'zod';

import type { PinnedFile } from './lemma-sources';

const ZENODO = 'https://zenodo.org/api/records/19482961/files';

/** The texts, one `.txt` per document under `PLuG2_texts/`. */
export const PLUG_TEXTS: PinnedFile = {
  url: `${ZENODO}/PLuG2_texts.zip/content`,
  sha256: 'ff1ff139049539fc7c9ab69b006c12444567989758738baa948cfa0837aabe23',
};

/** One row per document: its path, name, date, author, orthography… */
export const PLUG_METADATA: PinnedFile = {
  url: `${ZENODO}/PluG2_metadata.psv/content`,
  sha256: 'a9f79149606b570ebd6895020292eb06016d883e5c75dcb38a6e2cfd15378494',
};

/** How the corpus asks to be named wherever its sentences are used. */
export const PLUG_CITATION = 'PluG: Pluperfect GRAC (Zenodo 19482961, CC BY 4.0)';

/** The folder of the texts inside the archive. */
export const PLUG_TEXTS_FOLDER = 'PLuG2_texts/';

/** A document the index reads. */
export interface PlugDocument {
  readonly author: string;
  readonly work: string;
  /** The year it was written, when the metadata gives one. */
  readonly year?: number | undefined;
}

/** A sentence of PluG with the document it is from. */
export interface PlugSentence extends PlugDocument {
  readonly text: string;
}

export interface PlugUsage {
  /** Every use of the Lemma in the documents read. */
  readonly count: number;
  /** A few sentences, each by another author. */
  readonly sentences: readonly PlugSentence[];
}

/** Orthographies read: modern, and Скрипник's of 1928; not желехівка or Кулішівка. */
const MODERN_ORTHOGRAPHY = new Set(['', 'CONT', 'SKRY']);

/**
 * The documents the index reads, by path: an author named, written in
 * Ukrainian, not a translation, in a modern orthography.
 */
export function plugDocuments(psv: string): ReadonlyMap<string, PlugDocument> {
  const [header = [], ...rows] = psvRows(psv);
  const column = (name: string) => header.indexOf(name);
  const at = {
    path: column('path'),
    name: column('doc.name'),
    date: column('doc.date'),
    original: column('doc.original'),
    orthography: column('doc.orthography'),
    author: column('doc.author'),
    translator: column('doc.translator'),
  };
  const documents = new Map<string, PlugDocument>();
  for (const row of rows) {
    const field = (index: number) => (row[index] ?? '').trim();
    const author = field(at.author);
    if (author === '' || field(at.original) !== 'UK' || field(at.translator) !== '') continue;
    if (!MODERN_ORTHOGRAPHY.has(field(at.orthography))) continue;
    const year = /\d{4}/u.exec(field(at.date))?.[0];
    documents.set(field(at.path), {
      author,
      work: field(at.name),
      ...(year === undefined ? {} : { year: Number(year) }),
    });
  }
  return documents;
}

/** Rows of `|`-separated fields, each in `"…"` with `""` for a quote. */
function* psvRows(psv: string): Generator<string[]> {
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let at = 0; at < psv.length; at += 1) {
    const char = psv.charAt(at);
    if (quoted) {
      if (char !== '"') field += char;
      else if (psv[at + 1] === '"') {
        field += '"';
        at += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === '|') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/u, ''));
      yield row;
      row = [];
      field = '';
    } else field += char;
  }
  if (field !== '' || row.length > 0) yield [...row, field];
}

const SHORTEST_SENTENCE = 40;
const LONGEST_SENTENCE = 220;

/**
 * The sentences of a text fit to quote: whole (from a capital or a quote to
 * its end mark), 40 to 220 characters, with no editorial bracket and no cut.
 */
export function sentencesOf(text: string): string[] {
  return text
    .split(/\n/u)
    .flatMap((paragraph) => paragraph.split(/(?<=[.!?…])\s+(?=[«"—–-]?\s*\p{Lu})/u))
    .map((sentence) => sentence.replace(/\s+/gu, ' ').trim())
    .filter(
      (sentence) =>
        sentence.length >= SHORTEST_SENTENCE &&
        sentence.length <= LONGEST_SENTENCE &&
        /^[«"—–-]?\s*\p{Lu}/u.test(sentence) &&
        /[.!?]["»]?$/u.test(sentence) &&
        !/[[\]]|\.\.|…/u.test(sentence),
    );
}

const WORD = /\p{L}+(?:['’ʼ-]\p{L}+)*/gu;

/** The word forms of a sentence, lower-case, apostrophes as the dictionary writes them. */
function formsOf(sentence: string): string[] {
  return (sentence.match(WORD) ?? []).map((form) => form.toLowerCase().replace(/[’ʼ]/gu, "'"));
}

/** The sentences a Lemma keeps in the index, each by another author. */
const SENTENCES_PER_LEMMA = 3;

/** FNV-1a of a sentence: the stable lot that picks the sentences a Lemma keeps. */
function lotOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

interface Kept {
  readonly lot: number;
  readonly sentence: PlugSentence;
}

/**
 * Offers a sentence to a Lemma's few: one per author, the lowest lots win, so
 * the choice spreads over the corpus and is the same in any order of texts.
 */
function offer(kept: Kept[], candidate: Kept): void {
  const same = kept.findIndex(({ sentence }) => sentence.author === candidate.sentence.author);
  if (same !== -1) {
    if (candidate.lot < (kept[same]?.lot ?? 0)) kept[same] = candidate;
    return;
  }
  if (kept.length < SENTENCES_PER_LEMMA) {
    kept.push(candidate);
    return;
  }
  const highest = kept.reduce((top, one, at) => (one.lot > (kept[top]?.lot ?? 0) ? at : top), 0);
  if (candidate.lot < (kept[highest]?.lot ?? 0)) kept[highest] = candidate;
}

/**
 * The index as text, one Lemma per line: `<lemma>\t<count>\t<sentences JSON>`.
 * The texts are read twice: once for their word forms, which `lemmatise` maps
 * to the Lemmas worth indexing, then to count each Lemma and keep sentences.
 */
export function buildPlugIndex({
  documents,
  texts,
  lemmatise,
}: {
  readonly documents: ReadonlyMap<string, PlugDocument>;
  readonly texts: () => Iterable<{ readonly path: string; readonly text: string }>;
  readonly lemmatise: (forms: ReadonlySet<string>) => ReadonlyMap<string, readonly string[]>;
}): string {
  const forms = new Set<string>();
  for (const { path, text } of texts()) {
    if (!documents.has(path)) continue;
    for (const form of formsOf(text)) forms.add(form);
  }
  const lemmasOf = lemmatise(forms);
  forms.clear();

  const index = new Map<string, { count: number; kept: Kept[] }>();
  for (const { path, text } of texts()) {
    const document = documents.get(path);
    if (document === undefined) continue;
    const quotable = new Set(sentencesOf(text));
    for (const sentence of text.split(/(?<=[.!?…])\s+|\n/u)) {
      const clean = sentence.replace(/\s+/gu, ' ').trim();
      const uses = new Map<string, number>();
      for (const form of formsOf(clean))
        for (const lemma of lemmasOf.get(form) ?? []) uses.set(lemma, (uses.get(lemma) ?? 0) + 1);
      for (const [lemma, count] of uses) {
        const entry = index.get(lemma) ?? { count: 0, kept: [] };
        index.set(lemma, entry);
        entry.count += count;
        if (quotable.has(clean)) {
          offer(entry.kept, { lot: lotOf(clean), sentence: { text: clean, ...document } });
        }
      }
    }
  }
  return [...index]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([lemma, { count, kept }]) =>
      [
        lemma,
        String(count),
        JSON.stringify([...kept].sort((a, b) => a.lot - b.lot).map(({ sentence }) => sentence)),
      ].join('\t'),
    )
    .join('\n');
}

const Sentences = z.array(
  z.object({
    text: z.string(),
    author: z.string(),
    work: z.string(),
    year: z.number().int().optional(),
  }),
);

/** The index file as a lookup: a Lemma's usage, `undefined` when PluG has none. */
export function readPlugIndex(tsv: string): (lemma: string) => PlugUsage | undefined {
  const lines = new Map<string, string>();
  for (const line of tsv.split('\n')) {
    const tab = line.indexOf('\t');
    if (tab > 0) lines.set(line.slice(0, tab), line.slice(tab + 1));
  }
  return (lemma) => {
    const rest = lines.get(lemma);
    if (rest === undefined) return undefined;
    const tab = rest.indexOf('\t');
    const sentences = Sentences.safeParse(JSON.parse(rest.slice(tab + 1)));
    return {
      count: Number(rest.slice(0, tab)),
      sentences: sentences.success ? sentences.data : [],
    };
  };
}
