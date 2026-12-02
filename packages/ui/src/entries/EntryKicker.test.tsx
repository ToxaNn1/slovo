import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { EditionProvider, EntryKicker, KindPlate } from '@slovo/ui';
import { kickerParts } from './EntryKicker';
import { testStrings } from '../test-strings';
import { coreTokens, entryCardFrame, typeRoles } from '../tokens';

describe("an Idiom card's kind plate (board XEntry2)", () => {
  it('reads its kind as written and sets it in dark capitals on a red plate slanted with them', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <KindPlate testID="idiom-type" label="Proverb" />
      </EditionProvider>,
    );

    const plate = screen.getByTestId('idiom-type');
    expect(plate).toHaveProp('accessibilityLabel', 'Proverb');
    expect(StyleSheet.flatten(plate.props['style'])).toMatchObject({
      backgroundColor: coreTokens.colors.light.accent,
      paddingVertical: entryCardFrame.kindPlate.paddingVertical,
      paddingHorizontal: entryCardFrame.kindPlate.paddingHorizontal,
      transform: [{ skewX: entryCardFrame.kindPlate.skew }],
    });
    expect(StyleSheet.flatten(screen.getByText('Proverb').props['style'])).toMatchObject({
      color: coreTokens.colors.light.onAccent,
      fontSize: typeRoles.cardKicker.size,
      fontWeight: typeRoles.cardKicker.weight,
      textTransform: 'uppercase',
    });
    expect(screen.queryByTestId('idiom-type-wedge')).toBeNull();
  });
});

describe("an Entry card's kicker (board XEntry2)", () => {
  it('reads its label as written and sets it in the card kicker role beside the red wedge', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <EntryKicker testID="correction-kicker" label="Correction" />
      </EditionProvider>,
    );

    const kicker = screen.getByTestId('correction-kicker');
    expect(kicker).toHaveProp('accessibilityLabel', 'Correction');
    expect(StyleSheet.flatten(screen.getByText('Correction').props['style'])).toMatchObject({
      fontSize: typeRoles.cardKicker.size,
      fontWeight: typeRoles.cardKicker.weight,
      letterSpacing: typeRoles.cardKicker.letterSpacing,
      textTransform: 'uppercase',
    });
    expect(screen.getByTestId('correction-kicker-wedge')).toBeTruthy();
    expect(StyleSheet.flatten(kicker.props['style'])).toMatchObject({
      flexDirection: 'row',
      gap: entryCardFrame.kicker.gap,
    });
  });

  it("lowers its tight line on iOS so its capitals sit level with the corner tiles' middle, as on the board", async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <EntryKicker testID="correction-kicker" label="Correction" />
      </EditionProvider>,
    );

    // Unbounded's ascent .995 and descent .245 em: iOS lays the tight line from its foot,
    // (1.24 × size − line) / 2 pt above where the board's CSS centres it.
    const { size, lineHeight } = typeRoles.cardKicker;
    const drop = Math.round(((1.24 * size - lineHeight) / 2) * 100) / 100;
    expect(StyleSheet.flatten(screen.getByText('Correction').props['style'])).toMatchObject({
      transform: [{ translateY: drop }],
    });
  });
});

describe("a card kicker's line breaks", () => {
  it('cuts the kicker into parts that each end with their dot, to break only after one', () => {
    expect(kickerParts('Category · Nature and weather · 2 of 4')).toEqual([
      'Category\u00A0·\u00A0',
      'Nature and weather\u00A0·\u00A0',
      '2 of 4',
    ]);
  });

  it('also cuts where the Edition holds the space before a dot with a no-break space', () => {
    expect(kickerParts('Category\u00A0· Home and life\u00A0· 1\u00A0of\u00A09')).toEqual([
      'Category\u00A0·\u00A0',
      'Home and life\u00A0·\u00A0',
      '1\u00A0of\u00A09',
    ]);
  });
});
