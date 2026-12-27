/**
 * The most changes one push of Sync sends, and the most records one pull
 * answers (spec #378). The app's Core pushes its pending changes in batches
 * of this size.
 */
export const SYNC_BATCH_SIZE = 500;

/**
 * The limits of one record of Sync, in the one place the backend, the device
 * and the contract's description read them from (ADR 0208). A push with a
 * change over any of them is refused whole, so a device sends none.
 */
export const SYNC_RECORD_LIMITS = {
  /** The most characters of a record's key, each code point one. */
  keyLength: 200,
  /** The most bytes of a record's value as compact JSON in UTF-8: 8 KB. */
  valueBytes: 8 * 1024,
  /** The most levels of arrays and objects a record's value nests. */
  valueDepth: 32,
} as const;

/** How many bytes the text takes in UTF-8, a lone surrogate counted as the three of its replacement. */
export function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    bytes += codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/**
 * How many levels of arrays and objects the value nests, with a loop rather
 * than recursion, so a value of any depth is counted on a fixed stack.
 */
export function depthOf(value: unknown): number {
  let deepest = 0;
  const open: { readonly node: unknown; readonly depth: number }[] = [{ node: value, depth: 0 }];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    const { node, depth } = next;
    if (typeof node !== 'object' || node === null) continue;
    deepest = Math.max(deepest, depth + 1);
    for (const child of Object.values(node)) open.push({ node: child, depth: depth + 1 });
  }
  return deepest;
}

/** Why a value is no value of a record, whatever its key. */
export type RecordValueFault = 'not-json' | 'too-deep' | 'too-large';

/** Whether the object is one JSON writes as an object: no Date, no File, no Map. */
function isPlain(node: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(node);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Why the value, as a request brings it, can't be the value of a record; none
 * when it can. It walks the value with a loop and stops at the first fault: a
 * value nested any number of levels is read on a fixed stack, and one over
 * the size only until the size is reached. Each node takes a byte of JSON at
 * the least, so at most `valueBytes` nodes are ever read. A text counts a byte
 * for each UTF-16 unit, the least it takes; `fitsSyncRecord` counts its exact size.
 */
export function recordValueFault(value: unknown): RecordValueFault | undefined {
  const { valueBytes, valueDepth } = SYNC_RECORD_LIMITS;
  let bytes = 0;
  const open: { readonly node: unknown; readonly depth: number }[] = [{ node: value, depth: 0 }];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    const { node, depth } = next;
    if (typeof node === 'string') bytes += node.length + 2;
    else if (typeof node === 'number' && Number.isFinite(node)) bytes += 1;
    else if (typeof node === 'boolean' || node === null) bytes += 4;
    else if (typeof node !== 'object') return 'not-json';
    else {
      if (depth === valueDepth) return 'too-deep';
      const isArray = Array.isArray(node);
      if (!isArray && !isPlain(node)) return 'not-json';
      const keys = isArray ? [] : Object.keys(node);
      const children = isArray ? node.length : keys.length;
      // The brackets and the commas; an array too long is not read at all.
      bytes += 2 + Math.max(0, children - 1);
      for (const key of keys) bytes += key.length + 3;
      if (bytes > valueBytes) return 'too-large';
      for (const child of isArray ? node : Object.values(node)) {
        open.push({ node: child, depth: depth + 1 });
      }
    }
    if (bytes > valueBytes) return 'too-large';
  }
  return undefined;
}

/**
 * Whether the text can be kept by Postgres in `text` and `jsonb`: no U+0000
 * and no lone half of a UTF-16 pair, which a cut of an emoji leaves (bug hunt
 * 25.12, finding 4). Read code unit by code unit, as every engine can.
 */
export function keepsAsText(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit === 0) return false;
    if (unit >= 0xdc00 && unit <= 0xdfff) return false;
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const low = text.charCodeAt(index + 1);
      if (!(low >= 0xdc00 && low <= 0xdfff)) return false;
      index += 1;
    }
  }
  return true;
}

/** Whether every string of the value, object keys included, can be kept as text. */
function keepsAllAsText(value: unknown): boolean {
  const open: unknown[] = [value];
  for (let node = open.pop(); node !== undefined || open.length > 0; node = open.pop()) {
    if (typeof node === 'string') {
      if (!keepsAsText(node)) return false;
    } else if (typeof node === 'object' && node !== null) {
      for (const [key, child] of Object.entries(node)) {
        if (!keepsAsText(key)) return false;
        open.push(child);
      }
    }
  }
  return true;
}

/**
 * Whether a change of a record is within `SYNC_RECORD_LIMITS`: its key, and
 * its value as JSON, `null` for a tombstone; and whether both can be kept as
 * text at all.
 */
export function fitsSyncRecord({
  key,
  value,
}: {
  readonly key: string;
  readonly value: unknown;
}): boolean {
  return (
    Array.from(key).length <= SYNC_RECORD_LIMITS.keyLength &&
    depthOf(value) <= SYNC_RECORD_LIMITS.valueDepth &&
    utf8Bytes(JSON.stringify(value)) <= SYNC_RECORD_LIMITS.valueBytes &&
    keepsAsText(key) &&
    keepsAllAsText(value)
  );
}
