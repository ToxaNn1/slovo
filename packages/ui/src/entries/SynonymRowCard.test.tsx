import type { SynonymRowCardModel, SynonymRowFeedCard } from '@slovo/core';
import { EditionProvider, EntryCard, TokensProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ComponentRef } from 'react';
import { Dimensions, Text } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { testStrings } from '../test-strings';
import { coreTokens, typeRoles } from '../tokens';
import { CardFeaturesProvider, noCardFeatures } from './card-features';
import { CardGroundContext } from './CardTabs';

const strings = testStrings({
  wordCard: {
    tabSource: 'Source',
    reveal: 'Show the meaning',
    example: '{text}',
    exampleAuthor: '— {author}',
    stress: 'stress on {vowels}',
    stressOr: 'or',
  },
  synonymRowCard: {
    chip: 'synonyms',
    heading: '{dominant}, synonym row: {members}',
    concealedHeading: '{dominant}, synonym row',
    source: 'Source: {source}',
    page: 'Row · {page}/{pages}',
  },
  knowledge: { known: 'Known', unknown: 'Unknown' },
});

const model: SynonymRowCardModel = {
  kind: 'synonymRow',
  synonymRowId: 'r1',
  dominant: { text: 'wálk', stressedVowels: ['a'], wordId: undefined },
  meaning: 'To move on foot.',
  members: [
    { text: 'stróll', stressedVowels: ['o'], wordId: 'w-stroll', shadeNote: 'slowly' },
    { text: 'limp', stressedVowels: [], wordId: undefined, shadeNote: 'lamely' },
    { text: 'trámp', stressedVowels: ['a'], wordId: 'w-tramp', shadeNote: undefined },
  ],
  example: { text: 'They walked to the river.' },
  sourceNames: ['A dictionary of synonyms', 'A style guide'],
};

const card: SynonymRowFeedCard = { kind: 'synonymRow', entryId: 'r1', model };

function inEdition(children: React.ReactNode) {
  return (
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      {children}
    </EditionProvider>
  );
}

describe('the Synonym Row card', () => {
  it('shows the dominant with its kicker, the meaning, the members with their shades, the example and the sources', async () => {
    await render(inEdition(<EntryCard card={card} />));

    expect(screen.getByTestId('synonymRow-card')).toBeTruthy();
    expect(screen.getByTestId('synonym-row-dominant')).toHaveTextContent('Wálk');
    expect(screen.getByTestId('synonym-row-kicker')).toHaveTextContent('synonyms');
    expect(screen.queryByTestId('synonym-row-chip')).toBeNull();
    expect(screen.getByTestId('synonym-row-meaning')).toHaveTextContent('To move on foot.');
    const members = screen.getAllByTestId(/^synonym-row-member-\d+$/);
    expect(members.map((member) => member.props['testID'] as string)).toEqual([
      'synonym-row-member-0',
      'synonym-row-member-1',
      'synonym-row-member-2',
    ]);
    expect(members[0]).toHaveTextContent(/Slowly$/);
    expect(members[1]).toHaveTextContent(/^Limp.*Lamely$/);
    expect(screen.getByTestId('synonym-row-member-2-text')).toHaveTextContent('Trámp');
    expect(screen.getByTestId('synonym-row-example')).toHaveTextContent(
      'They walked to the river.',
    );
    expect(screen.getByTestId('synonym-row-source')).toHaveTextContent(
      'Source: A dictionary of synonyms; A style guide',
    );
  });

  it('leaves out the example and the source line when the row has none', async () => {
    await render(
      inEdition(
        <EntryCard card={{ ...card, model: { ...model, example: undefined, sourceNames: [] } }} />,
      ),
    );

    expect(screen.getByTestId('synonym-row-meaning')).toHaveTextContent('To move on foot.');
    expect(screen.queryByTestId('synonym-row-example')).toBeNull();
    expect(screen.queryByTestId('synonym-row-source')).toBeNull();
  });

  it('opens the Word of a linked member on a tap', async () => {
    const onOpenWord = jest.fn();
    await render(inEdition(<EntryCard card={card} onOpenWord={onOpenWord} />));

    await fireEvent.press(screen.getByRole('button', { name: 'stroll, stress on o, slowly' }));
    await fireEvent.press(screen.getByRole('button', { name: 'tramp, stress on a' }));

    expect(onOpenWord.mock.calls).toEqual([['w-stroll'], ['w-tramp']]);
  });

  it('shows a member without a Word as plain text that does not react to a tap', async () => {
    const onOpenWord = jest.fn();
    await render(inEdition(<EntryCard card={card} onOpenWord={onOpenWord} />));

    const plain = screen.getByTestId('synonym-row-member-1');
    expect(plain).not.toHaveProp('accessibilityRole', 'button');
    expect(screen.queryByRole('button', { name: /^limp/ })).toBeNull();
    await fireEvent.press(within(plain).getByText(/^Limp/));

    expect(onOpenWord).not.toHaveBeenCalled();
  });

  it('sets a member linked to a Word as a link only where a tap opens it', async () => {
    const light = { ...coreTokens.colors.light, ink: '#140C0A', accentText: '#C4271D' };
    const tokens = { ...coreTokens, colors: { ...coreTokens.colors, light } };
    const row = (onOpenWord?: (wordId: string) => void) => (
      <TokensProvider tokens={tokens} colorScheme="light">
        {inEdition(<EntryCard card={card} onOpenWord={onOpenWord} />)}
      </TokensProvider>
    );
    const { rerender } = await render(row(jest.fn()));
    expect(screen.getByTestId('synonym-row-member-0-text')).toHaveStyle({
      color: light.accentText,
    });
    expect(screen.getByTestId('synonym-row-member-1-text')).toHaveStyle({ color: light.ink });

    // A Curated Collection's Feed opens no member: each is plain text, to VoiceOver too.
    await rerender(row());

    expect(screen.getByTestId('synonym-row-member-0-text')).toHaveStyle({ color: light.ink });
    expect(screen.getByTestId('synonym-row-member-0')).toHaveProp(
      'accessibilityLabel',
      'stroll, stress on o, slowly',
    );
    expect(screen.queryByRole('button', { name: /^stroll/ })).toBeNull();
  });

  it('reads the dominant with the whole row to VoiceOver, without Stress marks', async () => {
    await render(inEdition(<EntryCard card={card} />));

    expect(
      screen.getByRole('header', { name: 'walk, synonym row: stroll, limp, tramp' }),
    ).toBeTruthy();
    expect(screen.getByTestId('synonym-row-member-1')).toHaveProp(
      'accessibilityLabel',
      'limp, lamely',
    );
  });

  it('sets the members one per row, a hairline between, the shade note upright under the member, at the left', async () => {
    await render(inEdition(<EntryCard card={card} />));

    const member = screen.getByTestId('synonym-row-member-0');
    expect(member).toHaveStyle({ borderTopWidth: 0 });
    expect(screen.getByTestId('synonym-row-member-1')).toHaveStyle({ borderTopWidth: 1 });
    // One column: the member first, its shade note under it.
    expect(member).not.toHaveStyle({ flexDirection: 'row' });
    const [first, last] = [member.children[0], member.children[member.children.length - 1]];
    if (typeof first !== 'object' || typeof last !== 'object')
      throw new Error('The member has no rows');
    expect(within(first).getByTestId('synonym-row-member-0-text')).toBeTruthy();
    expect(last).toBe(screen.getByTestId('synonym-row-member-0-shade'));
    expect(last).toHaveTextContent('Slowly');
    expect(last).toHaveStyle({ fontStyle: 'normal', fontSize: typeRoles.shadeNote.size });
    expect(last).not.toHaveStyle({ textAlign: 'right' });
  });

  it('never shrinks or cuts their text at the largest font size on the SE', async () => {
    const window = Dimensions.get('window');
    Dimensions.set({ window: { width: 375, height: 667, scale: 2, fontScale: 3.12 } });

    try {
      await render(inEdition(<EntryCard card={card} />));

      for (const text of [
        within(screen.getByTestId('synonym-row-member-0')).getByText(/^Stro\u0301ll/),
        screen.getByTestId('synonym-row-meaning'),
      ]) {
        expect(text).not.toHaveProp('numberOfLines');
        expect(text).not.toHaveProp('adjustsFontSizeToFit');
      }
    } finally {
      Dimensions.set({ window });
    }
  });
  it('starts every text it shows with a capital, whatever case the content has (owner decision 11)', async () => {
    const lowercase: SynonymRowFeedCard = {
      ...card,
      model: { ...model, meaning: 'to move on foot.', example: { text: 'they walked.' } },
    };
    await render(inEdition(<EntryCard card={lowercase} />));

    expect(screen.getByTestId('synonym-row-dominant')).toHaveTextContent(/^W/);
    expect(screen.getByTestId('synonym-row-meaning')).toHaveTextContent('To move on foot.');
    const members = screen.getAllByTestId(/^synonym-row-member-\d+$/);
    expect(members[0]).toHaveTextContent(/^Str.*Slowly$/);
    expect(members[1]).toHaveTextContent(/^Limp.*Lamely$/);
    expect(members[2]).toHaveTextContent(/^Tr/);
    expect(screen.getByTestId('synonym-row-example')).toHaveTextContent(/They walked\./);
  });
});

describe('the tabbed Synonym Row card (board XEntry2 e8)', () => {
  const members = ['stroll', 'limp', 'tramp', 'pace', 'trudge', 'march'].map((text) => ({
    text,
    stressedVowels: [],
    wordId: undefined,
    shadeNote: undefined,
  }));

  async function renderTabbed(shown: SynonymRowCardModel) {
    await render(inEdition(<EntryCard card={{ ...card, model: shown }} />));
  }

  it('pages the members four at a time, the meaning on the first page, the example and sources on the last', async () => {
    await renderTabbed({ ...model, members });

    expect(
      screen.getAllByRole('tab').map((tab) => tab.props['accessibilityLabel'] as string),
    ).toEqual(['Row · 1/2', 'Row · 2/2']);
    expect(screen.getByTestId('synonym-row-meaning')).toBeTruthy();
    expect(screen.getAllByTestId(/^synonym-row-member-\d+$/)).toHaveLength(4);
    expect(screen.queryByTestId('synonym-row-example')).toBeNull();

    await fireEvent.press(screen.getByTestId('synonymRow-tab-page-2'));

    expect(screen.queryByTestId('synonym-row-meaning')).toBeNull();
    expect(
      screen.getAllByTestId(/^synonym-row-member-\d+$/).map((m) => m.props['testID'] as string),
    ).toEqual(['synonym-row-member-4', 'synonym-row-member-5']);
    expect(screen.getByTestId('synonym-row-example')).toBeTruthy();
    expect(screen.getByTestId('synonym-row-source')).toBeTruthy();
  });

  it('with the Source tab, names the sources in a last tab after the pages, not on the last page', async () => {
    await render(
      inEdition(
        <CardFeaturesProvider value={{ ...noCardFeatures, sourceTab: true }}>
          <EntryCard card={{ ...card, model: { ...model, members } }} />
        </CardFeaturesProvider>,
      ),
    );

    expect(
      screen.getAllByRole('tab').map((tab) => tab.props['accessibilityLabel'] as string),
    ).toEqual(['Row · 1/2', 'Row · 2/2', 'Source']);

    await fireEvent.press(screen.getByTestId('synonymRow-tab-page-2'));

    expect(screen.getByTestId('synonym-row-example')).toBeTruthy();
    expect(screen.queryByTestId('synonym-row-source')).toBeNull();

    await fireEvent.press(screen.getByTestId('synonymRow-tab-source'));

    expect(screen.getByTestId('synonymRow-source-0')).toHaveTextContent(
      'A dictionary of synonyms',
      {
        exact: true,
      },
    );
    expect(screen.getByTestId('synonymRow-source-1')).toHaveTextContent('A style guide', {
      exact: true,
    });
  });

  it('draws no tab bar for a row of four members or fewer', async () => {
    await renderTabbed(model);

    expect(screen.queryAllByRole('tab')).toEqual([]);
    expect(screen.getAllByTestId(/^synonym-row-member-\d+$/)).toHaveLength(3);
    expect(screen.getByTestId('synonym-row-example')).toBeTruthy();
  });
});

describe('Self-check on a Synonym Row card', () => {
  it('shows only the dominant until the reader reveals it', async () => {
    await render(
      inEdition(
        <CardFeaturesProvider value={{ ...noCardFeatures, selfCheck: true }}>
          <EntryCard card={card} />
        </CardFeaturesProvider>,
      ),
    );

    expect(screen.getByRole('header', { name: 'walk, synonym row' })).toBeTruthy();
    expect(screen.getByTestId('synonym-row-dominant')).toHaveTextContent('Wálk');
    for (const concealed of [
      'synonym-row-meaning',
      'synonym-row-members',
      'synonym-row-example',
      'synonym-row-source',
    ]) {
      expect(screen.queryByTestId(concealed)).toBeNull();
    }

    await fireEvent.press(screen.getByRole('button', { name: 'Show the meaning' }));

    expect(screen.getByTestId('synonym-row-meaning')).toHaveTextContent('To move on foot.');
    expect(screen.getAllByTestId(/^synonym-row-member-\d+$/)).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Show the meaning' })).toBeNull();
  });
});

describe('VoiceOver on the texts of a Synonym Row card with a Stress mark', () => {
  it('shows the Stress marks and reads the meaning and the example without them', async () => {
    const stressed: SynonymRowFeedCard = {
      ...card,
      model: {
        ...model,
        meaning: 'To move on fóot.',
        example: { text: 'They wálked to the river.' },
      },
    };
    await render(inEdition(<EntryCard card={stressed} />));

    expect(screen.getByTestId('synonym-row-meaning')).toHaveTextContent('To move on fóot.');
    expect(screen.getByTestId('synonym-row-meaning')).toHaveProp(
      'accessibilityLabel',
      'To move on foot.',
    );
    expect(screen.getByTestId('synonym-row-example')).toHaveTextContent(
      'They wálked to the river.',
    );
    expect(screen.getByTestId('synonym-row-example')).toHaveProp(
      'accessibilityLabel',
      'They walked to the river.',
    );
  });
});

// Ticket #2207: a clamped card never shows a member's row cut, nor fades its headword.
describe('the Synonym Row card clamped to its frame', () => {
  it('opens into its scroll rather than cut a row that does not fit whole, with no fade over its headword', async () => {
    // Jest measures no view: every text and row sits at the top of the content.
    jest
      .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
      .mockImplementation((_content, done) => {
        done(0, 0, 300, 28);
      });
    await render(
      <GestureHandlerRootView>
        <CardGroundContext value="#123456">
          {inEdition(<EntryCard card={card} />)}
        </CardGroundContext>
      </GestureHandlerRootView>,
    );
    const layout = async (testID: string, height: number) => {
      await fireEvent(screen.getByTestId(testID), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
      });
    };
    await layout('synonymRow-tab-panel', 200);
    for (let size = 0; size < 6 && screen.queryByTestId('synonymRow-tab-more') === null; size++)
      await layout('synonymRow-tab-content', 2000);
    await layout('synonymRow-tab-more', 16);

    // The first member, a linked one, has its headword take the row's first line, 0–28, and the row runs past the
    // room's 176 (200 − 16 − 8): a cut under the headword would cut the row through.
    await fireEvent(screen.getByTestId('synonym-row-member-0-text'), 'textLayout', {
      nativeEvent: { lines: [{ x: 0, y: 0, width: 80, height: 28 }] },
    });
    const row = screen.getByTestId('synonym-row-member-0').parent;
    if (row === null) throw new Error('The member has no block around it');
    await fireEvent(row, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 300 } },
    });

    // A clamp that would show no line whole opens into its scroll at once, with no link (B-30):
    // the row stays whole there, and nothing fades its headword.
    expect(screen.queryByTestId('synonymRow-tab-clip')).toBeNull();
    expect(screen.getByTestId('synonymRow-tab-scroll')).toBeOnTheScreen();
    expect(screen.queryByTestId('synonymRow-tab-fade', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId('synonymRow-tab-more')).toBeNull();
    expect(screen.queryByTestId('synonymRow-tab-less')).toBeNull();
  });
});
