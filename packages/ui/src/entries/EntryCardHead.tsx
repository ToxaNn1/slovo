import {
  partOfSpeechText,
  registerText,
  STRESS_MARK,
  stressLabel,
  withoutStress,
  type AnyEntryCard,
  type WordCardModel,
} from '@slovo/core';
import type { EditionStrings } from '@slovo/contracts';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { LabelChip } from '../primitives/LabelChip';
import { useFeedPage } from '../primitives/FeedPage';
import { Wedge } from '../primitives/Wedge';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fill, useEdition } from '../providers/EditionProvider';
import { useTitleFactor, type TextSize } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import {
  entryCardFrame,
  panelHeadline,
  roleTextSize,
  space,
  titleSize,
  typeStyle,
  wedges,
  wordLineHeight,
  type TypeRole,
} from '../tokens';
import { useCalmLook } from './calm-look';
import { capitalised } from './capitalised';
import { useCardFeatures } from './card-features';
import { CategoryChip } from './CategoryChip';
import { CorrectionStruckForm } from './CorrectionCard';
import { CardKicker, EntryKicker } from './EntryKicker';
import { KickerRow, ReviewKickerRows } from './KickerRow';
import { useStressColor } from './card-surface';
import { useOnAccent } from './on-accent';
import { ReviewLabel } from './ReviewLabel';
import { RevealDetail, useFlyingText } from './reveal';
import { useWordChips } from './word-chips';
import { WordChipLine } from './WordChipLine';
import { WordChipTile, wordChipRow } from './WordChipTile';
import { WordOfTheDayBadge, WordOfTheDayKicker } from './WordOfTheDayBadge';

/**
 * The head of an Entry card, the same for all five kinds in the one frame:
 * on the card (`look="card"`), the kicker row with the kind plate beside the
 * corner tiles (which drops whole under them when it does not fit), the
 * title VoiceOver reads as a header and turns the page from, at its step of
 * the cards' one title scale, and the slanted red rule under it; a
 * Correction's struck form, a Word's Lemma with its grammar line. In Entry
 * details' panel (`look="panel"`) the same Entry is headed in the key ink
 * at `panelHeadline`'s size, as a Word's Lemma and part of speech stand there
 * (owner 15.11), with the name of its kind under it. The kind's body follows
 * the head and draws only its tabs.
 */
export function EntryCardHead(props: EntryCardHeadProps) {
  return props.look === 'card' ? <OnCard {...props} /> : <InPanel {...props} />;
}

export type EntryCardHeadProps =
  | {
      look: 'card';
      card: AnyEntryCard;
      /** The Lemma's size at the user's font size; every title takes its step from it. */
      lemmaSize: TextSize;
      /** Self-check: a Word's register chips, a Correction's type and a row's members wait. */
      concealed: boolean;
      /** The corner actions, set in one row beside the card's kind plate. */
      corner: ReactNode | undefined;
      /** The card's place in a Category's or a Collection's Feed, over its kind plate. */
      kicker: string | undefined;
    }
  | {
      look: 'panel';
      card: AnyEntryCard;
      /** The Lemma's size at the user's font size, which a Word's Lemma takes. */
      lemmaSize: TextSize;
    };

/** The text an Entry is headed by: the giant letter of Entry details' panel is its first. */
export function headlineOf(card: AnyEntryCard): string {
  switch (card.kind) {
    case 'word':
      return card.model.lemma;
    case 'correction':
      return card.model.nonStandardForm;
    case 'idiom':
      return card.model.expression;
    case 'synonymRow':
      return card.model.dominant.text;
    case 'tip':
      return card.model.title;
  }
}

/** An Entry whose head is a kind plate over a titled header: an Idiom, a Synonym Row or a Tip. */
type TitledCard = Extract<AnyEntryCard, { kind: 'idiom' | 'synonymRow' | 'tip' }>;

/** An Entry of a kind other than a Word, headed by its kind plate. */
type OtherKindCard = Exclude<AnyEntryCard, { kind: 'word' }>;

/**
 * The kind plate of an Entry of another kind: the Edition's name of its kind,
 * which the panel's headline names under it too, and the plate's test id.
 */
function plateOf(card: OtherKindCard, strings: EditionStrings): { label: string; testID: string } {
  switch (card.kind) {
    case 'correction':
      return { label: strings.correctionCard.title, testID: 'correction-kicker' };
    case 'idiom':
      return { label: strings.idiomCard.idiomTypes[card.model.idiomType], testID: 'idiom-type' };
    case 'synonymRow':
      return { label: strings.synonymRowCard.chip, testID: 'synonym-row-kicker' };
    case 'tip':
      return { label: strings.tipCard.chip, testID: 'tip-kicker' };
  }
}

/** What tells a titled head apart from kind to kind. */
interface Title {
  /** What VoiceOver reads for the header. */
  heading: string;
  role: Extract<TypeRole, 'idiomExpression' | 'synonymDominant' | 'tipTitle'>;
  /** The test ids of the title and its rule. */
  ids: { title: string; rule: string };
  /** The dominant stays on one line with its Stress mark and shrinks rather than wrap (board e8). */
  dominant: boolean;
}

function titleOf(card: TitledCard, strings: EditionStrings, concealed: boolean): Title {
  const spoken = withoutStress(headlineOf(card));
  switch (card.kind) {
    case 'idiom': {
      return {
        heading: fill(strings.idiomCard.heading, {
          expression: spoken,
          type: plateOf(card, strings).label,
        }),
        role: 'idiomExpression',
        ids: { title: 'idiom-expression', rule: 'idiom-rule' },
        dominant: false,
      };
    }
    case 'synonymRow':
      return {
        heading: concealed
          ? fill(strings.synonymRowCard.concealedHeading, { dominant: spoken })
          : fill(strings.synonymRowCard.heading, {
              dominant: spoken,
              members: card.model.members.map(({ text }) => withoutStress(text)).join(', '),
            }),
        role: 'synonymDominant',
        ids: { title: 'synonym-row-dominant', rule: 'synonym-row-rule' },
        dominant: true,
      };
    case 'tip':
      return {
        heading: fill(strings.tipCard.heading, { title: spoken }),
        role: 'tipTitle',
        ids: { title: 'tip-title', rule: 'tip-rule' },
        dominant: false,
      };
  }
}

/** The head on the card: the kicker row, then the title over its rule. */
function OnCard({
  card,
  lemmaSize,
  concealed,
  corner,
  kicker,
}: Extract<EntryCardHeadProps, { look: 'card' }>) {
  const { strings } = useEdition();
  if (card.kind === 'word')
    return (
      <>
        {/* A Word draws its kicker beside its corner. */}
        <TagRow
          card={card}
          corner={corner}
          tag={
            card.wordOfTheDay !== undefined ? (
              <WordOfTheDayKicker day={card.wordOfTheDay} />
            ) : kicker !== undefined ? (
              <CardKicker testID="word-card-kicker" text={kicker} />
            ) : undefined
          }
        />
        <WordHeadline
          card={card.model}
          lemmaSize={lemmaSize}
          concealed={concealed}
          wordOfTheDay={card.wordOfTheDay !== undefined}
          tabbed
        />
      </>
    );
  const plate = plateOf(card, strings);
  return (
    <>
      {/* The other kinds draw it over their own kicker. */}
      {kicker !== undefined && <CardKicker testID={`${card.kind}-card-kicker`} text={kicker} />}
      <TagRow
        card={card}
        corner={corner}
        tag={<EntryKicker testID={plate.testID} label={plate.label} />}
      />
      {card.kind === 'correction' ? (
        <CorrectionStruckForm card={card.model} concealed={concealed} />
      ) : (
        <CardTitle card={card} lemmaSize={lemmaSize} concealed={concealed} />
      )}
    </>
  );
}

/**
 * The card's top row: its `tag`, the kind plate or a Word's kicker, if it has
 * one, beside the corner tiles; on a Review the Review label takes that place,
 * or shares one row with the tag under the tiles.
 */
function TagRow({
  card,
  corner,
  tag,
}: {
  card: AnyEntryCard;
  corner: ReactNode | undefined;
  tag: ReactNode | undefined;
}) {
  if (card.review !== true)
    return (
      <KickerRow testID={`${card.kind}-kicker-row`} corner={corner}>
        {tag}
      </KickerRow>
    );
  const testID = `${card.kind}-review-row`;
  return tag === undefined ? (
    <KickerRow testID={testID} corner={corner}>
      <ReviewLabel />
    </KickerRow>
  ) : (
    <ReviewKickerRows testID={testID} corner={corner} tag={tag}>
      <ReviewLabel />
    </ReviewKickerRows>
  );
}

/**
 * A titled head on the card: the title at its step of the cards' one title
 * scale, stepped down for its widest word, over the slanted red rule, as one
 * header VoiceOver reads in the Edition's language and turns the page from.
 */
function CardTitle({
  card,
  lemmaSize,
  concealed,
}: {
  card: TitledCard;
  lemmaSize: TextSize;
  concealed: boolean;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const stress = useStressColor();
  const { voice, strings } = useEdition();
  // In the Feed, VoiceOver turns to the next or previous card from the title.
  const turnActions = useFeedPage().turnActions;
  // The headline's letters fly in as the card reveals.
  const flying = useFlyingText();
  const title = titleOf(card, strings, concealed);
  const { role } = title;
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={title.heading}
      {...voice}
      {...turnActions}
      style={styles.title}
    >
      <WholeWordsText
        {...roleTextSize(role)}
        flying={flying}
        text={capitalised(headlineOf(card), voice.accessibilityLanguage)}
        size={titleSize(role, lemmaSize)}
        typeRole={role}
        testID={title.ids.title}
        stepped
        lines={title.dominant ? 1 : 3}
        falling={undefined}
        stressed={title.dominant ? { mark: STRESS_MARK, style: { color: stress } } : undefined}
        style={[typeStyle(role, tokens), { color: colors.ink }]}
      />
      <TitleRule testID={title.ids.rule} />
    </View>
  );
}

/** The slanted red rule under a card's title (board XEntry2); none over a Feed Background. */
export function TitleRule({ testID }: { testID: string }) {
  const { colors } = useTokens();
  if (useCalmLook()) return null;
  return (
    <Wedge
      testID={testID}
      points={wedges.slant}
      color={colors.accent}
      width={entryCardFrame.rule.width}
      height={entryCardFrame.rule.height}
    />
  );
}

/** The head in Entry details' panel. */
function InPanel({ card, lemmaSize }: Extract<EntryCardHeadProps, { look: 'panel' }>) {
  if (card.kind === 'word')
    return (
      <>
        {card.wordOfTheDay !== undefined && <WordOfTheDayBadge day={card.wordOfTheDay} />}
        <WordHeadline
          card={card.model}
          lemmaSize={lemmaSize}
          concealed={false}
          wordOfTheDay={false}
          tabbed={false}
        />
      </>
    );
  return <PanelHeadline card={card} />;
}

/**
 * The headline of an Entry of another kind in Entry details' panel: its
 * expression, dominant or title in `onAccent` at `panelHeadline`'s size, on
 * at most two lines, or a Correction's struck form; under it, the name of its
 * kind where a Word names its part of speech.
 */
function PanelHeadline({ card }: { card: OtherKindCard }) {
  const tokens = useTokens();
  const { onAccent } = tokens.colors;
  const fontSize = panelHeadline.size * useTitleFactor();
  const { strings, voice } = useEdition();
  const kind = plateOf(card, strings).label;
  return (
    <View style={styles.panelHeadline} testID="entry-panel-headline">
      {card.kind === 'correction' ? (
        <CorrectionStruckForm card={card.model} concealed={false} />
      ) : (
        <WholeWordsText
          {...roleTextSize('panelHeroWord')}
          text={capitalised(headlineOf(card), voice.accessibilityLanguage)}
          size={{ fontSize, lineHeight: fontSize * wordLineHeight.lemma }}
          typeRole="heroWord"
          testID="entry-panel-title"
          lines={panelHeadline.lines}
          stepped
          ellipsis
          accessibilityRole="header"
          accessibilityLabel={titleOf(card, strings, false).heading}
          {...voice}
          style={[typeStyle('panelHeroWord', tokens), { color: onAccent }]}
        />
      )}
      <Text
        {...roleTextSize('partOfSpeech')}
        testID="entry-panel-kind"
        // The headline names the kind to VoiceOver already.
        accessibilityElementsHidden={card.kind !== 'correction'}
        importantForAccessibility={card.kind === 'correction' ? 'auto' : 'no-hide-descendants'}
        {...voice}
        style={[typeStyle('partOfSpeech', tokens), { color: onAccent }]}
      >
        {capitalised(kind, voice.accessibilityLanguage)}
      </Text>
    </View>
  );
}

/**
 * The Word's headline: the Lemma with its falling Stress, part of speech and
 * register chips, and the Pronunciation button beside them; on the tabbed
 * card (`tabbed`) the Category chip ends the grammar line and the button
 * sits at its right end (board p1). Off the red ground the stressed letter is red over a red rule under the Lemma (board
 * p1); on it (`useOnAccent`) it takes `onAccent` whole, and no rule.
 */
export function WordHeadline({
  card,
  lemmaSize,
  concealed,
  wordOfTheDay,
  tabbed,
}: {
  card: WordCardModel;
  lemmaSize: TextSize;
  /** Self-check: no register chips yet. */
  concealed: boolean;
  /** The Word of the Day's Lemma, which the card's calligraphic font, if any, is set in. */
  wordOfTheDay: boolean;
  /** The tabbed card's headline (board p1). */
  tabbed: boolean;
}) {
  const tokens = useTokens();
  const { fontFamilies } = tokens;
  const { stressFalls, wordOfTheDayFont } = useCardFeatures();
  const onAccent = useOnAccent();
  const stress = useStressColor();
  const colors = onAccent
    ? { ink: tokens.colors.onAccent, muted: tokens.colors.onAccent }
    : tokens.colors;
  const edition = useEdition();
  const { voice, Pronunciation } = edition;
  const strings = edition.strings.wordCard;
  const { turnActions, phase } = useFeedPage();
  const flying = useFlyingText();
  const onScreen = phase !== 'waiting';
  const reduceMotion = useReduceMotionKnown();
  // Until the system answers on Reduce Motion, and while the page is off screen,
  // as when a drag shows it beside the current one, the mark waits unseen above its vowel.
  const falling =
    stressFalls && reduceMotion !== true && card.stressedVowels.length > 0
      ? { mark: STRESS_MARK, playing: onScreen && reduceMotion === false }
      : undefined;
  // The reader's Word Font sets the Word of the Day too; the calligraphic font goes with the Edition's own.
  const lemmaFont =
    wordOfTheDay && typeof fontFamilies.word !== 'object'
      ? (wordOfTheDayFont ?? fontFamilies.word)
      : fontFamilies.word;
  const grammar = (form: 'short' | 'full') => partOfSpeechText(strings, card, form);
  // The tabbed card keeps its Category chip in the grammar line, even under Self-check.
  // Its chips turn the card; the panel then names the Category too, as a chip.
  const chips = useWordChips();
  const category = tabbed || chips !== undefined ? card.categoryName : undefined;
  const calm = useCalmLook();
  const grammarRow = chips === undefined ? styles.grammar : calm ? undefined : wordChipRow;
  const pronunciation =
    Pronunciation === undefined ? null : <Pronunciation lemma={card.lemma} entryId={card.wordId} />;
  const spoken = (text: string) => capitalised(text, voice.accessibilityLanguage);
  const partOfSpeech = {
    testID: 'word-part-of-speech',
    text: spoken(grammar('short')),
    label: grammar('full'),
  };
  const registers = (concealed ? [] : card.registers).map((register) => ({
    register,
    testID: `word-register-${register}`,
    text: spoken(registerText(strings, register, card.region, 'short')),
    label: registerText(strings, register, card.region, 'full'),
  }));
  /** The line's Word Chips, in their order. */
  const wordChips =
    chips === undefined
      ? undefined
      : [
          { ...partOfSpeech, chip: { kind: 'partOfSpeech' as const } },
          ...registers.map(({ register, ...rest }) => ({
            ...rest,
            chip: { kind: 'register' as const, register },
          })),
          ...(category === undefined
            ? []
            : [
                {
                  testID: 'word-category',
                  text: spoken(category),
                  label: fill(strings.category, { category }),
                  chip: { kind: 'category' as const },
                },
              ]),
        ].map(({ chip, ...rest }) => ({ ...rest, chip: { chip, chips } }));
  const grammarLine =
    wordChips === undefined ? (
      <>
        <Text
          {...roleTextSize('cardPartOfSpeech')}
          testID={partOfSpeech.testID}
          accessibilityLabel={partOfSpeech.label}
          {...voice}
          // The card's head is capped at the largest text sizes, so the card keeps room for its definition.
          style={[typeStyle('cardPartOfSpeech', tokens), { color: colors.muted }]}
        >
          {partOfSpeech.text}
        </Text>
        {registers.map(({ register, testID, text, label }) => (
          <LabelChip
            key={register}
            testID={testID}
            text={text}
            accessibilityLabel={label}
            size="tight"
          />
        ))}
        {category !== undefined && <CategoryChip testID="word-category" name={category} />}
      </>
    ) : calm ? (
      <WordChipLine look="caption" words={wordChips} />
    ) : (
      wordChips.map(({ chip, ...rest }) => <WordChipTile key={rest.testID} {...chip} {...rest} />)
    );
  return (
    <View style={styles.header}>
      <View style={styles.headline}>
        <WholeWordsText
          {...roleTextSize('heroWord')}
          flying={flying}
          text={capitalised(card.lemma, voice.accessibilityLanguage)}
          size={lemmaSize}
          typeRole="heroWord"
          testID="word-lemma"
          falling={falling}
          accessibilityRole="header"
          // The voices skip the Stress mark, so VoiceOver also says where it falls.
          accessibilityLabel={stressLabel(strings, card.lemma, card.stressedVowels)}
          {...voice}
          {...turnActions}
          lines={2}
          stressed={onAccent ? undefined : { mark: STRESS_MARK, style: { color: stress } }}
          style={[
            typeStyle('heroWord', { fontFamilies: { ...fontFamilies, word: lemmaFont } }),
            { color: colors.ink },
          ]}
        />
        {!onAccent && <TitleRule testID="word-rule" />}
        <RevealDetail step={0} testID="word-details">
          {tabbed ? (
            <View testID="word-grammar" style={styles.grammarRow}>
              <View style={[grammarRow, styles.grammarLine]}>{grammarLine}</View>
              {pronunciation}
            </View>
          ) : (
            <View testID="word-grammar" style={grammarRow}>
              {grammarLine}
            </View>
          )}
        </RevealDetail>
      </View>
      {tabbed ? null : pronunciation}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { gap: space[2] },
  panelHeadline: { gap: space[2] },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], zIndex: 1 },
  headline: { flex: 1, minWidth: 0, gap: space[2] },
  grammar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  // The tabbed card's grammar line, the Pronunciation button at its right end.
  grammarRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  grammarLine: { flex: 1, minWidth: 0 },
});
