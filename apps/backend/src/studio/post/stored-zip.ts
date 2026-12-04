import { crc32 } from 'node:zlib';

/** 1 January 1980, DOS time's first day: the files carry no date of their own. */
const DOS_DATE = (1 << 5) | 1;

/**
 * A ZIP of the files as they are, stored without compression: PNGs are
 * compressed already, and a stored ZIP needs no library. The names are ASCII.
 */
export function storedZip(files: readonly { readonly name: string; readonly bytes: Uint8Array }[]) {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const { name, bytes } of files) {
    const fileName = new TextEncoder().encode(name);
    const crc = crc32(bytes);
    const local = new Uint8Array(30 + fileName.length);
    const head = new DataView(local.buffer);
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(12, DOS_DATE, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, bytes.length, true);
    head.setUint32(22, bytes.length, true);
    head.setUint16(26, fileName.length, true);
    local.set(fileName, 30);

    const central = new Uint8Array(46 + fileName.length);
    const entry = new DataView(central.buffer);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(14, DOS_DATE, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, bytes.length, true);
    entry.setUint32(24, bytes.length, true);
    entry.setUint16(28, fileName.length, true);
    entry.setUint32(42, offset, true);
    central.set(fileName, 46);

    locals.push(local, bytes);
    centrals.push(central);
    offset += local.length + bytes.length;
  }
  const directory = centrals.reduce((size, central) => size + central.length, 0);
  const end = new Uint8Array(22);
  const tail = new DataView(end.buffer);
  tail.setUint32(0, 0x06054b50, true);
  tail.setUint16(8, files.length, true);
  tail.setUint16(10, files.length, true);
  tail.setUint32(12, directory, true);
  tail.setUint32(16, offset, true);
  return Buffer.concat([...locals, ...centrals, end]);
}
