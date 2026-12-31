'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Icon } from '../primitives/Icon';
import { Wedge } from '../primitives/Wedge';
import { useWholeBlock } from '../primitives/WholeLines';
import { useEdition } from '../providers/EditionProvider';
import { useTapped } from '../providers/TapsProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  calmLook,
  linkChip,
  minTouchTarget,
  pressedFade,
  roleTextSize,
  typeStyle,
  wedges,
  withAlpha,
  wordChip,
  wordChipSignal,
} from '../tokens';
import type { WordChip, WordChipsOnCard } from './word-chips';
import { isAbsent, useWordChip } from './WordChipTile';

/** A word of the line: a Word Chip, or with no `chip` plain text, as an antonym. */
export interface ChipLineWord {
  readonly testID: string;
  readonly text: string;
  /** What VoiceOver reads, where the line shortens it. */
  readonly label: string;
  readonly chip?: { readonly chip: WordChip; readonly chips: WordChipsOnCard } | undefined;
}

/**
 * The Word Chips over a Feed Background (`useCalmLook`): one quiet line of text
 * with « · » between the words, which wraps, and no plates. One chevron after
 * the last chip says they answer a tap, and a Synonym SLOVO has no Word for keeps
 * its plus. Each word is as tall as a touch target and takes the taps of the
 * room up to the next one. A dot shows only between two words of one line,
 * `<testID>-dot`, never at a line's end.
 */
export function WordChipLine({
  words,
  look,
}: {
  words: readonly ChipLineWord[];
  /** The `caption` under a Lemma, or the `words` of a tab. */
  look: Look;
}) {
  /** How far down the line each word was drawn, by its key. */
  const [tops, setTops] = useState<Readonly<Record<string, number>>>({});
  const keys = words.map(({ testID }, index) => `${String(index)}-${testID}`);
  const marked = words.findLastIndex(({ chip }) => chip !== undefined && !isAbsent(chip.chip));
  return (
    <View style={styles.line}>
      {words.map((word, index) => {
        const key = keys[index] ?? '';
        const next = keys[index + 1];
        return (
          <LineWord
            key={key}
            word={word}
            look={look}
            chevron={index === marked}
            dot={next === undefined ? 'none' : tops[key] === tops[next] ? 'shown' : 'hidden'}
            onTop={(top) => {
              setTops((now) => (now[key] === top ? now : { ...now, [key]: top }));
            }}
          />
        );
      })}
    </View>
  );
}

type Look = 'caption' | 'words';
type Dot = 'none' | 'shown' | 'hidden';

/** One word, shown whole or not at all where its tab is clamped. */
function LineWord({
  word: { testID, text, label, chip },
  look,
  chevron,
  dot,
  onTop,
}: {
  word: ChipLineWord;
  look: Look;
  chevron: boolean;
  dot: Dot;
  onTop: (top: number) => void;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const block = useWholeBlock();
  const role = look === 'caption' ? 'cardPartOfSpeech' : 'linkChip';
  const color = look === 'caption' ? tokens.colors.muted : tokens.colors.ink;
  const drawn = (
    <Text {...roleTextSize(role)} style={[typeStyle(role, tokens), styles.text, { color }]}>
      {text}
    </Text>
  );
  const after = dot !== 'none' && (
    <View testID={`${testID}-dot`} style={[styles.dot, { opacity: dot === 'shown' ? 1 : 0 }]}>
      <Text {...roleTextSize(role)} style={[typeStyle(role, tokens), { color }]}>
        ·
      </Text>
    </View>
  );
  return (
    <View
      ref={block.ref}
      testID={`${testID}-word`}
      onLayout={(event) => {
        block.onLayout(event);
        onTop(event.nativeEvent.layout.y);
      }}
      style={styles.word}
    >
      {chip === undefined ? (
        <View
          testID={testID}
          accessible
          accessibilityLabel={label}
          {...voice}
          style={styles.target}
        >
          {drawn}
          {after}
        </View>
      ) : (
        <LineChip
          {...chip}
          look={look}
          testID={testID}
          label={label}
          color={color}
          chevron={chevron}
          after={after}
        >
          {drawn}
        </LineChip>
      )}
    </View>
  );
}

/** A word of the line that turns the card. */
function LineChip({
  chip,
  chips,
  look,
  testID,
  label,
  color,
  chevron,
  after,
  children,
}: {
  chip: WordChip;
  chips: WordChipsOnCard;
  look: Look;
  testID: string;
  label: string;
  color: string;
  chevron: boolean;
  after: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTokens();
  const { strings, voice } = useEdition();
  const { hop, glow, onPress } = useWordChip(chip, chips);
  const tap = useTapped(testID, onPress);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={strings.wordCard.chips.hint}
      {...voice}
      onPress={tap}
      style={({ pressed }) => [styles.target, { opacity: pressed ? pressedFade : 1 }]}
    >
      <Animated.View style={[styles.chip, hop]}>
        {children}
        {isAbsent(chip) ? (
          <Icon name="plus" size={wordChip.plus} color={color} />
        ) : (
          chevron && (
            <Wedge
              points={wedges.chevron}
              color={color}
              width={wordChip.chevron.width}
              height={wordChip.chevron.height}
            />
          )
        )}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.glow,
            look === 'words' && styles.glowInTab,
            {
              borderColor: colors.accent,
              backgroundColor: withAlpha(colors.accent, wordChipSignal.glow.ground),
            },
            glow,
          ]}
        />
      </Animated.View>
      {after}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // From the top, so the words of one line share it.
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  word: { maxWidth: '100%', flexShrink: 1 },
  target: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
  },
  chip: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: wordChip.inner },
  text: { flexShrink: 1 },
  // A word shorter than a touch target gives the room left to its dot.
  dot: { minWidth: calmLook.dot, flexGrow: 1, alignItems: 'center' },
  glow: {
    position: 'absolute',
    top: -calmLook.glow.vertical,
    right: -calmLook.glow.horizontal,
    bottom: -calmLook.glow.vertical,
    left: -calmLook.glow.horizontal,
    borderWidth: wordChipSignal.glow.edge,
    borderRadius: linkChip.radius,
  },
  // A tab cuts what reaches past its left edge.
  glowInTab: { left: 0 },
});
