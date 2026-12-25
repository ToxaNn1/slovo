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
