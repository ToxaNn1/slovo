import { describe, expect, it } from 'vitest';

import { readSupportCode, SupportCodeSchema, supportCodeOf } from './support-code';

const INSTALL_ID = '3b2f6c1e-8d4a-4f0b-9e7c-5a1d2c3b4e5f';

describe('supportCodeOf', () => {
  it('gives the same code for the same Install id, two groups of four', () => {
    const code = supportCodeOf(INSTALL_ID);
    expect(code).toBe(supportCodeOf(INSTALL_ID));
    expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(SupportCodeSchema.safeParse(code).success).toBe(true);
  });

  it('gives another code for another Install id', () => {
    expect(supportCodeOf('a1')).not.toBe(supportCodeOf('a2'));
  });

  it('never shows the Install id or a piece of it', () => {
    const code = supportCodeOf(INSTALL_ID).replace('-', '').toLowerCase();
    for (let at = 0; at + 4 <= code.length; at++) {
      expect(INSTALL_ID.replaceAll('-', '')).not.toContain(code.slice(at, at + 4));
    }
  });

  it('uses no letter a reader mixes up with a digit', () => {
    const codes = Array.from({ length: 200 }, (_, index) => supportCodeOf(`id-${String(index)}`));
    expect(codes.join('')).not.toMatch(/[ILOU]/);
  });
});

describe('readSupportCode', () => {
  const code = supportCodeOf(INSTALL_ID);

  it('reads the code as typed: any case, spaces, no dash, O for 0 and I or L for 1', () => {
    const bare = code.replace('-', '');
    expect(readSupportCode(code)).toBe(code);
    expect(readSupportCode(` ${bare.toLowerCase()} `)).toBe(code);
    expect(readSupportCode(`${bare.slice(0, 4)} ${bare.slice(4)}`)).toBe(code);
    expect(readSupportCode(code.replaceAll('0', 'O').replaceAll('1', 'l'))).toBe(code);
  });

  it('reads nothing that is no code', () => {
    expect(readSupportCode('')).toBeUndefined();
    expect(readSupportCode('7F3K-92Q')).toBeUndefined();
    expect(readSupportCode('anna@example.com')).toBeUndefined();
    expect(readSupportCode('7F3K-92QU')).toBeUndefined();
  });
});
