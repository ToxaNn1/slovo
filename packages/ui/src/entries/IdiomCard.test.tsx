import type { IdiomCardModel } from '@slovo/core';
import { EditionProvider, EntryCard } from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { testStrings } from '../test-strings';
import { typeRoles } from '../tokens';

const strings = testStrings({
  wordCard: { example: '«{text}»', exampleAuthor: '— {author}', tabMore: 'More', tabLess: 'Less' },
  idiomCard: {
    idiomTypes: { idiom: 'idiom', placeName: 'place name', proverb: 'proverb' },
    heading: '{expression}, {type}',
    etymology: 'Origin',
    source: 'Source: {source}',
    tabs: { essence: 'Essence', origin: 'Origin', example: 'Example' },
  },
});

const model: IdiomCardModel = {
  kind: 'idiom',
  idiomId: 'i1',
  expression: 'to beat the bushes',
  idiomType: 'idiom',
  primaryDefinition: 'To idle about.',
  extraDefinitions: [],
  examples: [{ text: 'He beat the bushes all day.' }],
  etymology: 'From the hunt.',
  sourceNames: [],
};

async function renderTabbed() {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <EntryCard card={{ kind: 'idiom', entryId: 'i1', model }} />
    </EditionProvider>,
  );
}

describe('the tabbed Idiom card (board XEntry2 e7)', () => {
  it('names its Idiom Type on the red kind plate over the expression, not in a chip under it', async () => {
    await renderTabbed();

    const kicker = screen.getByTestId('idiom-type');
    expect(kicker).toHaveTextContent('idiom');
    expect(within(kicker).queryByTestId('idiom-type-wedge')).toBeNull();
    expect(within(screen.getByRole('header')).queryByTestId('idiom-type')).toBeNull();
  });

  it('draws the red bar under the expression instead of underlining it', async () => {
    await renderTabbed();

    expect(screen.getByTestId('idiom-rule')).toBeTruthy();
    expect(screen.getByTestId('idiom-expression')).not.toHaveStyle({
      textDecorationLine: 'underline',
    });
  });

  it('starts the expression at its own title size, line and tracking', async () => {
    await renderTabbed();

    const { size, lineHeight, letterSpacing } = typeRoles.idiomExpression;
    expect(screen.getByTestId('idiom-expression')).toHaveStyle({
      fontSize: size,
      lineHeight,
      letterSpacing,
    });
  });

  it('reads the essence and the origin, Onest 500, at the sizes of their roles', async () => {
    // The board's sizes are at the OS text size 1; Jest's window reports 2, which the cap scales down.
    const window = Dimensions.get('window');
    Dimensions.set({ window: { ...window, fontScale: 1 } });

    try {
      await renderTabbed();

      expect(screen.getByTestId('idiom-definition')).toHaveStyle({
        fontSize: typeRoles.idiomEssence.size,
        lineHeight: typeRoles.idiomEssence.lineHeight,
      });
      await fireEvent.press(screen.getByTestId('idiom-tab-origin'));
      expect(screen.getByTestId('idiom-etymology')).toHaveStyle({
        fontSize: typeRoles.idiomEtymology.size,
        lineHeight: typeRoles.idiomEtymology.lineHeight,
        fontWeight: '500',
      });
    } finally {
      Dimensions.set({ window });
    }
  });

  it('opens the Example tab with the big red quote marks around the Example without quotes', async () => {
    await renderTabbed();

    await fireEvent.press(screen.getByTestId('idiom-tab-example'));

    expect(
      screen.getByTestId('idiom-example-mark', { includeHiddenElements: true }),
    ).toHaveTextContent('«');
    expect(
      screen.getByTestId('idiom-example-close-mark', { includeHiddenElements: true }),
    ).toHaveTextContent('»');
    expect(screen.getByTestId('idiom-example')).toHaveTextContent('He beat the bushes all day.');
    expect(screen.getByTestId('idiom-example')).not.toHaveTextContent(/«/);
  });

  it('starts every text it shows with a capital, whatever case the content has (owner decision 11)', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <EntryCard
          card={{
            kind: 'idiom',
            entryId: 'i1',
            model: {
              ...model,
              primaryDefinition: 'to idle about.',
              extraDefinitions: ['to search at random.'],
              examples: [{ text: 'he beat the bushes all day.' }],
              etymology: 'from the hunt.',
            },
          }}
        />
      </EditionProvider>,
    );

    expect(screen.getByTestId('idiom-expression')).toHaveTextContent(/^To beat the bushes$/);
    expect(screen.getByText('To idle about.', { exact: true })).toBeTruthy();
    expect(screen.getByText('2. To search at random.', { exact: true })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('idiom-tab-origin'));
    expect(screen.getByTestId('idiom-etymology')).toHaveTextContent('From the hunt.');
    await fireEvent.press(screen.getByTestId('idiom-tab-example'));
    expect(screen.getByTestId('idiom-example')).toHaveTextContent(/He beat the bushes all day\./);
  });
});
