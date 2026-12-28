'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect } from 'react';
import { StyleSheet, Text } from 'react-native';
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
 * Synonym SLOVO has no Word for is flat, dashed and carries a plus. On the red
 * ground it is cream in both Themes. The tile is lower than a touch target,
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
  const light = useSchemeColors('light');
  const onAccent = useOnAccent();
  const colors = onAccent ? light : tokens.colors;
  const absent = chip.kind === 'synonym' && chip.wordId === undefined;
  const role = chip.kind === 'synonym' ? 'linkChip' : 'cardPartOfSpeech';
  const { join, signalled, open } = chips;
  const key = chipKey(chip);
  // A chip is told from another by its key: the card builds the same chip anew on each draw.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  useEffect(() => join(chip), [join, key]);
  const signal = signalled?.key === key ? signalled.signal : undefined;
  const { hop, glow } = useSignal(signal);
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
        onPress={(event) => {
          open(chip, typeof event.currentTarget === 'number' ? undefined : event.currentTarget);
        }}
        faceStyle={[
          styles.face,
          absent
            ? [styles.dashed, { borderColor: colors.muted }]
            : { borderColor: withAlpha(colors.ink, wordChip.lineAlpha) },
        ]}
      >
        <Text
          {...roleTextSize(role)}
          style={[typeStyle(role, tokens), styles.text, { color: colors.ink }]}
        >
          {text}
        </Text>
        {absent ? (
          <Icon name="plus" size={wordChip.plus} color={colors.ink} />
        ) : (
          <Wedge
            points={wedges.chevron}
            color={colors.ink}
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
            borderColor: onAccent ? colors.ink : colors.accent,
            backgroundColor: withAlpha(colors.accent, wordChipSignal.glow.ground),
          },
          glow,
        ]}
      />
    </Animated.View>
  );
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
