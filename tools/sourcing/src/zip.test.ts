import { deflateRawSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { readZipEntry, zipEntries } from './zip';

/** A zip archive of the given files: the first stored, the rest deflated. */
function zipOf(files: readonly (readonly [string, string])[]): Uint8Array {
  const locals: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  files.forEach(([name, text], index) => {
    const raw = Buffer.from(text, 'utf8');
    const method = index === 0 ? 0 : 8;
    const body = method === 0 ? raw : deflateRawSync(raw);
    const nameBytes = Buffer.from(name, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(method, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body);
    directory.push(entry, nameBytes);
    offset += local.length + nameBytes.length + body.length;
  });
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}

const ARCHIVE = zipOf([
  ['texts/a.txt', 'Перший текст.'],
  ['texts/b.txt', 'Другий текст, стиснутий.'],
]);

describe('zipEntries', () => {
  it('lists every entry in order and reads its bytes on demand', () => {
    const entries = [...zipEntries(ARCHIVE)].map((entry) => [
      entry.name,
      Buffer.from(entry.bytes()).toString('utf8'),
    ]);

    expect(entries).toEqual([
      ['texts/a.txt', 'Перший текст.'],
      ['texts/b.txt', 'Другий текст, стиснутий.'],
    ]);
  });

  it('refuses bytes that are no zip archive', () => {
    expect(() => [...zipEntries(Buffer.from('not a zip at all, just some text'))]).toThrow(
      /Not a zip archive/,
    );
  });
});

describe('readZipEntry', () => {
  it('reads one entry by its name', () => {
    expect(Buffer.from(readZipEntry(ARCHIVE, 'texts/b.txt')).toString('utf8')).toBe(
      'Другий текст, стиснутий.',
    );
  });

  it('throws when the archive has no such entry', () => {
    expect(() => readZipEntry(ARCHIVE, 'texts/c.txt')).toThrow(/no entry texts\/c\.txt/);
  });
});
