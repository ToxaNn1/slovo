import { describe, expect, it } from 'vitest';

import { depthOf, fitsSyncRecord, SYNC_RECORD_LIMITS, utf8Bytes } from './sync';

/** A value nested `depth` objects deep. */
function nested(depth: number): unknown {
  let value: unknown = 'дно';
  for (let i = 0; i < depth; i += 1) value = { inner: value };
  return value;
}

describe('the bytes of a text in UTF-8', () => {
  it('counts one to four bytes a character, as UTF-8 writes it', () => {
    for (const text of [
      '',
      'a',
      '\u007f',
      '\u0080',
      'ґ',
      '\u07ff',
      '\u0800',
      '\uffff',
      '😀',
      'Ґречність 😀!',
    ])
      expect(utf8Bytes(text), JSON.stringify(text)).toBe(Buffer.byteLength(text, 'utf8'));
  });
});

describe('the depth of a value', () => {
  it('counts the objects and arrays it is nested in, none for a plain value', () => {
    expect(depthOf('слово')).toBe(0);
    expect(depthOf(null)).toBe(0);
    expect(depthOf({})).toBe(1);
    expect(depthOf([[1], { a: { b: [] } }, 2])).toBe(4);
    expect(depthOf({ shallow: 1, deep: nested(3) })).toBe(4);
  });
});

describe('a record that fits Sync', () => {
  const { keyLength, valueBytes, valueDepth } = SYNC_RECORD_LIMITS;

  it('takes a key up to its limit of characters', () => {
    expect(fitsSyncRecord({ key: '😀'.repeat(keyLength), value: 1 })).toBe(true);
    expect(fitsSyncRecord({ key: 'k'.repeat(keyLength + 1), value: 1 })).toBe(false);
  });

  it('takes a value up to its limit of depth', () => {
    expect(fitsSyncRecord({ key: 'k', value: nested(valueDepth) })).toBe(true);
    expect(fitsSyncRecord({ key: 'k', value: nested(valueDepth + 1) })).toBe(false);
  });

  it('takes a value up to its limit of bytes as JSON', () => {
    // Two bytes go to the quotes and two to each «ґ».
    expect(fitsSyncRecord({ key: 'k', value: 'ґ'.repeat((valueBytes - 2) / 2) })).toBe(true);
    expect(fitsSyncRecord({ key: 'k', value: `${'ґ'.repeat((valueBytes - 2) / 2)}a` })).toBe(false);
  });

  it('takes no key or string of the value that Postgres cannot keep as text', () => {
    expect(fitsSyncRecord({ key: 'k', value: { name: 'Мої 😀', list: ['ґ'] } })).toBe(true);
    expect(fitsSyncRecord({ key: 'k', value: { name: 'Мої \ud83d' } })).toBe(false);
    expect(fitsSyncRecord({ key: 'k', value: ['\udc00'] })).toBe(false);
    expect(fitsSyncRecord({ key: 'k', value: 'a\u0000b' })).toBe(false);
    expect(fitsSyncRecord({ key: 'k', value: { 'a\u0000': 1 } })).toBe(false);
    expect(fitsSyncRecord({ key: 'a\u0000', value: 1 })).toBe(false);
    expect(fitsSyncRecord({ key: '\ud83d', value: 1 })).toBe(false);
  });
});
