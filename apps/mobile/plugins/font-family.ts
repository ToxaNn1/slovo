/** The `name` table ids of a font's typographic family and, when it has none, its family. */
const TYPOGRAPHIC_FAMILY = 16;
const FAMILY = 1;
/** The Windows language id of English (United States), the name every font has and iOS lists it by. */
const ENGLISH_US = 0x409;

/**
 * The family a TrueType or OpenType font belongs to, read from the Windows
 * Unicode records of its `name` table: the name iOS knows the embedded font
 * by, in English (US) when the font gives one, else in another language.
 * Undefined when the bytes hold no such name.
 */
export function readFontFamily(font: Buffer): string | undefined {
  return readTable(font, 'name', (table) => {
    const strings = table + font.readUInt16BE(table + 4);
    const names = new Map<number, string>();
    const englishNames = new Map<number, string>();
    for (let index = 0; index < font.readUInt16BE(table + 2); index++) {
      const record = table + 6 + 12 * index;
      const isWindowsUnicode =
        font.readUInt16BE(record) === 3 && font.readUInt16BE(record + 2) === 1;
      if (!isWindowsUnicode) continue;
      const start = strings + font.readUInt16BE(record + 10);
      const utf16 = Buffer.from(font.subarray(start, start + font.readUInt16BE(record + 8)));
      const nameId = font.readUInt16BE(record + 6);
      const name = utf16.swap16().toString('utf16le');
      names.set(nameId, name);
      if (font.readUInt16BE(record + 4) === ENGLISH_US) englishNames.set(nameId, name);
    }
    const named = (nameId: number) => englishNames.get(nameId) ?? names.get(nameId);
    return named(TYPOGRAPHIC_FAMILY) ?? named(FAMILY);
  });
}

/**
 * The weight a TrueType or OpenType font is drawn at, 1 to 1000, read from
 * the `usWeightClass` of its `OS/2` table: the weight Android matches a
 * text's `fontWeight` against within its family. Undefined when the bytes
 * hold no such table or the weight is out of range.
 */
export function readFontWeight(font: Buffer): number | undefined {
  return readTable(font, 'OS/2', (table) => {
    const weight = font.readUInt16BE(table + 4);
    return weight >= 1 && weight <= 1000 ? weight : undefined;
  });
}

/** What `read` finds in the font's table `tag`; undefined when the bytes hold no such table. */
function readTable<T>(
  font: Buffer,
  tag: string,
  read: (offset: number) => T | undefined,
): T | undefined {
  try {
    let table: number | undefined;
    for (let index = 0; index < font.readUInt16BE(4); index++) {
      const record = 12 + 16 * index;
      if (font.toString('latin1', record, record + 4) === tag)
        table = font.readUInt32BE(record + 8);
    }
    return table === undefined ? undefined : read(table);
  } catch (error) {
    // A file too short for the tables it names is not a font.
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}
