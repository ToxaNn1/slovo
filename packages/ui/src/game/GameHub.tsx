'use no memo';
// Reanimated code: the React Compiler skips this module.

import { sentences } from '@slovo/core';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Defs, Rect } from 'react-native-svg';

import { HalftoneDots } from '../primitives/HalftoneDots';
import { useCascade, type Cascade } from '../primitives/useCascade';
import { Wedge } from '../primitives/Wedge';
import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  disabledOpacity,
  gameHub,
  pressedFade,
  space,
  typeStyle,
  withAlpha,
  roleTextSize,
} from '../tokens';
import { DigitText } from '../primitives/DigitText';

/** How the rows of the hub rise in, one after another. */
const HUB_CASCADE: Cascade = { variant: 'rise', duration: 300, stagger: 50 };

/** The top-right corner a band's slant cuts off, which shows what lies above it. */
const SLANT_CUT = [
  [0, 0],
  [1, 0],
  [1, 1],
] as const;

/**
 * A mode's state on the timeline: chosen (a red node), played with a Best
 * result, not played yet, or unable to start (the same light node, faded).
 */
export type GameHubMark = 'chosen' | 'played' | 'fresh' | 'locked';

/** The Games screen's big title, slanted as the board draws it. */
export function GamesTitle({ children }: { children: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Text
      {...roleTextSize('gamesTitle')}
      {...voice}
      accessibilityRole="header"
      style={[typeStyle('gamesTitle', tokens), styles.slanted, { color: tokens.colors.ink }]}
    >
      {children}
    </Text>
  );
}

/**
 * A group of Game Modes on the hub (board «Таймлайн + клини»): a band whose
 * top is cut by a slant, over the band above it, on the surface or the sunken
 * ground by turns, with the timeline's line running down through the nodes of
 * its rows. Its title, if it has one, stands after the line with a red tag
 * beside it («нове») when given.
 */
export function GameHubBand({
  index,
  title,
  tag,
  children,
  testID,
}: {
  /** The band's place on the hub, from 0: it picks the ground and what shows through the slant. */
  index: number;
  title: string | undefined;
  tag?: string | undefined;
  children: ReactNode;
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const ground = (place: number) => (place % 2 === 0 ? colors.surface : colors.surfaceSunken);
  return (
    <View testID={testID} style={[styles.band, { backgroundColor: ground(index) }]}>
      <View style={styles.slant} pointerEvents="none">
        <Wedge
          points={SLANT_CUT}
          color={index === 0 ? colors.background : ground(index - 1)}
          width="100%"
          height="100%"
        />
      </View>
      <View
        style={[
          styles.timeline,
          { backgroundColor: withAlpha(colors.muted, gameHub.band.lineOpacity) },
        ]}
      />
      {title !== undefined && (
        <View style={styles.bandTitle}>
          <Text
            {...roleTextSize('hubGroupTitle')}
            {...voice}
            accessibilityRole="header"
            style={[typeStyle('hubGroupTitle', tokens), { color: colors.ink }]}
          >
            {title}
          </Text>
          {tag !== undefined && <HubTag text={tag} />}
        </View>
      )}
      {children}
    </View>
  );
}

/** A red slanted tag of the hub, such as «нове» or «Щодня нове». */
export function HubTag({ text }: { text: string }) {
  const tokens = useTokens();
  const keyInk = useSchemeColors('light').ink;
  const { voice } = useEdition();
  return (
    <View style={[styles.tag, { backgroundColor: tokens.colors.accent }]}>
      <Text
        {...roleTextSize('hubTag')}
        {...voice}
        style={[typeStyle('hubTag', tokens), { color: keyInk }]}
      >
        {text}
      </Text>
    </View>
  );
}

/**
 * A Game Mode on the hub's timeline: its glyph in a node, then its name, its
 * line and its note under them (the Best result, «Рекорд: 12 з 15», or why
 * it waits, «Ще розминається»). A tap on the row chooses the mode; the chosen
 * one's node turns red and its row opens into a red card with «ГРАТИ», which
 * starts a Game. The row carries the test ID, its «ГРАТИ» `${testID}-play`.
 * Given its place on the screen, the row rises in after the rows before it;
 * under Reduce Motion it fades in instead. Choosing another mode swaps the
 * card at once: no layout or fade animation, which would move the rows while
 * the bands and their titles jump and draw them over each other.
 */
export function GameHubMode({
  glyph,
  title,
  line,
  note,
  mark,
  play,
  onChoose,
  onPlay,
  rules,
  testID,
  cascadeIndex,
}: {
  /** The few characters in the mode's node, such as «АЯ». */
  glyph: string;
  title: string;
  /** The mode's one line under its name. */
  line: string;
  /** The Best result or why it can't start, under the line; nothing for a mode not played yet. */
  note: string | undefined;
  mark: GameHubMark;
  /** The chosen card's button, «Грати». */
  play: string;
  onChoose: () => void;
  onPlay: () => void;
  /** The «i» on the chosen card, which opens the mode's rules, with what VoiceOver reads for it; none for a mode without rules. */
  rules?: { label: string; onOpen: () => void } | undefined;
  testID?: string;
  /** The row's place among the rows that cascade in; it shows at once without one. */
  cascadeIndex?: number;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const light = useSchemeColors('light');
  const { voice } = useEdition();
  const chosen = mark === 'chosen';
  // One tile for every mode not chosen: its texts tell played, fresh and
  // locked apart, and a locked mode's tile only fades.
  const node = chosen
    ? {
        backgroundColor: colors.accent,
        borderColor: colors.accent,
        shadowColor: colors.accentEdge,
        ink: light.ink,
        depth: gameHub.node.depth,
      }
    : {
        backgroundColor: colors.surface,
        borderColor: withAlpha(colors.muted, gameHub.band.lineOpacity),
        shadowColor: colors.tileEdge,
        ink: colors.ink,
        depth: gameHub.node.plainDepth,
      };
  const row = (
    <Pressable
      testID={testID}
      accessible={!chosen}
      accessibilityRole="button"
      accessibilityLabel={sentences([title, line, note])}
      accessibilityState={{ selected: chosen }}
      {...voice}
      onPress={onChoose}
      style={({ pressed }) => [styles.row, { opacity: pressed && !chosen ? pressedFade : 1 }]}
    >
      <View
        testID={testID === undefined ? undefined : `${testID}-node`}
        style={[
          styles.node,
          {
            backgroundColor: node.backgroundColor,
            borderColor: node.borderColor,
            shadowColor: node.shadowColor,
            shadowOffset: { width: 0, height: node.depth },
            opacity: mark === 'locked' ? disabledOpacity : 1,
          },
        ]}
      >
        <DigitText
          {...roleTextSize('hubNodeGlyph')}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[typeStyle('hubNodeGlyph', tokens), styles.slanted, { color: node.ink }]}
        >
          {glyph}
        </DigitText>
      </View>
      {chosen ? (
        <ChosenCard
          title={title}
          line={line}
          note={note}
          play={play}
          onPlay={onPlay}
          rules={rules}
          testID={testID}
        />
      ) : (
        <View style={styles.texts}>
          <Text
            {...roleTextSize('hubModeName')}
            style={[
              typeStyle('hubModeName', tokens),
              { color: mark === 'locked' ? colors.muted : colors.ink },
            ]}
          >
            {title}
          </Text>
          <Text
            {...roleTextSize('hubModeLine')}
            style={[typeStyle('hubModeLine', tokens), { color: colors.muted }]}
          >
            {line}
          </Text>
          {note !== undefined && (
            <DigitText
              {...roleTextSize('hubModeNote')}
              style={[
                typeStyle('hubModeNote', tokens),
                { color: mark === 'locked' ? colors.muted : colors.ink },
              ]}
            >
              {note}
            </DigitText>
          )}
        </View>
      )}
    </Pressable>
  );
  return cascadeIndex === undefined ? row : <CascadeIn index={cascadeIndex}>{row}</CascadeIn>;
}

/** The chosen mode's red card under its halftone, with its texts, «ГРАТИ» and, given rules, the «i» that opens them. */
function ChosenCard({
  title,
  line,
  note,
  play,
  onPlay,
  rules,
  testID,
}: {
  title: string;
  line: string;
  note: string | undefined;
  play: string;
  onPlay: () => void;
  rules: { label: string; onOpen: () => void } | undefined;
  testID: string | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const light = useSchemeColors('light');
  const { voice } = useEdition();
  const dots = `${testID ?? 'hub'}-dots`;
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.accent, borderBottomColor: colors.accentEdge },
      ]}
    >
      <Svg style={StyleSheet.absoluteFill} accessible={false}>
        <Defs>
          <HalftoneDots id={dots} />
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${dots})`} />
      </Svg>
      <View style={styles.cardHead}>
        <Text
          {...roleTextSize('hubCardName')}
          {...voice}
          style={[
            typeStyle('hubCardName', tokens),
            styles.slanted,
            styles.cardName,
            { color: light.ink },
          ]}
        >
          {title}
        </Text>
        {rules !== undefined && (
          <Pressable
            testID={testID === undefined ? undefined : `${testID}-rules`}
            accessibilityRole="button"
            accessibilityLabel={sentences([rules.label, title])}
            {...voice}
            hitSlop={card.rules.hitSlop}
            onPress={rules.onOpen}
            style={({ pressed }) => [
              styles.rules,
              { borderColor: light.ink, opacity: pressed ? pressedFade : 1 },
            ]}
          >
            <Text
              {...roleTextSize('hubButton')}
              style={[typeStyle('hubButton', tokens), styles.rulesMark, { color: light.ink }]}
            >
              i
            </Text>
          </Pressable>
        )}
      </View>
      <Text
        {...roleTextSize('hubCardLine')}
        {...voice}
        style={[typeStyle('hubCardLine', tokens), { color: light.ink }]}
      >
        {line}
      </Text>
      {note !== undefined && (
        <DigitText
          {...roleTextSize('hubModeNote')}
          style={[typeStyle('hubModeNote', tokens), { color: light.ink }]}
        >
          {note}
        </DigitText>
      )}
      <Pressable
        testID={testID === undefined ? undefined : `${testID}-play`}
        accessibilityRole="button"
        accessibilityLabel={sentences([play, title])}
        {...voice}
        onPress={onPlay}
        style={({ pressed }) => [
          styles.play,
          { backgroundColor: light.ink, opacity: pressed ? pressedFade : 1 },
        ]}
      >
        <Text
          {...roleTextSize('hubButton')}
          style={[typeStyle('hubButton', tokens), { color: light.background }]}
        >
          {play}
        </Text>
      </Pressable>
    </View>
  );
}

/** A hub row rising in at its place in the cascade. */
function CascadeIn({ index, children }: { index: number; children: ReactNode }) {
  const entered = useCascade(index, HUB_CASCADE);
  return <Animated.View style={entered}>{children}</Animated.View>;
}

const { band, node, card } = gameHub;

const styles = StyleSheet.create({
  slanted: { transform: [{ skewX: gameHub.titleSkew }] },
  band: {
    marginTop: -band.overlap,
    paddingTop: band.paddingTop,
    paddingBottom: band.paddingBottom,
    paddingLeft: band.paddingLeft,
    paddingRight: band.paddingRight,
    gap: band.gap,
  },
  timeline: {
    position: 'absolute',
    left: band.lineLeft,
    top: 0,
    bottom: 0,
    width: band.lineWidth,
  },
  slant: { position: 'absolute', top: 0, left: 0, right: 0, height: band.slant },
  bandTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: band.titleGap,
    paddingLeft: band.titleIndent,
  },
  tag: {
    paddingHorizontal: gameHub.tag.paddingHorizontal,
    paddingVertical: gameHub.tag.paddingVertical,
    transform: [{ skewX: gameHub.tag.skew }],
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: gameHub.rowGap },
  node: {
    width: node.side,
    height: node.side,
    borderRadius: node.radius,
    borderWidth: node.ring,
    paddingHorizontal: node.ring * 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  texts: {
    flex: 1,
    minWidth: 0,
    minHeight: node.side,
    justifyContent: 'center',
    gap: gameHub.textsGap,
  },
  card: {
    flex: 1,
    minWidth: 0,
    padding: card.padding,
    borderRadius: card.radius,
    borderBottomWidth: card.depth,
    overflow: 'hidden',
    gap: card.gap,
  },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  cardName: { flex: 1 },
  rules: {
    width: card.rules.side,
    height: card.rules.side,
    borderRadius: card.rules.side / 2,
    borderWidth: card.rules.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The buttons' face sets caps, in which an «i» reads as a bare stroke.
  rulesMark: { textTransform: 'none' },
  play: {
    alignSelf: 'flex-start',
    marginTop: card.button.marginTop,
    minHeight: card.button.height,
    paddingHorizontal: card.button.paddingHorizontal,
    borderRadius: card.button.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
