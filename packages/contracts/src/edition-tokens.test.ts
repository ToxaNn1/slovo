import { describe, expect, it } from 'vitest';

import { ColorTokensSchema, EditionTokensSchema } from './edition-tokens';

/** One colour scheme with every role the Core names set to black. */
const scheme = Object.fromEntries(
  ColorTokensSchema.keyof().options.map((role) => [role, '#000000']),
);

describe('the Edition design tokens', () => {
  it('accepts a palette that sets every colour role', () => {
    expect(EditionTokensSchema.safeParse({ colors: { light: scheme, dark: scheme } }).success).toBe(
      true,
    );
  });

  it.each(['inkSecondary', 'track', 'inactiveTab'])(
    'refuses the removed colour role %s',
    (role) => {
      const withRole = { ...scheme, [role]: '#000000' };

      expect(
        EditionTokensSchema.safeParse({ colors: { light: withRole, dark: scheme } }).success,
      ).toBe(false);
    },
  );
});

describe('the colour sets of an Edition', () => {
  const set = (id: string) => ({ id, light: scheme, dark: scheme });

  it('accepts colour sets whose first one is the palette in `colors`', () => {
    expect(
      EditionTokensSchema.safeParse({
        colors: { light: scheme, dark: scheme },
        colorSets: [set('kinovar'), set('malakhit')],
      }).success,
    ).toBe(true);
  });

  it('refuses two colour sets with one id', () => {
    expect(
      EditionTokensSchema.safeParse({ colorSets: [set('kinovar'), set('kinovar')] }).success,
    ).toBe(false);
  });

  it('refuses a first colour set that differs from the palette in `colors`', () => {
    const other = { ...scheme, accent: '#FFFFFF' };

    expect(
      EditionTokensSchema.safeParse({
        colors: { light: scheme, dark: scheme },
        colorSets: [{ id: 'kinovar', light: other, dark: scheme }],
      }).success,
    ).toBe(false);
  });

  it('refuses a colour set that leaves out the dark look', () => {
    expect(
      EditionTokensSchema.safeParse({ colorSets: [{ id: 'kinovar', light: scheme }] }).success,
    ).toBe(false);
  });
});

describe('the Word Fonts of an Edition', () => {
  const poster = { id: 'poster' };
  const book = {
    id: 'book',
    faces: {
      word: { files: [{ weight: '800', family: 'Book-ExtraBold' }], trackingScale: 0.33 },
      ui: { files: [{ weight: '400', family: 'Book-Regular' }], trackingScale: 1 },
    },
  };
  const accepts = (...wordFonts: readonly unknown[]) =>
    EditionTokensSchema.safeParse({ wordFonts }).success;

  it('accepts the default and a font that names a file per weight for both families', () => {
    expect(accepts(poster, book)).toBe(true);
  });

  it('refuses a first Word Font that changes how the families draw', () => {
    expect(accepts(book)).toBe(false);
  });

  it('refuses another Word Font without faces, or with a face that has no file', () => {
    expect(accepts(poster, { id: 'plain' })).toBe(false);
    expect(
      accepts(poster, {
        ...book,
        faces: { ...book.faces, ui: { files: [], trackingScale: 1 } },
      }),
    ).toBe(false);
  });

  it('refuses two Word Fonts with one id', () => {
    expect(accepts(poster, { ...book, id: 'poster' })).toBe(false);
  });
});

describe('Feed Backgrounds', () => {
  const accepts = (...feedBackgrounds: readonly unknown[]) =>
    EditionTokensSchema.safeParse({ feedBackgrounds }).success;
  const photo = { id: 'osin', author: 'Margarita Marushevska', brightest: 0.85 };

  it('accepts photos with an id, an author and how bright they get', () => {
    expect(accepts(photo, { ...photo, id: 'zyma' })).toBe(true);
  });

  it('refuses two with one id, one without an author or its brightness, and the id of «Без фону»', () => {
    expect(accepts(photo, photo)).toBe(false);
    expect(accepts({ id: 'osin', brightest: 0.85 })).toBe(false);
    expect(accepts({ id: 'osin', author: 'A' })).toBe(false);
    expect(accepts({ ...photo, brightest: 85 })).toBe(false);
    expect(accepts({ ...photo, id: 'none' })).toBe(false);
  });
});
