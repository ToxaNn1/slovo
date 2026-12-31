import type { WordFeedCard } from '@slovo/core/testing';
import type {
  AnyEntryCard,
  CorrectionCardModel,
  IdiomCardModel,
  SynonymRowCardModel,
  TipCardModel,
} from '@slovo/core';
import { EditionProvider, FeedGround, ReduceMotionProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { FeedPageActions } from '../primitives/FeedPage';
import { FontSizeProvider, useLemmaSize, type TextSizeStep } from '../providers/FontSizeProvider';
import { testStrings } from '../test-strings';
import { tightLineDrop, titleScale, typeRoles } from '../tokens';
import { EntryCardHead } from './EntryCardHead';
import { EntryReveal } from './reveal';

const strings = testStrings({
  wordCard: {
    partsOfSpeech: { noun: { short: 'n.', full: 'noun' } },
    genders: {},
    partOfSpeechWithGender: '{partOfSpeech}, {gender}',
    stress: 'stress on {vowels}',
    stressOr: 'or',
  },
  dates: { months: [] },
  correctionCard: {
    title: 'Correction',
    nonStandard: 'People say',
    correctionType: 'type: {type}',
    correctionTypes: { calque: 'calque' },
  },
  idiomCard: {
    idiomTypes: { idiom: 'idiom', placeName: 'place name', proverb: 'proverb' },
    heading: '{expression}, {type}',
  },
  synonymRowCard: {
    chip: 'synonyms',
    heading: '{dominant}, synonym row: {members}',
    concealedHeading: '{dominant}, synonym row',
  },
  tipCard: { chip: 'tip', heading: 'Tip: {title}' },
  wordOfTheDay: {
    badge: 'Word of the day · {day} {month}',
    kicker: 'Word of the day · {day}.{month}',
  },
});

const idiom: IdiomCardModel = {
  kind: 'idiom',
  idiomId: 'i1',
  expression: 'to beat the bushes',
  idiomType: 'idiom',
  primaryDefinition: 'To idle about.',
  extraDefinitions: [],
  examples: [],
  etymology: undefined,
  sourceNames: [],
};

const synonymRow: SynonymRowCardModel = {
  kind: 'synonymRow',
  synonymRowId: 'r1',
  dominant: { text: 'wa\u0301lk', stressedVowels: ['a'], wordId: undefined },
  meaning: 'To move on foot.',
  members: [
    { text: 'stro\u0301ll', stressedVowels: ['o'], wordId: 'w-stroll', shadeNote: 'slowly' },
    { text: 'limp', stressedVowels: [], wordId: undefined, shadeNote: 'lamely' },
  ],
  example: undefined,
  sourceNames: [],
};

const tip: TipCardModel = {
  kind: 'tip',
  tipId: 't1',
  title: 'What time is it?',
  nonStandardForm: undefined,
  standardForm: 'What time is it?',
  explanation: 'Time is asked by its hour.',
  example: undefined,
  exceptions: undefined,
  sourceNames: [],
};

const correction: CorrectionCardModel = {
  kind: 'correction',
  correctionId: 'c1',
  nonStandardForm: 'take part',
  nonStandardStressedVowels: [],
  mainEquivalent: 'join in',
  mainEquivalentStressedVowels: [],
  otherEquivalents: [],
  correctionType: 'calque',
  categoryId: 'everyday',
  categoryName: undefined,
  explanation: 'Part is not taken.',
  examplePair: {
    nonStandard: 'I take part.',
    standard: 'I join in.',
    standardSegments: [
      { kind: 'text', text: 'I ' },
      { kind: 'standardForm', text: 'join in' },
      { kind: 'text', text: '.' },
    ],
  },
  sourceNames: [],
  literaryUses: [],
};

const word: WordFeedCard = {
  kind: 'word',
  entryId: 'w1',
  model: {
    kind: 'word',
    wordId: 'w1',
    lemma: 'lemma',
    stressedVowels: [],
    partOfSpeech: 'noun',
    gender: undefined,
    primaryDefinition: 'What it means.',
    example: undefined,
    synonyms: [],
    antonyms: [],
    registers: [],
    region: undefined,
    history: undefined,
    categoryId: 'k1',
    categoryName: undefined,
    details: undefined,
    linkedCorrections: [],
    synonymRow: undefined,
    sourceNames: [],
  },
};

const cards = {
  idiom: { kind: 'idiom', entryId: 'i1', model: idiom },
  synonymRow: { kind: 'synonymRow', entryId: 'r1', model: synonymRow },
  tip: { kind: 'tip', entryId: 't1', model: tip },
  correction: { kind: 'correction', entryId: 'c1', model: correction },
} satisfies Record<string, AnyEntryCard>;

function inEdition(children: ReactNode, size: TextSizeStep = 'system') {
  return (
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <FontSizeProvider size={size}>{children}</FontSizeProvider>
    </EditionProvider>
  );
}

/** The head on a card at the Lemma's size of the reader's text size. */
function CardHead({
  card,
  concealed = false,
  corner,
  kicker,
}: {
  card: AnyEntryCard;
  concealed?: boolean;
  corner?: ReactNode;
  kicker?: string;
}) {
  return (
    <EntryCardHead
      look="card"
      card={card}
      lemmaSize={useLemmaSize()}
      concealed={concealed}
      corner={corner}
      kicker={kicker}
    />
  );
}

function PanelHead({ card }: { card: AnyEntryCard }) {
  return <EntryCardHead look="panel" card={card} lemmaSize={useLemmaSize()} />;
}

const tiles = <View testID="tiles" />;

describe('the head of an Entry card', () => {
  it.each([
    ['idiom', cards.idiom, 'idiom-type', 'idiom', 'to beat the bushes, idiom', 'idiom-expression'],
    [
      'synonymRow',
      cards.synonymRow,
      'synonym-row-kicker',
      'synonyms',
      'walk, synonym row: stroll, limp',
      'synonym-row-dominant',
    ],
    ['tip', cards.tip, 'tip-kicker', 'tip', 'Tip: What time is it?', 'tip-title'],
  ] as const)(
    'heads the %s card with its kind on the red plate, over its title VoiceOver reads as a header',
    async (_kind, card, plate, kind, heading, title) => {
      await render(inEdition(<CardHead card={card} />));

      expect(screen.getByTestId(plate)).toHaveTextContent(kind);
      expect(screen.queryByTestId(`${plate}-wedge`)).toBeNull();
      expect(within(screen.getByRole('header')).queryByTestId(plate)).toBeNull();
      expect(screen.getByRole('header', { name: heading })).toBeTruthy();
      expect(within(screen.getByRole('header')).getByTestId(title)).toBeTruthy();
    },
  );

  it.each([
    ['idiom', cards.idiom, 'idiom-expression', 'idiom-rule', 'idiomExpression'],
    ['synonymRow', cards.synonymRow, 'synonym-row-dominant', 'synonym-row-rule', 'synonymDominant'],
    ['tip', cards.tip, 'tip-title', 'tip-rule', 'tipTitle'],
  ] as const)(
    'starts the title of the %s card at its own step of the title scale, over the red bar, not underlined',
    async (_kind, card, title, rule, role) => {
      await render(inEdition(<CardHead card={card} />));

      const { size, lineHeight, letterSpacing } = typeRoles[role];
      expect(screen.getByTestId(title)).toHaveStyle({ fontSize: size, lineHeight, letterSpacing });
      expect(screen.getByTestId(title)).not.toHaveStyle({ textDecorationLine: 'underline' });
      expect(screen.getByTestId(rule)).toBeTruthy();
    },
  );

  it('keeps the dominant on one line, with its Stress mark', async () => {
    await render(inEdition(<CardHead card={cards.synonymRow} />));
    expect(screen.getByTestId('synonym-row-dominant')).toHaveTextContent('Wa\u0301lk');
    expect(screen.getByTestId('synonym-row-dominant').props).toMatchObject({ numberOfLines: 1 });
  });

  it('takes the next lower step of the title scale for a long title, in three lines at most', async () => {
    const title = 'Interregional, intercontinental and international meetings';
    await render(inEdition(<CardHead card={{ ...cards.tip, model: { ...tip, title } }} />));
    const line = screen.getByTestId('tip-title').parent;
    if (line === null) throw new Error('The title has no line around it');
    await fireEvent(line, 'layout', { nativeEvent: { layout: { width: 301 } } });
    const words = () => screen.getByTestId('tip-title-words', { includeHiddenElements: true });
    // Every word measured on its own line: at the title's size the widest is too wide, a step lower it fits.
    await fireEvent(words(), 'textLayout', { nativeEvent: { lines: [{ width: 320 }] } });
    await fireEvent(words(), 'textLayout', { nativeEvent: { lines: [{ width: 295 }] } });
    await fireEvent(
      screen.getByTestId('tip-title-lines', { includeHiddenElements: true }),
      'textLayout',
      { nativeEvent: { lines: [{ width: 290 }, { width: 290 }, { width: 120 }] } },
    );

    const { size, lineHeight } = typeRoles.tipTitle;
    // The title scale runs from the largest down, so the next lower step is the first below.
    const lower = titleScale.find((step) => step < size);
    if (lower === undefined) throw new Error('No lower step on the title scale');
    const fitted = screen.getByTestId('tip-title');
    expect(fitted).toHaveStyle({ fontSize: lower, lineHeight: lineHeight * (lower / size) });
    expect(fitted).not.toHaveStyle({ opacity: 0 });
    expect(fitted.props).toMatchObject({ numberOfLines: 3, adjustsFontSizeToFit: true });
  });

  it('reads the dominant alone under Self-check, without the members it conceals', async () => {
    await render(inEdition(<CardHead card={cards.synonymRow} concealed />));

    expect(screen.getByRole('header', { name: 'walk, synonym row' })).toBeTruthy();
  });

  it("gives VoiceOver the card's actions on its title, so it turns the page from there", async () => {
    const onAction = jest.fn();
    await render(
      inEdition(
        <FeedPageActions actions={[{ name: 'known', label: 'Known' }]} onAction={onAction}>
          <CardHead card={cards.idiom} />
        </FeedPageActions>,
      ),
    );

    const header = screen.getByRole('header');
    expect(header.props['accessibilityActions']).toEqual([{ name: 'known', label: 'Known' }]);
    await fireEvent(header, 'accessibilityAction', { nativeEvent: { actionName: 'known' } });
    expect(onAction).toHaveBeenCalledWith('known');
  });

  it('opens a Correction with its kind on the red plate, over its struck form', async () => {
    await render(inEdition(<CardHead card={cards.correction} />));

    expect(screen.getByTestId('correction-kicker')).toHaveProp('accessibilityLabel', 'Correction');
    expect(screen.queryByTestId('correction-kicker-wedge')).toBeNull();
    expect(screen.getByTestId('correction-non-standard')).toHaveProp(
      'accessibilityLabel',
      'People say, calque: take part',
    );
  });

  it("leaves a Correction's type out under Self-check", async () => {
    await render(inEdition(<CardHead card={cards.correction} concealed />));

    expect(screen.getByTestId('correction-non-standard')).toHaveProp(
      'accessibilityLabel',
      'People say: take part',
    );
  });

  it('heads a Word card with its Lemma, read with where its Stress falls', async () => {
    await render(inEdition(<CardHead card={word} />));

    expect(screen.getByTestId('word-lemma')).toHaveTextContent('Lemma');
    expect(screen.getByRole('header')).toBe(screen.getByTestId('word-lemma'));
    expect(screen.getByTestId('word-rule')).toBeTruthy();
  });

  it.each([
    ['word', word, 'word-lemma', 'word-rule'],
    ['idiom', cards.idiom, 'idiom-expression', 'idiom-rule'],
    ['synonymRow', cards.synonymRow, 'synonym-row-dominant', 'synonym-row-rule'],
    ['tip', cards.tip, 'tip-title', 'tip-rule'],
  ] as const)(
    'draws no rule under the title of the %s card over a Feed Background',
    async (_kind, card, title, rule) => {
      await render(
        inEdition(
          <FeedGround photo={{ source: 7, brightest: 0.85 }}>
            <CardHead card={card} />
          </FeedGround>,
        ),
      );
      expect(screen.getByTestId(title)).toBeOnTheScreen();
      expect(screen.queryByTestId(rule)).toBeNull();
    },
  );
});

describe("the headline of an Entry card's head as the card opens", () => {
  async function renderRevealing(card: AnyEntryCard, reduceMotion: boolean) {
    await render(
      inEdition(
        <ReduceMotionProvider reduceMotion={reduceMotion}>
          <EntryReveal>
            <CardHead card={card} />
          </EntryReveal>
        </ReduceMotionProvider>,
      ),
    );
    await act(async () => {
      await Promise.resolve();
    });
  }

  const flying = (title: string) =>
    screen.queryAllByTestId(`${title}-flying`, { includeHiddenElements: true });

  it.each([
    ['idiom', cards.idiom, 'idiom-expression'],
    ['synonymRow', cards.synonymRow, 'synonym-row-dominant'],
    ['tip', cards.tip, 'tip-title'],
  ] as const)('flies the headline of the %s card in as one', async (_kind, card, title) => {
    await renderRevealing(card, false);
    expect(flying(title)).toHaveLength(1);
  });

  it.each([
    ['idiom', cards.idiom, 'idiom-expression'],
    ['synonymRow', cards.synonymRow, 'synonym-row-dominant'],
    ['tip', cards.tip, 'tip-title'],
  ] as const)(
    'keeps the headline of the %s card still under Reduce Motion',
    async (_kind, card, title) => {
      await renderRevealing(card, true);
      expect(flying(title)).toHaveLength(0);
      expect(screen.getByTestId(title)).toBeTruthy();
    },
  );

  it('flies a long Tip headline in as one, in three lines at most, as a long Idiom does', async () => {
    const long = 'Interregional, intercontinental and international meetings';
    const heads = [
      [{ ...cards.tip, model: { ...tip, title: long } }, 'tip-title'],
      [{ ...cards.idiom, model: { ...idiom, expression: long } }, 'idiom-expression'],
    ] as const;
    for (const [card, title] of heads) {
      await renderRevealing(card, false);
      expect(flying(title)).toHaveLength(1);
      expect(screen.getByTestId(title).props).toMatchObject({ numberOfLines: 3 });
    }
  });
});

describe("the kicker row of an Entry card's head", () => {
  it.each([
    ['correction', cards.correction, 'Correction'],
    ['idiom', cards.idiom, 'idiom'],
    ['word', word, null],
  ] as const)(
    'gives the corner of the %s card a row of its own over the headline, beside its kicker if any',
    async (kind, card, kicker) => {
      await render(inEdition(<CardHead card={card} corner={tiles} />));

      const row = screen.getByTestId(`${kind}-kicker-row`);
      expect(within(row).getByTestId('tiles')).toBeTruthy();
      if (kicker !== null) expect(within(row).getByText(kicker)).toBeTruthy();
      expect(within(row).queryByRole('header')).toBeNull();
    },
  );

  it('keeps the kind plate in the tiles row, never cut to one line, while it fits there on one line', async () => {
    await render(inEdition(<CardHead card={cards.idiom} corner={tiles} />));
    await fireEvent(screen.getByText('idiom'), 'textLayout', { nativeEvent: { lines: [{}] } });

    expect(screen.queryByTestId('idiom-kicker-row-below')).toBeNull();
    const row = screen.getByTestId('idiom-kicker-row');
    expect(within(row).getByTestId('tiles')).toBeTruthy();
    expect(within(row).getByText('idiom')).toBeTruthy();
    expect(screen.getByText('idiom')).not.toHaveProp('numberOfLines', 1);
  });

  it('drops the kind plate whole onto its own line under the tiles when it does not fit beside them', async () => {
    await render(inEdition(<CardHead card={cards.correction} corner={tiles} />));
    await fireEvent(screen.getByText('Correction'), 'textLayout', {
      nativeEvent: { lines: [{}, {}] },
    });

    const below = screen.getByTestId('correction-kicker-row-below');
    expect(within(below).getByText('Correction')).toHaveProp('numberOfLines', 1);
    expect(within(screen.getByTestId('correction-kicker-row')).getByTestId('tiles')).toBeTruthy();
  });

  it('draws no kicker row without a corner', async () => {
    await render(inEdition(<CardHead card={cards.correction} />));

    expect(screen.getByTestId('correction-kicker')).toBeTruthy();
    expect(screen.queryByTestId('correction-kicker-row')).toBeNull();
  });

  it('sets the kicker of the Word of the Day in the row beside the corner, never over it', async () => {
    await render(
      inEdition(
        <CardHead
          card={{ ...word, wordOfTheDay: { year: 2026, month: 11, day: 5 } }}
          corner={tiles}
        />,
      ),
    );

    const row = screen.getByTestId('word-kicker-row');
    expect(within(row).getByTestId('word-of-the-day-kicker')).toBeTruthy();
    expect(within(row).queryByTestId('word-lemma')).toBeNull();
  });

  it("says a Word card's place in its Category's Feed, level with the corner tiles' middle", async () => {
    const kicker = 'CATEGORY · EMOTIONS · 2 OF 4';
    await render(inEdition(<CardHead card={word} kicker={kicker} corner={tiles} />));

    const shown = within(screen.getByTestId('word-kicker-row')).getByTestId('word-card-kicker');
    expect(shown).toHaveTextContent(kicker);
    expect(StyleSheet.flatten(shown.props['style'])).toMatchObject({
      transform: [{ translateY: tightLineDrop('cardKicker') }],
    });
  });

  it.each([
    ['correction', cards.correction],
    ['idiom', cards.idiom],
  ] as const)(
    "says the %s card's place in a Curated Collection's Feed over its own kicker row",
    async (kind, card) => {
      const kicker = 'COLLECTION · PICKS · 3 OF 5';
      await render(inEdition(<CardHead card={card} kicker={kicker} corner={tiles} />));

      expect(screen.getByTestId(`${kind}-card-kicker`)).toHaveTextContent(kicker);
      expect(
        within(screen.getByTestId(`${kind}-kicker-row`)).queryByTestId(`${kind}-card-kicker`),
      ).toBeNull();
    },
  );

  it('leaves the kicker out of a Word card with none', async () => {
    await render(inEdition(<CardHead card={word} />));

    expect(screen.getByTestId('word-lemma')).toHaveTextContent('Lemma');
    expect(screen.queryByTestId('word-card-kicker')).toBeNull();
  });
});

describe("the head of an Entry in Entry details' panel", () => {
  it.each(['Beat', 'to beat the bushes all day long in the rain'])(
    'starts «%s» at 24, whatever its length, on two lines that end in an ellipsis',
    async (expression) => {
      await render(
        inEdition(<PanelHead card={{ ...cards.idiom, model: { ...idiom, expression } }} />),
      );

      const title = screen.getByTestId('entry-panel-title');
      expect(title).toHaveStyle({ fontSize: 24 });
      expect(title.props).toMatchObject({
        numberOfLines: expression.includes(' ') ? 2 : 1,
        adjustsFontSizeToFit: true,
        minimumFontScale: 0.7,
        ellipsizeMode: 'tail',
      });
    },
  );

  it('grows by the in-app text size, never to the main card’s size', async () => {
    await render(inEdition(<PanelHead card={cards.idiom} />, 'larger'));

    expect(screen.getByTestId('entry-panel-title')).toHaveStyle({ fontSize: 24 * (51 / 44) });
  });

  it.each([
    [cards.idiom, 'to beat the bushes, idiom', 'Idiom'],
    [cards.synonymRow, 'walk, synonym row: stroll, limp', 'Synonyms'],
    [cards.tip, 'Tip: What time is it?', 'Tip'],
  ] as const)(
    'reads the headline as a header naming its kind, and names the kind under it, hidden from VoiceOver',
    async (card, heading, kind) => {
      await render(inEdition(<PanelHead card={card} />));

      expect(screen.getByRole('header', { name: heading })).toBeTruthy();
      expect(screen.queryByTestId('idiom-rule')).toBeNull();
      expect(
        screen.getByTestId('entry-panel-kind', { includeHiddenElements: true }),
      ).toHaveTextContent(kind);
      expect(screen.queryByTestId('entry-panel-kind')).toBeNull();
    },
  );

  it('heads a Correction with its struck form and its kind, which VoiceOver reads', async () => {
    await render(inEdition(<PanelHead card={cards.correction} />));

    expect(screen.getByTestId('correction-non-standard')).toHaveProp(
      'accessibilityLabel',
      'People say, calque: take part',
    );
    expect(screen.getByTestId('entry-panel-kind')).toHaveTextContent('Correction');
  });

  it('heads a Word with its Lemma and the badge of the Word of the Day, with no plate', async () => {
    await render(
      inEdition(<PanelHead card={{ ...word, wordOfTheDay: { year: 2026, month: 11, day: 5 } }} />),
    );

    expect(screen.getByTestId('word-of-the-day-badge')).toBeTruthy();
    expect(screen.getByTestId('word-lemma')).toHaveTextContent('Lemma');
    expect(screen.queryByTestId('word-kicker-row')).toBeNull();
  });
});
