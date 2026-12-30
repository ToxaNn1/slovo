import type { OwnWordPlace } from '@slovo/core';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { WholeWordsText } from '../primitives/WholeWordsText';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { ownWordPlaces, placePicture, roleTextSize, typeStyle, withAlpha } from '../tokens';

/** The most lines of the word on its tile, and the least share of its size it shrinks to for them. */
const WORD_LINES = 2;
const WORD_LEAST = 0.8;

/**
 * How an Own Word looks in a place (boards QdA): among the Feed's cards, over
 * a Home Screen's icons, on a locked phone at the `clock`'s time, or among the
 * tiles of «Пари», which the boards leave out. While the place is off an empty
 * dashed place stands where the word would. A picture: VoiceOver skips it.
 */
export function PlacePicture({
  place,
  word,
  clock,
  testID,
}: {
  place: OwnWordPlace;
  /** The word on its tile; nothing while the place is off. */
  word: string | undefined;
  clock: string;
  testID?: string | undefined;
}) {
  const { colors, colorScheme } = useTokens();
  const size = placePicture[useCompactLayout() ? 'compact' : 'regular'];
  // The dark Theme's sunken surface is darker than the tiles on it, so its picture stands on a lighter ground.
  const ground =
    colorScheme === 'light'
      ? colors.surfaceSunken
      : withAlpha(colors.ink, placePicture.darkGroundAlpha);
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.picture, { width: size.width, height: size.height, backgroundColor: ground }]}
    >
      <Around place={place} clock={clock} />
      <OwnTile frame={size[place].own} word={word} />
    </View>
  );
}

/** The word on its filled tile, or the dashed place it would take. */
function OwnTile({ frame, word }: { frame: ViewStyle; word: string | undefined }) {
  const tokens = useTokens();
  const { colors } = tokens;
  if (word === undefined) {
    return <View style={[styles.own, styles.dashed, frame, { borderColor: colors.muted }]} />;
  }
  const edge = String(placePicture.own.edge);
  return (
    <View
      style={[
        styles.own,
        frame,
        { backgroundColor: colors.ink, boxShadow: `${edge}px ${edge}px 0 ${colors.accent}` },
      ]}
    >
      <WholeWordsText
        {...roleTextSize('placePictureWord')}
        text={word}
        typeRole="placePictureWord"
        lines={WORD_LINES}
        leastScale={WORD_LEAST}
        style={[typeStyle('placePictureWord', tokens), { color: colors.background }]}
      />
    </View>
  );
}

/** What stands around the word in the place. */
function Around({ place, clock }: { place: OwnWordPlace; clock: string }): ReactNode {
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const compact = useCompactLayout();
  const size = placePicture[compact ? 'compact' : 'regular'];
  const block = { backgroundColor: colors.tile };
  const bar = { backgroundColor: withAlpha(colors.ink, ownWordPlaces.barAlpha[colorScheme]) };
  switch (place) {
    case 'feed': {
      const { blockTops, blockHeight, barWidth, thinBarWidth } = size.feed;
      return blockTops.map((top) => (
        <View key={top} style={[styles.card, block, { top, height: blockHeight }]}>
          <View style={[styles.bar, bar, { width: barWidth }]} />
          <View style={[styles.bar, styles.thinBar, bar, { width: thinBarWidth }]} />
        </View>
      ));
    }
    case 'games': {
      const { tileTops, tileLefts, tile } = size.games;
      return tileTops.flatMap((top) =>
        tileLefts.map((left) => (
          <View
            key={`${String(top)}-${String(left)}`}
            style={[styles.tile, block, tile, { top, left }]}
          />
        )),
      );
    }
    case 'widget':
      return size.widget.iconLefts.map((left) => (
        <View key={left} style={[styles.placed, block, size.widget.icon, { left }]} />
      ));
    case 'notifications': {
      const role = compact ? 'placePictureClockCompact' : 'placePictureClock';
      return (
        <>
          <Text
            {...roleTextSize(role)}
            style={[
              typeStyle(role, tokens),
              styles.clock,
              { color: colors.ink, top: size.notifications.clockTop },
            ]}
          >
            {clock}
          </Text>
          <View style={[styles.placed, styles.homeBar, bar, size.notifications.homeBar]} />
        </>
      );
    }
  }
}

const styles = StyleSheet.create({
  picture: { borderRadius: placePicture.radius, overflow: 'hidden' },
  placed: { position: 'absolute' },
  own: {
    position: 'absolute',
    justifyContent: 'center',
    paddingLeft: placePicture.own.paddingLeft,
    paddingRight: placePicture.own.paddingRight,
  },
  dashed: { borderWidth: placePicture.own.dash, borderStyle: 'dashed' },
  card: {
    position: 'absolute',
    left: placePicture.block.left,
    right: placePicture.block.right,
    borderRadius: placePicture.block.radius,
    paddingTop: placePicture.block.left,
    paddingLeft: placePicture.bar.left - placePicture.block.left,
    gap: placePicture.bar.thinHeight,
  },
  tile: { position: 'absolute', borderRadius: placePicture.block.radius },
  bar: { height: placePicture.bar.height, borderRadius: placePicture.bar.radius },
  thinBar: { height: placePicture.bar.thinHeight },
  clock: { position: 'absolute', left: 0, right: 0, textAlign: 'center' },
  homeBar: { height: placePicture.bar.thinHeight, borderRadius: placePicture.bar.radius },
});
