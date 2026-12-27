import { describe, expect, it } from 'vitest';

import { EntryTextSchema, ownValue, RarityRangeSchema } from './shared';

describe('an Entry text', () => {
  it('accepts text with no space at either end', () => {
    expect(EntryTextSchema.safeParse('захід').success).toBe(true);
  });

  it('keeps inner spaces', () => {
    expect(EntryTextSchema.parse('рано-вранці на захід')).toBe('рано-вранці на захід');
  });

  it.each(['', ' ', '\t\n'])('refuses the blank text %j', (text) => {
    expect(EntryTextSchema.safeParse(text).success).toBe(false);
  });

  it.each([' захід', 'захід ', ' захід', 'захід\n'])(
    'refuses the padded text %j with a message, never trimming it',
    (text) => {
      const result = EntryTextSchema.safeParse(text);

      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.message).toMatch(/space/i);
    },
  );
});

describe('a Rarity Range', () => {
  it('takes a range from a rarity to one at least as high', () => {
    expect(RarityRangeSchema.safeParse({ from: 2, to: 4 }).success).toBe(true);
    expect(RarityRangeSchema.safeParse({ from: 3, to: 3 }).success).toBe(true);
  });

  it('refuses a range that ends below its start', () => {
    expect(RarityRangeSchema.safeParse({ from: 4, to: 2 }).error?.issues[0]?.message).toBe(
      'Expected from to be at most to',
    );
  });
});

describe("a table's own value", () => {
  it('is the one listed under the key, and none for a key every object inherits', () => {
    const table = { icon: 'Іконка' };

    expect(ownValue(table, 'icon')).toBe('Іконка');
    for (const key of ['widget', '__proto__', 'constructor']) {
      expect(ownValue(table, key)).toBeUndefined();
    }
  });
});
