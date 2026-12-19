/**
 * Checks the sayings `readNomis` gives against a word-form dictionary and
 * turns them into Idiom candidates (ADR 0196).
 *
 * Every word is looked up as a lowercase form. Before the lookup the text
 * is put right where nothing can be lost: Latin look-alikes become the
 * Cyrillic letters they stand for, and the old spelling is modernised where
 * the meaning stays («-цця», «-цьця» → «-ться», the conjunction «и» → «і»). A word
 * the dictionary does not know is tried with the OCR's usual confusions
 * (п/и/н, і/ї/и, е/є, ш/щ, «іі» for «п»); a word of one or two letters
 * counts only from the common short words, at most two at a time, and
 * fixed only when exactly one known form comes out. A saying that still has
 * an unknown word is flagged for the editor, who repairs it against the
 * scan in a review file or drops it; nothing is ever guessed.
 */
import type { NomisSaying } from './nomis';

/** Lowercase word forms, the apostrophe written `'`. */
export type Lexicon = ReadonlySet<string>;

/** What the editor decided for one saying, read from the review file. */
export type ReviewDecision =
  | {
      readonly kind: 'fix';
      /** The saying as the scan has it, its OCR noise repaired. */
      readonly text: string;
      /** Words the dictionary lacks that the editor read on the scan and keeps. */
      readonly kept: readonly string[];
    }
  | { readonly kind: 'drop'; readonly reason: string };

export interface NomisCandidate {
  readonly id: string;
  readonly section: string;
  readonly text: string;
  /** The saying as the OCR has it. */
  readonly ocr: string;
  /** Each OCR fix as `[read, written]`. */
  readonly fixed: readonly (readonly [string, string])[];
}

export interface FlaggedSaying {
  readonly id: string;
  readonly section: string;
  readonly text: string;
  readonly unknown: readonly string[];
}

export interface DroppedSaying {
  readonly id: string;
  readonly text: string;
  readonly reason: string;
}

export interface NomisCheck {
  readonly candidates: readonly NomisCandidate[];
  readonly flagged: readonly FlaggedSaying[];
  readonly dropped: readonly DroppedSaying[];
}

export interface NomisCheckInput {
  readonly sayings: readonly NomisSaying[];
  readonly lexicon: Lexicon;
  /** The texts of the Idioms the collection has. */
  readonly existing: readonly string[];
  readonly review: ReadonlyMap<string, ReviewDecision>;
}

export function nomisCandidates(input: NomisCheckInput): NomisCheck {
  const { lexicon, review } = input;
  const candidates: NomisCandidate[] = [];
  const flagged: FlaggedSaying[] = [];
  const dropped: DroppedSaying[] = [];
  const existing = new Set(input.existing.map(dedupKey));
  const seen = new Map<string, string>();

  for (const saying of input.sayings) {
    const decision = review.get(saying.id);
    let candidate: NomisCandidate;
    if (decision?.kind === 'drop') {
      dropped.push({ id: saying.id, text: saying.text, reason: decision.reason });
      continue;
    } else if (decision?.kind === 'fix') {
      const refusal = refuseFix(saying.text, decision, lexicon);
      if (refusal !== undefined) {
        dropped.push({ id: saying.id, text: decision.text, reason: refusal });
        continue;
      }
      candidate = {
        id: saying.id,
        section: saying.section,
        text: decision.text,
        ocr: saying.text,
        fixed: decision.text === saying.text ? [] : [[saying.text, decision.text]],
      };
    } else {
      const checked = checkText(saying.text, lexicon);
      if (checked.unknown.length > 0) {
        flagged.push({
          id: saying.id,
          section: saying.section,
          text: checked.text,
          unknown: checked.unknown,
        });
        continue;
      }
      candidate = {
        id: saying.id,
        section: saying.section,
        text: checked.text,
        ocr: saying.text,
        fixed: checked.fixed,
      };
    }

    const key = dedupKey(candidate.text);
    const earlier = seen.get(key);
    if (existing.has(key)) {
      dropped.push({ id: saying.id, text: candidate.text, reason: 'the collection has it' });
    } else if (earlier !== undefined) {
      dropped.push({ id: saying.id, text: candidate.text, reason: `a repeat of ${earlier}` });
    } else {
      seen.set(key, saying.id);
      candidates.push(candidate);
    }
  }
  return { candidates, flagged, dropped };
}

const REVIEW_LINE = 'expected "<id>\\tfix\\t<text>[\\t<kept words>]" or "<id>\\tdrop\\t<reason>"';

/**
 * Reads the review file: one saying per line, `<id>\tfix\t<text>[\t<kept
 * words>]` or `<id>\tdrop\t<reason>`; blank lines and `#` comments are skipped.
 */
export function parseReview(
  text: string,
):
  | { readonly ok: true; readonly decisions: ReadonlyMap<string, ReviewDecision> }
  | { readonly ok: false; readonly errors: readonly string[] } {
  const decisions = new Map<string, ReviewDecision>();
  const errors: string[] = [];
  text.split(/\r?\n/u).forEach((line, index) => {
    if (line.trim() === '' || line.trimStart().startsWith('#')) return;
    const [id = '', kind, value = '', kept = '', ...rest] = line
      .split('\t')
      .map((cell) => cell.trim());
    if (id === '' || value === '' || rest.length > 0 || (kind === 'drop' && kept !== '')) {
      errors.push(`Line ${String(index + 1)}: ${REVIEW_LINE}`);
    } else if (kind === 'fix') {
      decisions.set(id, { kind, text: value.normalize('NFC'), kept: words(kept) });
    } else if (kind === 'drop') {
      decisions.set(id, { kind, reason: value });
    } else {
      errors.push(`Line ${String(index + 1)}: ${REVIEW_LINE}`);
    }
  });
  return errors.length > 0 ? { ok: false, errors } : { ok: true, decisions };
}

/** Why an editor's fix is not taken, or `undefined` when it is a repair of the OCR. */
function refuseFix(
  ocr: string,
  fix: Extract<ReviewDecision, { kind: 'fix' }>,
  lexicon: Lexicon,
): string | undefined {
  const limit = Math.max(3, Math.round(ocr.length * 0.2));
  if (distance(ocr, fix.text) > limit) return 'not an OCR repair: the fix rewrites the saying';
  const ocrWords = new Set(words(normalise(ocr)));
  const invented = fix.kept.filter((word) => !ocrWords.has(lower(word)));
  if (invented.length > 0) {
    return `kept words the OCR text does not have: ${invented.join(', ')}`;
  }
  const kept = new Set(fix.kept.map(lower));
  const unknown = [
    ...words(fix.text).filter((word) => !isKnown(word, lexicon) && !kept.has(word)),
    ...strayMarks(fix.text),
  ];
  return unknown.length > 0 ? `unknown words in the fix: ${unknown.join(', ')}` : undefined;
}

interface CheckedText {
  readonly text: string;
  readonly fixed: (readonly [string, string])[];
  readonly unknown: string[];
}

function checkText(ocr: string, lexicon: Lexicon): CheckedText {
  const fixed: (readonly [string, string])[] = [];
  const unknown: string[] = [];
  const text = normalise(ocr).replace(WORD, (word) => {
    if (isKnown(lower(word), lexicon)) return word;
    const repaired = repair(lower(word), lexicon);
    if (repaired === undefined) {
      unknown.push(word);
      return word;
    }
    const written = withCaseOf(word, repaired);
    fixed.push([word, written]);
    return written;
  });
  unknown.push(...strayMarks(text));
  return { text, fixed, unknown };
}

/** What a saying's text may hold besides letters: spaces and punctuation. */
const STRAY = /[^\p{L}\p{Zs}'.,;:!?…—–\-«»„“"()]+/gu;

/** Marks no saying has, a misread source note's or a page's, as a backslash or a digit. */
function strayMarks(text: string): string[] {
  return [...text.matchAll(STRAY)].map((match) => match[0]);
}

/** A word: letters with apostrophes inside; a hyphen splits words. */
const WORD = /\p{L}+(?:'\p{L}+)*/gu;

function words(text: string): string[] {
  return [...normalise(text).matchAll(WORD)].map((match) => lower(match[0]));
}

function lower(word: string): string {
  return word.toLocaleLowerCase('uk');
}

const LATIN_LOOK_ALIKES: Readonly<Record<string, string>> = {
  a: 'а',
  c: 'с',
  e: 'е',
  i: 'і',
  ï: 'ї',
  o: 'о',
  p: 'р',
  x: 'х',
  y: 'у',
  A: 'А',
  B: 'В',
  C: 'С',
  E: 'Е',
  H: 'Н',
  I: 'І',
  K: 'К',
  M: 'М',
  O: 'О',
  P: 'Р',
  T: 'Т',
  X: 'Х',
  Y: 'У',
};

/** What changes no reading: Latin look-alikes, the apostrophe, the old spelling. */
function normalise(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[’ʼ`]/gu, "'")
    .replace(/[aceiïopxyABCEHIKMOPTXY]/gu, (letter) => LATIN_LOOK_ALIKES[letter] ?? letter)
    .replace(/ць?ця(?!\p{L})/gu, 'ться')
    .replace(/ЦЬ?ЦЯ(?!\p{L})/gu, 'ТЬСЯ')
    .replace(/(?<!\p{L})([иИ])(?![\p{L}'])/gu, (letter) => (letter === 'и' ? 'і' : 'І'));
}

/** Letters the OCR reads one for another; `іі` is a misread `п`. */
const CONFUSIONS: readonly (readonly [string, string])[] = [
  ['п', 'и'],
  ['п', 'н'],
  ['и', 'н'],
  ['і', 'ї'],
  ['і', 'и'],
  ['ї', 'и'],
  ['е', 'є'],
  ['ш', 'щ'],
];

const MAX_CONFUSIONS = 2;

/** The one known form the fewest confusions (at most two) away from `word`, if there is exactly one. */
function repair(word: string, lexicon: Lexicon): string | undefined {
  const known = new Set<string>();
  let frontier = new Set([word]);
  const visited = new Set([word]);
  // A short word becomes another short word too easily: one confusion at most.
  const steps = Array.from(word).length <= 2 ? 1 : MAX_CONFUSIONS;
  for (let step = 0; step < steps; step += 1) {
    const next = new Set<string>();
    for (const form of frontier) {
      for (const variant of variants(form)) {
        if (visited.has(variant)) continue;
        visited.add(variant);
        if (isKnown(variant, lexicon)) known.add(variant);
        next.add(variant);
      }
    }
    if (known.size > 0) break;
    frontier = next;
  }
  return known.size === 1 ? [...known][0] : undefined;
}

/**
 * The words of one or two letters a saying has. The dictionary lists many
 * more (abbreviations, Roman numerals, interjections), and the OCR makes
 * them out of common ones: «па» for «на», «пе» for «не».
 */
const SHORT_WORDS: ReadonlySet<string> = new Set(
  (
    'а б в ж з і й о у я аж ах би ви во де до ей же за зо зі із їй їм їх ну ні не на но ой от ох ' +
    'по та те ти то ту ті ще що як це ці чи ми мо мі ся ся тю уж ге го ко'
  ).split(' '),
);

function isKnown(word: string, lexicon: Lexicon): boolean {
  return Array.from(word).length <= 2 ? SHORT_WORDS.has(word) : lexicon.has(word);
}

function* variants(form: string): Generator<string> {
  // A misread «п» comes out as «іі»; nothing is ever read the other way.
  let split = form.indexOf('іі');
  while (split !== -1) {
    yield form.slice(0, split) + 'п' + form.slice(split + 2);
    split = form.indexOf('іі', split + 1);
  }
  for (const [a, b] of CONFUSIONS) {
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      let at = form.indexOf(from);
      while (at !== -1) {
        yield form.slice(0, at) + to + form.slice(at + from.length);
        at = form.indexOf(from, at + 1);
      }
    }
  }
}

function withCaseOf(original: string, form: string): string {
  if (original === original.toLocaleUpperCase('uk') && original.length > 1) {
    return form.toLocaleUpperCase('uk');
  }
  const first = original.charAt(0);
  return first === first.toLocaleUpperCase('uk') && first !== first.toLocaleLowerCase('uk')
    ? form.charAt(0).toLocaleUpperCase('uk') + form.slice(1)
    : form;
}

/** Two texts are one saying when their words are the same. */
function dedupKey(text: string): string {
  return words(text).join(' ');
}

/** Levenshtein distance, by code point. */
function distance(a: string, b: string): number {
  const left = Array.from(a);
  const right = Array.from(b);
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (const [i, char] of left.entries()) {
    const current = [i + 1];
    for (const [j, other] of right.entries()) {
      current.push(
        Math.min(
          (previous[j + 1] ?? 0) + 1,
          (current[j] ?? 0) + 1,
          (previous[j] ?? 0) + (char === other ? 0 : 1),
        ),
      );
    }
    previous = current;
  }
  return previous[right.length] ?? 0;
}

/** The check as three tab-separated tables for the editor, each line one saying. */
export function nomisTables(check: NomisCheck): {
  readonly candidates: string;
  readonly flagged: string;
  readonly dropped: string;
} {
  const table = (header: string, rows: readonly (readonly string[])[]) =>
    [`# ${header}`, ...rows.map((row) => row.join('\t'))].join('\n') + '\n';
  return {
    candidates: table(
      'id\tsection\ttext\tOCR fixes',
      check.candidates.map((candidate) => [
        candidate.id,
        candidate.section,
        candidate.text,
        candidate.fixed.map(([read, written]) => `${read} → ${written}`).join('; '),
      ]),
    ),
    flagged: table(
      'id\tsection\tunknown words\ttext',
      check.flagged.map((saying) => [
        saying.id,
        saying.section,
        saying.unknown.join(', '),
        saying.text,
      ]),
    ),
    dropped: table(
      'id\treason\ttext',
      check.dropped.map((saying) => [saying.id, saying.reason, saying.text]),
    ),
  };
}
