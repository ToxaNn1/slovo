/** What the Edition check asks of a font file. */
export interface FontFile {
  hasGlyph: (character: string) => boolean;
  /**
   * Whether a combining mark after a letter is drawn over it: the font has an
   * anchor for the pair, and the mark's middle falls between the letter's own
   * left and right edges. Without an anchor the mark lands beside the letter.
   */
  setsMarkOver: (letter: string, mark: string) => boolean;
}

/**
 * Reads a TrueType or OpenType font. Undefined when the bytes hold no
 * Unicode character map. The place of a mark is read as a shaper finds it,
 * for the plain cases an Edition's fonts use: the `ccmp` feature may swap a
 * letter before a mark (the dotless «і» of Literata), then the `mark` feature
 * attaches the mark to the letter. The edges come from TrueType outlines, so
 * a font with others (CFF) sets no mark over a letter here.
 */
export function readFont(font: Buffer): FontFile | undefined {
  const tables = orTooShort(() => tablesOf(font));
  const cmap = tables?.get('cmap');
  if (tables === undefined || cmap === undefined) return undefined;
  const glyphOf = orTooShort(() => characterMap(font, cmap));
  if (glyphOf === undefined) return undefined;
  const swaps = orTooShort(() => featureLookups(font, tables.get('GSUB'), 'ccmp', 7)) ?? [];
  const attachments = orTooShort(() => featureLookups(font, tables.get('GPOS'), 'mark', 9)) ?? [];

  return {
    hasGlyph: (character) => glyphOf(character) !== 0,
    setsMarkOver(letter, mark) {
      const markGlyph = glyphOf(mark);
      const letterGlyph = swappedBefore(font, swaps, glyphOf(letter), markGlyph);
      const shift = markShift(font, attachments, letterGlyph, markGlyph);
      const letterEdges = glyphEdges(font, tables, letterGlyph);
      const markEdges = glyphEdges(font, tables, markGlyph);
      if (shift === undefined || letterEdges === undefined || markEdges === undefined) return false;
      const middle = (markEdges.left + markEdges.right) / 2 + shift;
      return middle >= letterEdges.left && middle <= letterEdges.right;
    },
  };
}

/** What `read` finds, or undefined when the file is too short for the tables it names. */
function orTooShort<Read>(read: () => Read): Read | undefined {
  try {
    return read();
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}

/** Where each table of the font starts, by its tag. */
function tablesOf(font: Buffer): Map<string, number> {
  const tables = new Map<string, number>();
  for (let table = 0; table < font.readUInt16BE(4); table++) {
    const record = 12 + 16 * table;
    tables.set(font.toString('latin1', record, record + 4), font.readUInt32BE(record + 8));
  }
  return tables;
}

/**
 * The glyph of a character, 0 for none, read from the Unicode subtables of
 * the character map (`cmap`, formats 4 and 12). Undefined without one.
 */
function characterMap(font: Buffer, cmap: number): ((character: string) => number) | undefined {
  const lookups: ((code: number) => number)[] = [];
  for (let index = 0; index < font.readUInt16BE(cmap + 2); index++) {
    const record = cmap + 4 + 8 * index;
    const platform = font.readUInt16BE(record);
    const encoding = font.readUInt16BE(record + 2);
    const isUnicode = platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10));
    const subtable = cmap + font.readUInt32BE(record + 4);
    const format = font.readUInt16BE(subtable);
    if (isUnicode && format === 4) lookups.push(format4(font, subtable));
    if (isUnicode && format === 12) lookups.push(format12(font, subtable));
  }
  if (lookups.length === 0) return undefined;
  return (character) => {
    const code = character.codePointAt(0) ?? 0;
    for (const lookup of lookups) {
      const glyph = lookup(code);
      if (glyph !== 0) return glyph;
    }
    return 0;
  };
}

/** The glyph of a character in a format 4 subtable: segments of the Basic Multilingual Plane. */
function format4(font: Buffer, subtable: number): (code: number) => number {
  const segments = font.readUInt16BE(subtable + 6) / 2;
  const ends = subtable + 14;
  const starts = ends + 2 * segments + 2;
  const deltas = starts + 2 * segments;
  const rangeOffsets = deltas + 2 * segments;
  return (code) => {
    for (let segment = 0; segment < segments; segment++) {
      if (code > font.readUInt16BE(ends + 2 * segment)) continue;
      const start = font.readUInt16BE(starts + 2 * segment);
      if (code < start) return 0;
      const delta = font.readUInt16BE(deltas + 2 * segment);
      const rangeOffset = rangeOffsets + 2 * segment;
      const offset = font.readUInt16BE(rangeOffset);
      if (offset === 0) return (code + delta) & 0xffff;
      const glyph = font.readUInt16BE(rangeOffset + offset + 2 * (code - start));
      return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
    }
    return 0;
  };
}

/** The glyph of a character in a format 12 subtable: groups of any Unicode characters. */
function format12(font: Buffer, subtable: number): (code: number) => number {
  const groups = font.readUInt32BE(subtable + 12);
  return (code) => {
    for (let group = 0; group < groups; group++) {
      const record = subtable + 16 + 12 * group;
      const start = font.readUInt32BE(record);
      if (code >= start && code <= font.readUInt32BE(record + 4)) {
        return font.readUInt32BE(record + 8) + (code - start);
      }
    }
    return 0;
  };
}

/** One lookup of a layout table (`GSUB`, `GPOS`): its type and where its subtables start. */
interface Lookup {
  readonly type: number;
  readonly subtables: readonly number[];
}

/** The lookup at an index of a layout table's lookup list, its extension subtables followed. */
function lookupAt(font: Buffer, table: number, index: number, extensionType: number): Lookup {
  const list = table + font.readUInt16BE(table + 8);
  const lookup = list + font.readUInt16BE(list + 2 + 2 * index);
  const type = font.readUInt16BE(lookup);
  const subtables = uint16List(font, lookup + 4).map((offset) => lookup + offset);
  const [first] = subtables;
  if (type !== extensionType || first === undefined) return { type, subtables };
  return {
    type: font.readUInt16BE(first + 2),
    subtables: subtables.map((subtable) => subtable + font.readUInt32BE(subtable + 4)),
  };
}

/** A lookup of one feature, with a way to the others of its table that it may name. */
interface FeatureLookup extends Lookup {
  readonly sibling: (index: number) => Lookup;
}

/** Every lookup of a feature, whatever the script, in the order a shaper applies them. */
function featureLookups(
  font: Buffer,
  table: number | undefined,
  tag: string,
  extensionType: number,
): FeatureLookup[] {
  if (table === undefined) return [];
  const list = table + font.readUInt16BE(table + 6);
  const indices = new Set<number>();
  for (let feature = 0; feature < font.readUInt16BE(list); feature++) {
    const record = list + 2 + 6 * feature;
    if (font.toString('latin1', record, record + 4) !== tag) continue;
    uint16List(font, list + font.readUInt16BE(record + 4) + 2).forEach((index) =>
      indices.add(index),
    );
  }
  const sibling = (index: number) => lookupAt(font, table, index, extensionType);
  return [...indices].sort((a, b) => a - b).map((index) => ({ ...sibling(index), sibling }));
}

/** A count and that many 16-bit numbers. */
function uint16List(font: Buffer, offset: number): number[] {
  return Array.from({ length: font.readUInt16BE(offset) }, (_, index) =>
    font.readUInt16BE(offset + 2 + 2 * index),
  );
}

/** A glyph's place in a coverage table, undefined when the table leaves it out. */
function coverageIndex(font: Buffer, coverage: number, glyph: number): number | undefined {
  if (font.readUInt16BE(coverage) === 1) {
    const index = uint16List(font, coverage + 2).indexOf(glyph);
    return index === -1 ? undefined : index;
  }
  for (let range = 0; range < font.readUInt16BE(coverage + 2); range++) {
    const record = coverage + 4 + 6 * range;
    const start = font.readUInt16BE(record);
    if (glyph >= start && glyph <= font.readUInt16BE(record + 2)) {
      return font.readUInt16BE(record + 4) + (glyph - start);
    }
  }
  return undefined;
}

/**
 * The glyph a letter turns into before a mark: chained contexts (type 6,
 * format 3) of the letter alone with the mark after it, each making a single
 * substitution.
 */
function swappedBefore(
  font: Buffer,
  lookups: readonly FeatureLookup[],
  letter: number,
  mark: number,
): number {
  let glyph = letter;
  for (const { type, subtables, sibling } of lookups) {
    if (type !== 6) continue;
    for (const subtable of subtables) {
      if (font.readUInt16BE(subtable) !== 3) continue;
      const before = uint16List(font, subtable + 2);
      const inputsAt = subtable + 4 + 2 * before.length;
      const inputs = uint16List(font, inputsAt);
      const afterAt = inputsAt + 2 + 2 * inputs.length;
      const after = uint16List(font, afterAt);
      const [input] = inputs;
      const [next] = after;
      if (before.length > 0 || inputs.length !== 1 || after.length !== 1) continue;
      if (input === undefined || coverageIndex(font, subtable + input, glyph) === undefined)
        continue;
      if (next === undefined || coverageIndex(font, subtable + next, mark) === undefined) continue;
      const actionsAt = afterAt + 2 + 2 * after.length;
      for (let action = 0; action < font.readUInt16BE(actionsAt); action++) {
        const swap = sibling(font.readUInt16BE(actionsAt + 4 + 4 * action));
        if (swap.type === 1) glyph = substituted(font, swap, glyph);
      }
      break;
    }
  }
  return glyph;
}

/** The glyph a single substitution (type 1) gives, or the same one. */
function substituted(font: Buffer, { subtables }: Lookup, glyph: number): number {
  for (const subtable of subtables) {
    const index = coverageIndex(font, subtable + font.readUInt16BE(subtable + 2), glyph);
    if (index === undefined) continue;
    return font.readUInt16BE(subtable) === 1
      ? (glyph + font.readUInt16BE(subtable + 4)) & 0xffff
      : font.readUInt16BE(subtable + 6 + 2 * index);
  }
  return glyph;
}

/**
 * How far right of the letter's origin the mark's own origin is set by the
 * mark-to-base lookups (type 4), undefined without an anchor for the pair.
 * The last lookup that has one wins, and in a lookup its first subtable.
 */
function markShift(
  font: Buffer,
  lookups: readonly Lookup[],
  letter: number,
  mark: number,
): number | undefined {
  let shift: number | undefined;
  for (const { type, subtables } of lookups) {
    if (type !== 4) continue;
    for (const subtable of subtables) {
      const markIndex = coverageIndex(font, subtable + font.readUInt16BE(subtable + 2), mark);
      const letterIndex = coverageIndex(font, subtable + font.readUInt16BE(subtable + 4), letter);
      if (markIndex === undefined || letterIndex === undefined) continue;
      const classes = font.readUInt16BE(subtable + 6);
      const marks = subtable + font.readUInt16BE(subtable + 8);
      const letters = subtable + font.readUInt16BE(subtable + 10);
      const markRecord = marks + 2 + 4 * markIndex;
      const markClass = font.readUInt16BE(markRecord);
      const anchor = font.readUInt16BE(letters + 2 + 2 * (classes * letterIndex + markClass));
      if (anchor === 0) continue;
      const markAnchor = marks + font.readUInt16BE(markRecord + 2);
      shift = font.readInt16BE(letters + anchor + 2) - font.readInt16BE(markAnchor + 2);
      break;
    }
  }
  return shift;
}

/** The left and right edges of a glyph's TrueType outline, undefined when it draws nothing. */
function glyphEdges(font: Buffer, tables: ReadonlyMap<string, number>, glyph: number) {
  const head = tables.get('head');
  const loca = tables.get('loca');
  const glyf = tables.get('glyf');
  if (head === undefined || loca === undefined || glyf === undefined) return undefined;
  const isLong = font.readInt16BE(head + 50) === 1;
  const offsetOf = (index: number) =>
    isLong ? font.readUInt32BE(loca + 4 * index) : 2 * font.readUInt16BE(loca + 2 * index);
  const start = offsetOf(glyph);
  if (start === offsetOf(glyph + 1)) return undefined;
  return { left: font.readInt16BE(glyf + start + 2), right: font.readInt16BE(glyf + start + 6) };
}
