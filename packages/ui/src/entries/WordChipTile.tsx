'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect } from 'react';
import { StyleSheet, Text, type GestureResponderEvent } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Icon } from '../primitives/Icon';
import { PressedTile } from '../primitives/PressedTile';
import { Wedge } from '../primitives/Wedge';
import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  linkChip,
  offsetShadow,
  roleTextSize,
  typeStyle,
  wedges,
  withAlpha,
  wordChip,
  wordChipSignal,
} from '../tokens';
import { useOnAccent } from './on-accent';
import { chipKey, type ChipSignal, type WordChip, type WordChipsOnCard } from './word-chips';

/**
 * A Word Chip: a raised tile with a chevron that a tap turns the card with. A
 * Synonym SLOVO has no Word for is flat, dashed and carries a plus. On
 * the red ground it is cream in both Themes. The tile is lower than a touch target,
 * which its `hitSlop` makes up for within the gaps between chips.
 */
export function WordChipTile({
  chip,
  chips,
  text,
  label,
  testID,
}: {
  chip: WordChip;
  chips: WordChipsOnCard;
  text: string;
  /** What VoiceOver reads, where a chip shortens it. */
  label: string;
  testID: string;
}) {
  const tokens = useTokens();
  const { strings } = useEdition();
  const { colors } = tokens;
  const onAccent = useOnAccent();
  const keyInk = useSchemeColors('light').ink;
  const ink = onAccent ? keyInk : colors.ink;
  const absent = isAbsent(chip);
  const role = chip.kind === 'synonym' ? 'linkChip' : 'cardPartOfSpeech';
  const { hop, glow, onPress } = useWordChip(chip, chips);
  return (
    <Animated.View style={[styles.chip, hop]}>
      <PressedTile
        testID={testID}
        tone={absent ? 'none' : onAccent ? 'cream' : 'tile'}
        depth="key"
        radius={linkChip.radius}
        accessibilityLabel={label}
        accessibilityHint={strings.wordCard.chips.hint}
        hitSlop={SLOP}
        onPress={onPress}
        faceStyle={[
          styles.face,
          absent
            ? [styles.dashed, { borderColor: colors.muted }]
            : { borderColor: withAlpha(ink, wordChip.lineAlpha) },
        ]}
      >
        <Text
          {...roleTextSize(role)}
          style={[typeStyle(role, tokens), styles.text, { color: ink }]}
        >
          {text}
        </Text>
        {absent ? (
          <Icon name="plus" size={wordChip.plus} color={ink} />
        ) : (
          <Wedge
            points={wedges.chevron}
            color={ink}
            width={wordChip.chevron.width}
            height={wordChip.chevron.height}
          />
        )}
      </PressedTile>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glow,
          {
            borderColor: colors.accent,
            backgroundColor: withAlpha(colors.accent, wordChipSignal.glow.ground),
          },
          glow,
        ]}
      />
    </Animated.View>
  );
}

/** Whether the chip is a Synonym SLOVO has no Word for. */
export function isAbsent(chip: WordChip): boolean {
  return chip.kind === 'synonym' && chip.wordId === undefined;
}

/**
 * What every look of a Word Chip does: counts among the chips drawn, turns the
 * card on a press, and plays the hop or the glow when it is the one signalled.
 */
export function useWordChip(chip: WordChip, { join, signalled, open }: WordChipsOnCard) {
  const key = chipKey(chip);
  // A chip is told from another by its key: the card builds the same chip anew on each draw.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  useEffect(() => join(chip), [join, key]);
  return {
    ...useSignal(signalled?.key === key ? signalled.signal : undefined),
    onPress: ({ currentTarget }: GestureResponderEvent) => {
      open(chip, typeof currentTarget === 'number' ? undefined : currentTarget);
    },
  };
}

/** The chips of one card in a row that wraps, apart enough for their touch targets. */
export const wordChipRow = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    columnGap: wordChip.gap,
    rowGap: wordChip.rowGap,
  },
}).row;

/** Plays the hop or the glow once it is signalled; a signal taken back stops it where it is and lets it go. */
function useSignal(signal: ChipSignal | undefined) {
  const y = useSharedValue(0);
  const light = useSharedValue(0);
  useEffect(() => {
    const { hop, glow, stop } = wordChipSignal;
    if (signal === 'hop')
      y.value = withSequence(
        withTiming(-hop.rise, { duration: hop.up }),
        withSpring(0, hop.landing),
      );
    else y.value = withTiming(0, { duration: stop });
    light.value =
      signal === 'glow'
        ? withSequence(
            ReduceMotion.Never,
            withTiming(1, { duration: glow.in, reduceMotion: ReduceMotion.Never }),
            withTiming(0, { duration: glow.out, reduceMotion: ReduceMotion.Never }),
          )
        : withTiming(0, { duration: stop, reduceMotion: ReduceMotion.Never });
  }, [signal, y, light]);
  return {
    hop: useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] })),
    glow: useAnimatedStyle(() => ({ opacity: light.value })),
  };
}

/** Up to the middle of the gaps between chips, so no two tap areas overlap. */
const SLOP = {
  top: wordChip.rowGap / 2,
  bottom: wordChip.rowGap / 2,
  left: wordChip.gap / 2,
  right: wordChip.gap / 2,
};

const styles = StyleSheet.create({
  chip: { maxWidth: '100%', flexShrink: 1 },
  face: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: wordChip.height,
    paddingHorizontal: wordChip.padding.horizontal,
    paddingVertical: wordChip.padding.vertical,
    borderWidth: 1,
    gap: wordChip.inner,
  },
  dashed: { borderStyle: 'dashed', borderWidth: wordChip.dashed },
  text: { flexShrink: 1 },
  glow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: offsetShadow.key.depth,
    left: 0,
    borderWidth: wordChipSignal.glow.edge,
    borderRadius: linkChip.radius,
  },
});
