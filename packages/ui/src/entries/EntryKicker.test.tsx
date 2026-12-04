import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { EditionProvider, EntryKicker } from '@slovo/ui';
import { CardKicker, kickerParts } from './EntryKicker';
import { layOutRoom, measureLines } from '../primitives/text-fit.testing';
import { testStrings } from '../test-strings';
import { coreTokens, entryCardFrame, typeRoles } from '../tokens';

describe("an Entry card's kind plate (board XEntry2)", () => {
  it.each(['Proverb', 'Synonyms', 'Correction', 'Tip', 'Word of the day · 7.11'])(
    'reads «%s» as written and sets it in dark capitals on a red plate slanted with them',
    async (label) => {
      await render(
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <EntryKicker testID="kicker" label={label} />
        </EditionProvider>,
      );

      const plate = screen.getByTestId('kicker');
      expect(plate).toHaveProp('accessibilityLabel', label);
      expect(StyleSheet.flatten(plate.props['style'])).toMatchObject({
        backgroundColor: coreTokens.colors.light.accent,
        marginLeft: entryCardFrame.kindPlate.inset,
        paddingVertical: entryCardFrame.kindPlate.paddingVertical,
        paddingHorizontal: entryCardFrame.kindPlate.paddingHorizontal,
        transform: [{ skewX: entryCardFrame.kindPlate.skew }],
      });
      expect(StyleSheet.flatten(screen.getByText(label).props['style'])).toMatchObject({
        color: coreTokens.colors.light.onAccent,
        fontSize: typeRoles.cardKicker.size,
        fontWeight: typeRoles.cardKicker.weight,
        letterSpacing: typeRoles.cardKicker.letterSpacing,
        textTransform: 'uppercase',
      });
      expect(screen.queryByTestId('kicker-wedge')).toBeNull();
    },
  );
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

describe('a card kicker too wide for its line', () => {
  const text = 'Category · Nature and weather';
  const parts = () =>
    screen.getAllByText(/Category|Nature/u).filter((part) => part.props['testID'] === undefined);

  it('is hidden until its line and its parts are measured', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <CardKicker testID="kicker" text={text} />
      </EditionProvider>,
    );
    for (const part of parts()) expect(part).toHaveStyle({ opacity: 0 });
    await layOutRoom(screen.getByTestId('kicker'), 151);
    await measureLines(
      screen.getByTestId('kicker-parts', { includeHiddenElements: true }),
      [80, 120],
    );
    for (const part of parts()) {
      expect(part).not.toHaveStyle({ opacity: 0 });
      expect(part).toHaveStyle({ fontSize: typeRoles.cardKicker.size });
    }
  });

  it('shrinks every part by the share its widest one needs to fit the line', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <CardKicker testID="kicker" text={text} />
      </EditionProvider>,
    );
    await layOutRoom(screen.getByTestId('kicker'), 151);
    await measureLines(
      screen.getByTestId('kicker-parts', { includeHiddenElements: true }),
      [80, 300],
    );
    for (const part of parts()) {
      expect(part).toHaveStyle({ fontSize: typeRoles.cardKicker.size / 2 });
    }
  });
});
