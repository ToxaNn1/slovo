import type { EntryRowModel } from '@slovo/core';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
  type HostInstance,
} from 'react-native';

import { Button } from '../primitives/Button';
import { useFeedPage } from '../primitives/FeedPage';
import { Icon, type IconName } from '../primitives/Icon';
import { RowChevron } from '../primitives/RowChevron';
import { useToastBackFootRef } from '../primitives/UndoToast';
import { PagerScrollView } from '../primitives/VerticalPager';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fill, useEdition } from '../providers/EditionProvider';
import { useCompactLayout, useLemmaSize } from '../providers/FontSizeProvider';
import { useTapped } from '../providers/TapsProvider';
import { useTokens } from '../providers/TokensProvider';
import { useTextScale } from '../text-scale';
import {
  cardBack,
  cardTurn,
  compactCardPadding,
  entryCardFrame,
  minTouchTarget,
  pressedFade,
  roleTextSize,
  space,
  STACK_AT_FONT_SCALE,
  typeStyle,
} from '../tokens';
import { capitalised } from './capitalised';
import { TitleRule } from './EntryCardHead';
import { entryRowSubtitle } from './entry-row-text';

/** A paragraph of a Card back: how strong it stands and its text, a part of it in bold if need be. */
export interface CardBackText {
  readonly look: 'body' | 'strong' | 'quiet' | 'meaning';
  readonly text: string | readonly { readonly text: string; readonly bold?: boolean }[];
}

/** A button at the foot of a Card back; the first is the main one. */
export interface CardBackButton {
  readonly label: string;
  /** Every label it may take, when a tap changes it, so the row keeps one size through the change. */
  readonly labels?: readonly string[];
  readonly accessibilityLabel?: string;
  readonly icon?: IconName | undefined;
  readonly onPress: () => void;
  readonly testID: string;
}

/**
 * A Card back: what a Word Chip means, in the frame of the Word's card seen
 * from behind, its red shadow on the left. «‹ {word}» turns the card back; the
 * title is a header VoiceOver goes to once the card is turned, and turns the
 * Feed's page from. What does not fit scrolls inside the card, between the way
 * back and the buttons. The app gives it its texts and data.
 */
export function WordChipBack({
  word,
  kind,
  title,
  picture,
  texts,
  words,
  buttons = [],
  onBack,
}: {
  /** The card's Word, which the way back is named for. */
  word: string;
  /** What the chip is, in the corner, e.g. «Категорія». */
  kind: string;
  title: string;
  /** The Category's picture, which stands beside the first text. */
  picture?: ReactNode;
  texts: readonly CardBackText[];
  /** Up to 3 Words like the card's, with the heading over them. */
  words?:
    | {
        readonly heading?: string;
        readonly rows: readonly EntryRowModel[];
        readonly onOpen: ((wordId: string) => void) | undefined;
      }
    | undefined;
  buttons?: readonly CardBackButton[];
  onBack: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const lemmaSize = useLemmaSize();
  const padding = useCompactLayout() ? compactCardPadding : 1;
  const stacked = useTextScale() > STACK_AT_FONT_SCALE;
  const { turnActions } = useFeedPage();
  const heading = useRef<HostInstance>(null);
  const footRef = useToastBackFootRef();
  // VoiceOver finds the heading once the card is turned: before, this side is out of its reach.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (heading.current !== null)
        AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
    }, cardTurn.duration);
    return () => {
      clearTimeout(timer);
    };
  }, []);
  const [first, ...rest] = texts;
  // Neighbours shrink together: each on its own left two sizes side by side (release pass 29.12).
  const sharedLabels =
    buttons.length > 1 ? buttons.flatMap(({ label, labels = [label] }) => labels) : undefined;
  return (
    <View
      testID="word-chip-back"
      style={[
        styles.card,
        {
          borderColor: colors.ink,
          backgroundColor: colors.surface,
          boxShadow: [
            {
              offsetX: -entryCardFrame.shadow,
              offsetY: entryCardFrame.shadow,
              blurRadius: 0,
              color: colors.accent,
            },
          ],
          paddingTop: entryCardFrame.padding.top * padding,
          paddingHorizontal: entryCardFrame.padding.side * padding,
          paddingBottom: entryCardFrame.padding.bottom * padding,
          gap: entryCardFrame.gap * padding,
        },
      ]}
    >
      <WayBack word={word} kind={kind} onBack={onBack} />
      <View style={styles.middle}>
        <PagerScrollView testID="word-chip-back-scroll" contentContainerStyle={styles.content}>
          <View
            ref={heading}
            accessible
            accessibilityRole="header"
            accessibilityLabel={title}
            {...voice}
            {...turnActions}
            style={styles.title}
          >
            <WholeWordsText
              {...roleTextSize('heroWord')}
              text={title}
              size={lemmaSize}
              typeRole="heroWord"
              testID="word-chip-back-title"
              lines={2}
              stepped
              style={[typeStyle('heroWord', tokens), { color: colors.ink }]}
            />
            <TitleRule testID="word-chip-back-rule" />
          </View>
          {picture === undefined ? (
            first !== undefined && <BackText {...first} />
          ) : (
            <View style={stacked ? styles.pictureOver : styles.pictureBeside}>
              <View style={[styles.picture, { backgroundColor: colors.surfaceSunken }]}>
                {picture}
              </View>
              {first !== undefined && (
                <View style={stacked ? undefined : styles.beside}>
                  <BackText {...first} />
                </View>
              )}
            </View>
          )}
          {rest.length > 0 && (
            <View style={styles.texts}>
              {rest.map((text, index) => (
                <BackText key={index} {...text} />
              ))}
            </View>
          )}
          {words !== undefined && words.rows.length > 0 && (
            <View testID="word-chip-back-words">
              {words.heading !== undefined && (
                <Text
                  {...roleTextSize('sectionTextStrong')}
                  accessibilityRole="header"
                  {...voice}
                  style={[
                    typeStyle('sectionTextStrong', tokens),
                    styles.wordsHeading,
                    { color: colors.muted },
                  ]}
                >
                  {words.heading}
                </Text>
              )}
              {words.rows.map((row) => (
                <WordRow key={row.entryId} row={row} onOpen={words.onOpen} />
              ))}
            </View>
          )}
        </PagerScrollView>
      </View>
      {buttons.length > 0 && (
        <View
          ref={footRef}
          testID="word-chip-back-buttons"
          style={stacked ? styles.buttonsStacked : styles.buttons}
        >
          {buttons.map(({ label, accessibilityLabel = label, icon, onPress, testID }, index) => (
            <View key={testID} style={stacked ? undefined : styles.button}>
              <Button
                size="small"
                variant={index === 0 ? 'inverse' : 'neutral'}
                oneLine
                sharedLabels={sharedLabels}
                label={label}
                accessibilityLabel={accessibilityLabel}
                icon={icon}
                onPress={onPress}
                testID={testID}
              />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/** «‹ {word}», the way back to the front, and what the chip is on the right, under it where both don't fit. */
function WayBack({ word, kind, onBack }: { word: string; kind: string; onBack: () => void }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const back = useTapped('word-chip-back-front', onBack);
  const name = capitalised(word, voice.accessibilityLanguage);
  return (
    <View style={styles.top}>
      <Pressable
        testID="word-chip-back-front"
        accessibilityRole="button"
        accessibilityLabel={fill(strings.wordCard.chips.back, { word: name })}
        {...voice}
        onPress={back}
        style={({ pressed }) => [styles.wayBack, pressed && styles.pressed]}
      >
        <Icon name="back" size={cardBack.wayBack} color={colors.ink} />
        <Text
          {...roleTextSize('sectionTextStrong')}
          style={[typeStyle('sectionTextStrong', tokens), styles.shrinks, { color: colors.ink }]}
        >
          {name}
        </Text>
      </Pressable>
      <Text
        {...roleTextSize('cardPartOfSpeech')}
        {...voice}
        style={[typeStyle('cardPartOfSpeech', tokens), styles.shrinks, { color: colors.muted }]}
      >
        {kind}
      </Text>
    </View>
  );
}

const textRole = {
  body: 'sectionText',
  strong: 'sectionTextStrong',
  quiet: 'sectionText',
  meaning: 'example',
} as const;

function BackText({ look, text }: CardBackText) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const role = textRole[look];
  return (
    <Text
      {...roleTextSize(role)}
      {...voice}
      style={[typeStyle(role, tokens), { color: look === 'quiet' ? colors.muted : colors.ink }]}
    >
      {typeof text === 'string'
        ? text
        : text.map((part, index) => (
            <Text
              key={index}
              {...roleTextSize(role)}
              style={part.bold === true && typeStyle('sectionTextStrong', tokens)}
            >
              {part.text}
            </Text>
          ))}
    </Text>
  );
}

/** A Word like the card's: its Lemma over its meaning; a tap opens it where the card's links open Words. */
function WordRow({
  row,
  onOpen,
}: {
  row: EntryRowModel;
  onOpen: ((wordId: string) => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const testID = `word-chip-back-word-${row.entryId}`;
  const open = useTapped(testID, () => {
    onOpen?.(row.entryId);
  });
  const subtitle = entryRowSubtitle(strings.correctionCard, row);
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onOpen === undefined ? 'text' : 'button'}
      accessibilityLabel={`${row.title}, ${subtitle}`}
      {...voice}
      disabled={onOpen === undefined}
      onPress={open}
      style={({ pressed }) => [
        styles.row,
        { borderTopColor: colors.line },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.beside}>
        <WholeWordsText
          {...roleTextSize('listWord')}
          text={capitalised(row.title, voice.accessibilityLanguage)}
          typeRole="listWord"
          style={[typeStyle('listWord', tokens), { color: colors.ink }]}
        />
        <Text
          {...roleTextSize('rowSub')}
          style={[typeStyle('rowSub', tokens), { color: colors.muted }]}
        >
          {subtitle}
        </Text>
      </View>
      {onOpen !== undefined && <RowChevron tone="ink" />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The front keeps room on the right for its shadow; seen from behind it is on the left.
  card: {
    flex: 1,
    borderWidth: entryCardFrame.outline,
    borderRadius: entryCardFrame.radius,
    marginLeft: entryCardFrame.shadow,
    marginBottom: entryCardFrame.shadow,
  },
  top: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: space[3],
  },
  wayBack: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTouchTarget,
    flexShrink: 1,
    gap: space[2],
  },
  shrinks: { flexShrink: 1 },
  pressed: { opacity: pressedFade },
  middle: { flex: 1, minHeight: 0 },
  content: { gap: space[4] },
  title: { gap: space[2] },
  texts: { gap: space[1] },
  pictureBeside: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  pictureOver: { gap: space[3] },
  picture: {
    width: cardBack.picture.width,
    height: cardBack.picture.height,
    borderRadius: cardBack.picture.radius,
    overflow: 'hidden',
  },
  beside: { flex: 1, minWidth: 0, gap: cardBack.row.gap },
  wordsHeading: { paddingBottom: space[2] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: cardBack.row.minHeight,
    paddingVertical: cardBack.row.paddingVertical,
    gap: space[3],
    borderTopWidth: 1,
  },
  buttons: { flexDirection: 'row', gap: space[2] },
  buttonsStacked: { gap: space[2] },
  button: { flex: 1 },
});
