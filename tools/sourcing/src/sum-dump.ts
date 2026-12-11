/**
 * СУМ-11 read offline from bakustarver's pinned tab file (ADR 0229): a
 * Lemma's explanatory article without a goroh «Тлумачення» request.
 *
 * The file has one line per headword, `<key>\t<article html>`, the key as
 * `sum-registry.ts` reads it and the html's paragraphs joined by a literal
 * `\n`. The reader indexes where each line starts and reads a line from disk
 * only when its Lemma is asked for, so the article text is never held whole.
 * The parser reads an article into the shape goroh's article reader gives.
 */
import { closeSync, openSync, readSync } from 'node:fs';

import type { Source } from '@slovo/contracts';
import { HTMLElement, NodeType, parse, type Node } from 'node-html-parser';

import type { ArticleDefinition, ArticleExample, DictionaryArticle } from './article';
import { PLAIN_LABELS } from './goroh';
import { sumKey } from './sum-registry';
import { squeeze, SUM_11_SHORT_NAME } from './text';
import { isCrossReference } from './word-filters';

/** How a draft cites an article read from the dump: by the dictionary, never the file. */
export const SUM_11_SOURCE: Source = {
  title: 'Тлумачний словник української мови в 11 томах',
  shortName: SUM_11_SHORT_NAME,
};

/** The html of the dump's lines filed under a Lemma's key, `undefined` when it has none. */
export type SumArticle = (lemma: string) => string | undefined;

/** How much of the file is read at a time while indexing it. */
const CHUNK_BYTES = 8 * 1024 * 1024;
const NEWLINE = 0x0a;
const TAB = 0x09;

/**
 * Indexes the tab file at `path`: each key's lines by their byte range. Only
 * the keys are decoded; a line's article is read from disk when asked for.
 */
export function sumArticleIndex(path: string): SumArticle {
  const starts: number[] = [];
  const ends: number[] = [];
  const lines = new Map<string, number[]>();
  const file = openSync(path, 'r');
  try {
    const chunk = Buffer.alloc(CHUNK_BYTES);
    let carried = Buffer.alloc(0);
    let carriedFrom = 0;
    for (let position = 0; ;) {
      const read = readSync(file, chunk, 0, CHUNK_BYTES, position);
      const bytes = Buffer.concat([carried, chunk.subarray(0, read)]);
      let lineStart = 0;
      for (;;) {
        const newline = bytes.indexOf(NEWLINE, lineStart);
        // The last line may have no newline: it ends with the file.
        const end = newline >= 0 ? newline : read === 0 ? bytes.length : -1;
        if (end < 0) break;
        const tab = bytes.indexOf(TAB, lineStart);
        if (tab > lineStart && tab < end && bytes[lineStart] !== 0x23) {
          const line = starts.length;
          starts.push(carriedFrom + lineStart);
          ends.push(carriedFrom + end);
          for (const headword of bytes.toString('utf8', lineStart, tab).split('|')) {
            if (headword === '' || headword.includes('…')) continue;
            const key = sumKey(headword);
            const known = lines.get(key);
            if (known === undefined) lines.set(key, [line]);
            else if (!known.includes(line)) known.push(line);
          }
        }
        lineStart = end + 1;
        if (newline < 0) break;
      }
      if (read === 0) break;
      carried = Buffer.from(bytes.subarray(Math.min(lineStart, bytes.length)));
      carriedFrom += Math.min(lineStart, bytes.length);
      position += read;
    }
  } finally {
    closeSync(file);
  }
  return (lemma) => {
    const found = lines.get(sumKey(lemma));
    if (found === undefined) return undefined;
    const reader = openSync(path, 'r');
    try {
      return found
        .map((line) => {
          const start = starts[line] ?? 0;
          const bytes = Buffer.alloc((ends[line] ?? start) - start);
          readSync(reader, bytes, 0, bytes.length, start);
          const text = bytes.toString('utf8');
          return text.slice(text.indexOf('\t') + 1);
        })
        .join('\\n');
    } finally {
      closeSync(reader);
    }
  };
}

/**
 * The first Definition of a Lemma whose every СУМ-11 article in the dump
 * only points at another («Те саме, що…», «Див.…», «Пестл. до…»), read with
 * no request; `undefined` when an article explains it or the dump lacks it.
 */
export function sumCrossReference(sumArticle: SumArticle, lemma: string): string | undefined {
  const html = sumArticle(lemma);
  if (html === undefined) return undefined;
  const references = parseSumDumpArticles(html, lemma).map(
    (article) => article.definitions[0]?.text,
  );
  if (references.length === 0) return undefined;
  const pointing = references.filter(
    (text): text is string => text !== undefined && isCrossReference(text),
  );
  return pointing.length === references.length ? pointing[0] : undefined;
}

/** The labels of СУМ-11 by their abbreviations, without the final full stop, by their full names. */
const LABELS: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    Object.entries(PLAIN_LABELS).map(([abbreviation, name]) => [
      abbreviation.replace(/\.$/, ''),
      name,
    ]),
  ),
  ч: 'чоловічий рід',
  ж: 'жіночий рід',
  с: 'середній рід',
  мн: 'множина',
  док: 'доконаний вид',
  недок: 'недоконаний вид',
  присл: 'прислівник',
  займ: 'займенник',
  числ: 'числівник',
  прийм: 'прийменник',
  спол: 'сполучник',
  част: 'частка',
  виг: 'вигук',
  діал: 'діалектне',
};

/** The full name of an abbreviated label, `undefined` when it is none the dictionary uses. */
function labelName(abbreviation: string): string | undefined {
  return LABELS[squeeze(abbreviation).replace(/\.$/, '')];
}

/** The labels of an italic run such as `ч., зневажл.` or `недок. і док.`; one not known stays as printed. */
function labelsOf(text: string): string[] {
  return squeeze(text)
    .split(/,\s*|\s+і\s+/)
    .map((part) => part.trim())
    .filter((part) => part !== '' && part !== '.')
    .map((part) => labelName(part) ?? part);
}

/** `див.` printed in italics opens a cross-reference, not a label. */
const SEE = /^див\.?$/iu;

/** The marks of a set phrase (◊) or a term (∆, ▲), whose paragraph and Examples are skipped. */
const PHRASE_MARKS = /^[◊∆▲♦]/u;

const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/**
 * The markers СУМ puts in front of an Example to say how the word is used
 * in it (`* У порівн.`, `* Образно.`); they are not part of the quotation.
 */
const EXAMPLE_MARKERS = /^(?:\*\s*(?:У порівн\.|Образно\.)\s*)+/u;

/** A sense's number, letter or `//` (a shade) in front of its Definition. */
const SENSE_MARKERS = /^(?:\s*(?:\d+\.|[а-яії]\)|\/\/))+\s*/u;

interface ArticleDraft {
  headword: string;
  homonymNumber: number | undefined;
  labels: string[];
  definitions: ArticleDefinition[];
  examples: ArticleExample[];
}

/**
 * Reads the articles of the dump's html whose headword is the Lemma (ґ read
 * as г), in order: stressed headword, labels by their full names, Definitions
 * with their own labels, Examples with their citations. Set phrases and terms
 * are skipped with their Examples.
 */
export function parseSumDumpArticles(html: string, lemma: string): DictionaryArticle[] {
  const paragraphs = parse(html.replaceAll('\\n', '')).childNodes.filter(
    (node): node is HTMLElement => node instanceof HTMLElement && node.tagName === 'DIV',
  );
  const articles: ArticleDraft[] = [];
  let current: ArticleDraft | undefined;
  let inPhrase = false;
  for (const paragraph of paragraphs) {
    const isExample = (paragraph.getAttribute('style') ?? '').includes('3em');
    if (isExample) {
      if (current !== undefined && !inPhrase) {
        const example = exampleOf(paragraph);
        if (example !== undefined) current.examples.push(example);
      }
      continue;
    }
    const head = headOf(paragraph);
    if (head !== undefined) {
      current = articleOf(head, lemma);
      if (current !== undefined) articles.push(current);
      inPhrase = false;
      continue;
    }
    if (current === undefined) continue;
    inPhrase = isPhrase(paragraph);
    if (inPhrase) continue;
    const definition = senseOf(paragraph.childNodes);
    if (definition !== undefined) current.definitions.push(definition);
  }
  return articles.map(({ homonymNumber, ...article }) => ({
    ...article,
    ...(homonymNumber === undefined ? {} : { homonymNumber }),
    unmarkedExamples: false,
    source: { ...SUM_11_SOURCE },
  }));
}

/** A headword paragraph: its headword element (a maroon font, or bold around one) and what follows it. */
function headOf(paragraph: HTMLElement): { headwords: string; rest: Node[] } | undefined {
  const index = paragraph.childNodes.findIndex(
    (node) =>
      node instanceof HTMLElement &&
      (isMaroon(node) || node.querySelector('font[color="maroon"]') !== null),
  );
  const element = paragraph.childNodes[index];
  if (element === undefined) return undefined;
  return { headwords: element.text, rest: paragraph.childNodes.slice(index + 1) };
}

function isMaroon(node: HTMLElement): boolean {
  return node.tagName === 'FONT' && node.getAttribute('color') === 'maroon';
}

/** The article a headword paragraph opens, when one of its headwords is the Lemma. */
function articleOf(
  { headwords, rest }: { headwords: string; rest: Node[] },
  lemma: string,
): ArticleDraft | undefined {
  const matching = headwords
    .split(',')
    .map((headword) => squeeze(headword))
    .find((headword) => sumKey(withoutSuperscript(headword)) === sumKey(lemma));
  if (matching === undefined) return undefined;
  const superscript = Array.from(matching)
    .filter((character) => SUPERSCRIPT_DIGITS.includes(character))
    .map((character) => String(SUPERSCRIPT_DIGITS.indexOf(character)))
    .join('');
  const labels: string[] = [];
  const definitions: ArticleDefinition[] = [];
  // The grammar zone (endings, gender, labels) runs until the first capital
  // letter or an italic `див.`, which opens the Definition.
  for (const [index, node] of rest.entries()) {
    if (node instanceof HTMLElement) {
      if (node.tagName !== 'I') continue;
      if (SEE.test(squeeze(node.text))) {
        const definition = senseOf(rest.slice(index));
        if (definition !== undefined) definitions.push({ ...definition, labels: [] });
        break;
      }
      labels.push(...labelsOf(node.text));
      continue;
    }
    if (node.nodeType !== NodeType.TEXT_NODE) continue;
    const capital = node.text.search(/\p{Lu}/u);
    const grammar = capital >= 0 ? node.text.slice(0, capital) : node.text;
    // Labels printed upright, as `и, ж.` after ГАРБА́.
    for (const word of grammar.split(/[\s,;]+/)) {
      const name = word.endsWith('.') ? labelName(word) : undefined;
      if (name !== undefined) labels.push(name);
    }
    if (capital >= 0) {
      const definition = senseOf(rest.slice(index + 1), node.text.slice(capital));
      if (definition !== undefined) definitions.push({ ...definition, labels: [] });
      break;
    }
  }
  return {
    headword: withoutSuperscript(matching).toLocaleLowerCase('uk'),
    homonymNumber: superscript === '' ? undefined : Number(superscript),
    labels,
    definitions,
    examples: [],
  };
}

function withoutSuperscript(headword: string): string {
  return Array.from(headword)
    .filter((character) => !SUPERSCRIPT_DIGITS.includes(character))
    .join('');
}

/** A set phrase or a term: its paragraph opens with bold text or a phrase mark. */
function isPhrase(paragraph: HTMLElement): boolean {
  if (PHRASE_MARKS.test(squeeze(paragraph.text))) return true;
  const first = paragraph.childNodes.find((node) => squeeze(node.text) !== '');
  return first instanceof HTMLElement && first.tagName === 'B';
}

/**
 * One meaning or shade: its italic labels in front, then its text, `див.`
 * and bold cross-referenced words included. `undefined` when it holds no text.
 */
function senseOf(nodes: readonly Node[], leadingText = ''): ArticleDefinition | undefined {
  let text = leadingText;
  const labels: string[] = [];
  for (const node of nodes) {
    const opening = text.replace(SENSE_MARKERS, '').trim() === '';
    if (
      node instanceof HTMLElement &&
      node.tagName === 'I' &&
      opening &&
      !SEE.test(squeeze(node.text))
    ) {
      labels.push(...labelsOf(node.text));
      continue;
    }
    text += node.text;
  }
  const definition = squeeze(text.replace(SENSE_MARKERS, ''));
  if (definition.replace(/[\s.,;:]/g, '') === '') return undefined;
  return { text: definition, labels };
}

/** An Example paragraph: the quotation before its citation, the citation without brackets. */
function exampleOf(paragraph: HTMLElement): ArticleExample | undefined {
  const citationElement = paragraph.querySelector('font[color="dodgerblue"]');
  const whole = paragraph.text;
  const citationText = citationElement === null ? '' : citationElement.text;
  const at = citationText === '' ? -1 : whole.lastIndexOf(citationText);
  const quotation = squeeze(at < 0 ? whole : whole.slice(0, at))
    .replace(EXAMPLE_MARKERS, '')
    .replace(at < 0 ? /[;.]$/ : /$/, '')
    .trim();
  if (quotation === '') return undefined;
  const citation = squeeze(citationText).replace(/^\(/, '').replace(/\)$/, '');
  return citation === '' ? { text: quotation } : { text: quotation, citation };
}
