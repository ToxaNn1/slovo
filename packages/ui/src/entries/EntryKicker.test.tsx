import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { EditionProvider, EntryKicker } from '@slovo/ui';
import { CardKicker, kickerParts } from './EntryKicker';
import { KickerRow } from './KickerRow';
import { widthScale } from '../primitives/TextFit';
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
  it('cuts the kicker into parts that open with their dot, so no line ends with one', () => {
    expect(kickerParts('Category · Nature and weather · 2 of 4')).toEqual([
      'Category\u00A0',
      '·\u00A0Nature and weather\u00A0',
      '·\u00A02 of 4',
    ]);
  });

  it('also cuts where the Edition holds the space before a dot with a no-break space', () => {
    expect(kickerParts('Category\u00A0· Home and life\u00A0· 1\u00A0of\u00A09')).toEqual([
      'Category\u00A0',
      '·\u00A0Home and life\u00A0',
      '·\u00A01\u00A0of\u00A09',
    ]);
  });
});

describe('a card kicker too wide for its line', () => {
  const text = 'Category · Nature and weather';
  const drawn = () => screen.getByTestId('kicker-text');

  it('is hidden until its line and its text are measured, then keeps one line', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <CardKicker testID="kicker" text={text} />
      </EditionProvider>,
    );
    expect(drawn()).toHaveStyle({ opacity: 0 });
    await layOutRoom(screen.getByTestId('kicker'), 151);
    await measureLines(screen.getByTestId('kicker-line', { includeHiddenElements: true }), [120]);

    expect(drawn()).not.toHaveStyle({ opacity: 0 });
    expect(drawn()).toHaveStyle({ fontSize: typeRoles.cardKicker.size });
    expect(drawn()).toHaveProp('numberOfLines', 1);
  });

  it('shrinks the whole kicker to fit one line, never wrapping it', async () => {
    // QA 10.12: on the iPhone SE the Category Feed's kicker took three lines, each opening with «·».
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <CardKicker testID="kicker" text={text} />
      </EditionProvider>,
    );
    await layOutRoom(screen.getByTestId('kicker'), 151);
    await measureLines(screen.getByTestId('kicker-line', { includeHiddenElements: true }), [300]);

    expect(drawn()).toHaveStyle({ fontSize: typeRoles.cardKicker.size * widthScale(151, 300) });
    expect(drawn()).toHaveProp('numberOfLines', 1);
  });

  it('drops under the corner tiles when beside them it would shrink out of reading', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <KickerRow testID="row" corner={<Text>tiles</Text>}>
          <CardKicker testID="kicker" text={text} />
        </KickerRow>
      </EditionProvider>,
    );
    expect(screen.queryByTestId('row-below')).toBeNull();
    await layOutRoom(screen.getByTestId('kicker'), 151);
    await measureLines(screen.getByTestId('kicker-line', { includeHiddenElements: true }), [300]);

    expect(screen.getByTestId('row-below')).toBeOnTheScreen();
  });

  it('stays beside the corner tiles when it shrinks only a little there', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <KickerRow testID="row" corner={<Text>tiles</Text>}>
          <CardKicker testID="kicker" text={text} />
        </KickerRow>
      </EditionProvider>,
    );
    await layOutRoom(screen.getByTestId('kicker'), 151);
    await measureLines(screen.getByTestId('kicker-line', { includeHiddenElements: true }), [160]);

    expect(screen.queryByTestId('row-below')).toBeNull();
    expect(drawn()).toHaveStyle({ fontSize: typeRoles.cardKicker.size * widthScale(151, 160) });
  });
});
