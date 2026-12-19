/**
 * Reads the sayings out of the OCR text of Номис, «Українські приказки,
 * прислів'я і таке інше» (1864), as archive.org's `nomis1864_djvu.txt`
 * gives it (ADR 0196).
 *
 * The book prints each chapter's index of sections as `Назва N—M. — …`,
 * then the sayings, one after another, each followed by the abbreviations
 * of who recorded it («Ст.», «[Гат.]», «Пир., Білі.»). Only some sayings
 * carry their printed number; footnotes of variants open with `(*)` or
 * `( 1 )`. The riddles («Загадки 1—505») start their numbers again and are
 * not read.
 *
 * A printed number is an anchor; an unnumbered saying is counted on from
 * the last anchor (`2580+3`), so a misread or missing number never shifts
 * the ones after the next anchor. A section comes from the index by that
 * number. The text is as the OCR has it: words split at a line end joined,
 * what stands in parentheses (Номис's notes and variant marks) and the
 * source abbreviations left out. OCR noise is for `nomis-ocr` to find.
 */
export interface NomisSaying {
  /** The printed number, or the last printed number and how many sayings on: `2580+3`. */
  readonly id: string;
  /** The printed number, or the estimate the count gives. */
  readonly number: number;
  readonly printed: boolean;
  /** The section heading of the chapter's index, as the OCR spells it. */
  readonly section: string;
  readonly text: string;
}

/** A saying has at least two words; a longer stretch is Номис's commentary. */
const MIN_WORDS = 2;
const MAX_WORDS = 24;

interface Section {
  readonly name: string;
  readonly start: number;
}

interface Token {
  readonly text: string;
  /** The token ends a line of the paragraph (or the paragraph itself). */
  readonly lineEnd: boolean;
}

type Item =
  | { readonly kind: 'index'; readonly entries: readonly IndexEntry[] }
  | { readonly kind: 'segment'; readonly number: number | undefined; readonly words: string[] };

interface IndexEntry {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

export function readNomis(ocr: string): NomisSaying[] {
  const items = readItems(ocr);
  const anchors = trustedNumbers(items);
  const sections: Section[] = [];
  let previousEnd: { start: number; end: number } | undefined;
  let anchor = 0;
  let offset = 0;
  const sayings: NomisSaying[] = [];

  items.forEach((item, at) => {
    if (item.kind === 'index') {
      if (!opensHere(item.entries, previousEnd, anchor)) return;
      for (const entry of item.entries) {
        // Trust the previous section's end over a misread start; skip an entry neither places.
        const last = sections.at(-1)?.start ?? 0;
        const derived =
          previousEnd !== undefined && previousEnd.end >= previousEnd.start
            ? previousEnd.end + 1
            : undefined;
        const start =
          derived !== undefined && derived > last ? derived : entry.start > last ? entry.start : 0;
        if (start === 0) continue;
        sections.push({ name: entry.name, start });
        previousEnd = { start, end: entry.end };
      }
      return;
    }
    const { number, words } = item;
    if (number !== undefined && anchors.has(at)) {
      anchor = number;
      offset = 0;
    } else if (words.length > 0) offset += 1;
    const text = joinWords(words);
    const wordCount = words.filter((word) => /\p{L}/u.test(word)).length;
    if (!/^\p{Lu}/u.test(text) || wordCount < MIN_WORDS || wordCount > MAX_WORDS) return;
    const estimate = anchor + offset;
    const section = sectionOf(sections, estimate);
    if (section === undefined) return;
    sayings.push({
      id: offset === 0 ? String(anchor) : `${String(anchor)}+${String(offset)}`,
      number: estimate,
      printed: offset === 0,
      section,
      text,
    });
  });
  return sayings;
}

/** The chapter indexes and the segments of sayings, up to the riddles. */
function readItems(ocr: string): Item[] {
  const items: Item[] = [];
  for (const paragraph of paragraphs(ocr)) {
    const entries = sectionIndex(paragraph);
    if (entries !== undefined) {
      if (entries.some((entry) => /^Загадки$/u.test(entry.name))) break;
      items.push({ kind: 'index', entries });
    } else if (!/^\s*\(/u.test(paragraph)) {
      // A paragraph opening with a parenthesis is a footnote of variants.
      for (const segment of segments(tokens(paragraph)))
        items.push({ kind: 'segment', ...segment });
    }
  }
  return items;
}

/**
 * The printed numbers that are anchors: the longest chain that rises, so a
 * misread number, backwards or forwards, is outvoted by its neighbours, and
 * the pages the scan lacks only leave a gap.
 */
function trustedNumbers(items: readonly Item[]): Set<number> {
  const printed: { at: number; number: number }[] = [];
  items.forEach((item, at) => {
    if (item.kind === 'segment' && item.number !== undefined)
      printed.push({ at, number: item.number });
  });
  const length: number[] = [];
  const previous: number[] = [];
  printed.forEach((current, i) => {
    length[i] = 1;
    previous[i] = -1;
    for (let j = 0; j < i; j += 1) {
      const before = printed[j];
      if (before === undefined) continue;
      if (before.number < current.number && (length[j] ?? 0) + 1 > (length[i] ?? 0)) {
        length[i] = (length[j] ?? 0) + 1;
        previous[i] = j;
      }
    }
  });
  let best = -1;
  length.forEach((value, i) => {
    if (best < 0 || value > (length[best] ?? 0)) best = i;
  });
  const trusted = new Set<number>();
  for (let i = best; i >= 0; i = previous[i] ?? -1) {
    const anchor = printed[i];
    if (anchor !== undefined) trusted.add(anchor.at);
  }
  return trusted;
}

/** How far from the current number a chapter's index may open: years in a note are no index. */
const MAX_INDEX_GAP = 300;

/** Whether an index opens its sections near where the count stands (anywhere before the first anchor). */
function opensHere(
  index: readonly { start: number }[],
  previousEnd: { start: number; end: number } | undefined,
  anchor: number,
): boolean {
  if (anchor === 0) return true;
  const derived =
    previousEnd !== undefined && previousEnd.end >= previousEnd.start
      ? previousEnd.end + 1
      : undefined;
  const first = index[0]?.start;
  if (first === undefined) return false;
  if (Math.abs(first - anchor) <= MAX_INDEX_GAP) return true;
  // A misread first number («2146» for 2446) still opens where the last index ended.
  return (
    derived !== undefined &&
    Math.abs(derived - anchor) <= MAX_INDEX_GAP &&
    oneDigitApart(first, derived)
  );
}

function oneDigitApart(a: number, b: number): boolean {
  const [x, y] = [String(a), String(b)];
  return (
    x.length === y.length &&
    Array.from(x, (digit, at) => digit !== y[at]).filter(Boolean).length <= 1
  );
}

function sectionOf(sections: readonly Section[], number: number): string | undefined {
  let found: string | undefined;
  for (const section of sections) if (section.start <= number) found = section.name;
  return found;
}

/** Blank-line separated paragraphs, words split at a line end joined, lines kept. */
function paragraphs(ocr: string): string[] {
  return ocr
    .replace(/\r/gu, '')
    .split(/\n\s*\n/u)
    .map((paragraph) =>
      paragraph
        .split('\n')
        .map((line) => line.trimEnd())
        .join('\n')
        .replace(/(\p{L})[¬-]\n\s*(\p{L})/gu, '$1$2')
        .replace(/¬\n/gu, '')
        .trim(),
    )
    .filter((paragraph) => paragraph !== '');
}

const INDEX_ENTRY = /([^\d—–]+?)\s*(\d{1,5})\s*[—–-]+\s*(\d{1,5})/gu;

/** The entries of a chapter's index of sections, when the paragraph is one. */
function sectionIndex(
  paragraph: string,
): { name: string; start: number; end: number }[] | undefined {
  const text = paragraph
    .replace(/\s+/gu, ' ')
    .replace(/(\d)\*/gu, '$1')
    // The OCR breaks a number with a hyphen («114-41» for 11441); a range keeps its four digits each side.
    .replace(/(?<!\d)(\d{1,3})-(\d{1,3})(?!\d)/gu, (whole, left: string, right: string) =>
      left.length + right.length >= 4 ? left + right : whole,
    );
  const entries: IndexEntry[] = [];
  let covered = 0;
  for (const match of text.matchAll(INDEX_ENTRY)) {
    const [whole, rawName = '', start = '', end = ''] = match;
    const name = rawName.replace(/^[\s.,:;)\]•*—–-]+|[\s.,:;(•*—–-]+$/gu, '').replace(/\s+/gu, ' ');
    if (!/\p{L}{2}/u.test(name)) continue;
    entries.push({ name, start: Number(start), end: Number(end) });
    covered += whole.replace(/\s/gu, '').length;
  }
  // An index is entries and the dashes between them; a saying may hold a range too.
  const total = text.replace(/[\s—–.,;]/gu, '').length;
  return entries.length > 0 && covered >= 0.7 * total ? entries : undefined;
}

function tokens(paragraph: string): Token[] {
  const cleaned = paragraph
    // Номис's notes and the marks of variants stand in parentheses.
    .replace(/\([^()]{0,200}\)/gu, ' ')
    .replace(/\s*[—–]+\s*|\s--\s/gu, ' — ');
  const result: Token[] = [];
  for (const line of cleaned.split('\n')) {
    const words = line.split(/\s+/u).filter((word) => word !== '');
    words.forEach((word, index) => {
      result.push({ text: word, lineEnd: index === words.length - 1 });
    });
  }
  return result;
}

/** A recorder's abbreviation, a misread of one or a stray mark: «Ст.», «[Гат.],», «Пир11р.,», «Прав», «-ТІ», «у». */
function isSourceMark(word: string): boolean {
  if (word === '—') return false;
  if (!/[\p{L}\d]/u.test(word)) return true;
  const core = word.replace(/^[[(\\/|-]+|[.,;:'’"\])]+$/gu, '');
  return (
    /^\p{Lu}[\p{L}\d'’]{0,7}$/u.test(core) ||
    /^[\d\p{Lu}*]{1,4}$/u.test(core) ||
    /^\d{1,2}\p{Ll}{1,3}$/u.test(core) ||
    /^\d{1,5}$/u.test(core) ||
    (/^[\\/|]/u.test(word) && /^\p{L}{1,3}$/u.test(core)) ||
    word === 'у'
  );
}

/** A run of marks closes a saying only when it holds an abbreviation's dot. */
function hasDot(list: readonly Token[], from: number, to: number): boolean {
  return list.slice(from, to + 1).some((token) => token.text.includes('.'));
}

/** What a leading run may drop before the first word: a dotted abbreviation, a number, a stray mark or a dash. */
function isLeadingMark(word: string): boolean {
  return (
    word === '—' ||
    !/[\p{L}\d]/u.test(word) ||
    (isSourceMark(word) && /[.,;:\]]$/u.test(word)) ||
    /^\d+$/u.test(word)
  );
}

const ENDS_SENTENCE = /[.!?»…]$/u;
const PRINTED_NUMBER = /^(\d{1,5})\.$/u;

/**
 * The sayings of a paragraph: the words before each run of source marks
 * that follows the end of a sentence and closes a line before a new saying,
 * the paragraph, or a dash that brings a variant.
 */
function* segments(
  list: readonly Token[],
): Generator<{ number: number | undefined; words: string[] }> {
  let from = 0;
  for (let end = 0; end < list.length; end += 1) {
    const token = list[end];
    if (token === undefined || !isSourceMark(token.text)) continue;
    const next = list[end + 1];
    const closes =
      next === undefined || next.text === '—' || (token.lineEnd && /^[\p{Lu}\d—]/u.test(next.text));
    if (!closes) continue;
    let runStart = end;
    while (runStart - 1 >= from && isSourceMark(list[runStart - 1]?.text ?? '')) runStart -= 1;
    let tail: number | undefined;
    for (let at = runStart; at <= end; at += 1) {
      const before = list[at - 1];
      if (at > from && before !== undefined && ENDS_SENTENCE.test(before.text)) {
        tail = at;
        break;
      }
    }
    // A misread final mark («поміг!» read «помігі»): the paragraph's last abbreviation alone.
    if (tail === undefined && next === undefined && token.text.endsWith('.') && end > from)
      tail = end;
    if (tail === undefined || !hasDot(list, tail, end)) continue;
    yield leading(list.slice(from, tail).map((item) => item.text));
    from = end + 1;
  }
}

/** The printed number and the words of a saying, the marks before its first word dropped. */
function leading(words: readonly string[]): { number: number | undefined; words: string[] } {
  let number: number | undefined;
  let at = 0;
  while (at < words.length && isLeadingMark(words[at] ?? '')) {
    const printed = PRINTED_NUMBER.exec(words[at] ?? '');
    number = printed === null ? undefined : Number(printed[1]);
    at += 1;
  }
  return { number, words: words.slice(at) };
}

function joinWords(words: readonly string[]): string {
  return words
    .map((word) => word.replace(/[[\]{}]/gu, ''))
    .filter((word) => word === '—' || /\p{L}/u.test(word) || /^[,.;:!?»]+$/u.test(word))
    .join(' ')
    .replace(/\s+([,.;:!?»)])/gu, '$1')
    .replace(/([«(])\s+/gu, '$1')
    .trim();
}
