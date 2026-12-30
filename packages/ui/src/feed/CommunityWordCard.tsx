'use no memo';
// Reanimated code: the React Compiler skips this module.

import { sentences, withoutStress, type EntryRowModel } from '@slovo/core';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useMascotShown } from '../decor/MascotShown';
import { entryRowSubtitle } from '../entries/entry-row-text';
import { Button } from '../primitives/Button';
import { useFeedPage } from '../primitives/FeedPage';
import { Icon } from '../primitives/Icon';
import { ScrollMoreHint, useScrollMore } from '../primitives/ScrollMoreHint';
import { bezier } from '../primitives/timing';
import { PagerScrollView } from '../primitives/VerticalPager';
import { Wedge } from '../primitives/Wedge';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useDeepAccent, useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import {
  communityWordCard as card,
  motion,
  noticeCard,
  roleTextSize,
  space,
  typeStyle,
  wedges,
  withAlpha,
  type Wedge as WedgePoints,
} from '../tokens';

/**
 * The Community Word («Слово тижня спільноти»), a Feed Notice that fills its
 * page (owner, 28.12): red rays, the card's name, the Entry's title and second
 * line on a cream plate, how many readers saved it last week, «Зберегли 412
 * читачів», or «Вибір читачів» while they are too few to count aloud, the
 * celebrating Mascot `mascot` draws at the width it is given, and the button
 * that opens the Entry, as a tap on the plate does. No text stands on the red
 * itself. The plate grows into place once the page is on screen, and stands
 * still under Reduce Motion. The Mascot gives its room up to a long text
 * first, and one too long for the page scrolls above the button. The card keeps its cream and
 * ink in both Themes; its button follows the Theme, over a dark edge the red ground does not hide.
 */
export function CommunityWordCard({
  row,
  adds,
  mascot,
  onOpen,
}: {
  row: EntryRowModel;
  /** How many readers added the Entry to Favorites last week. */
  adds: number;
  /** The celebrating Mascot at `width`, or nothing while its Feature Switch is off. */
  mascot: (width: number) => ReactNode;
  onOpen: () => void;
}) {
  const { strings, count, voice } = useEdition();
  const tokens = useTokens();
  const { ink, background: cream } = useSchemeColors('light');
  const deep = useDeepAccent();
  const mascotShown = useMascotShown();
  const { turnActions } = useFeedPage();
  const { title, added, chosen, openWord, openEntry } = strings.feedNotices.communityWord;
  const note = adds < card.countFrom ? chosen : count(added, adds);
  const plateStyle = usePlateEntrance();
  const scrollMore = useScrollMore();
  const [room, setRoom] = useState<number>();
  const [named, setNamed] = useState<number>();
  const [plated, setPlated] = useState<number>();
  const mascotWidth =
    !mascotShown || room === undefined || named === undefined || plated === undefined
      ? 0
      : widthIn(room - named - plated - 2 * card.gap);
  return (
    <View
      testID="feed-notice-communityWord"
      style={[styles.card, { backgroundColor: tokens.colors.accent }]}
    >
      <Rays color={withAlpha(deep.ground, card.rays.opacity)} />
      <View style={styles.body}>
        <PagerScrollView
          testID="feed-notice-communityWord-scroll"
          onLayout={(event: LayoutChangeEvent) => {
            scrollMore.onLayout(event);
            setRoom(event.nativeEvent.layout.height);
          }}
          onContentSizeChange={scrollMore.onContentSizeChange}
          onScrolledTo={scrollMore.onScrolledTo}
          contentContainerStyle={[
            styles.content,
            mascotWidth === 0 && styles.noMascot,
            { minHeight: room ?? 0 },
          ]}
        >
          <View
            accessible
            accessibilityLabel={sentences([title, note])}
            {...voice}
            {...turnActions}
            testID="community-word-title"
            onLayout={({ nativeEvent }) => {
              setNamed(nativeEvent.layout.height);
            }}
            style={styles.title}
          >
            <Plate points={wedges.communityTitle} color={ink} />
            <Text
              {...roleTextSize('communityTitle')}
              style={[typeStyle('communityTitle', tokens), styles.centred, { color: cream }]}
            >
              {title}
            </Text>
          </View>
          <Animated.View
            testID="community-word-plate"
            onLayout={({ nativeEvent }) => {
              setPlated(nativeEvent.layout.height);
            }}
            style={[styles.plateAndNote, plateStyle]}
          >
            <EntryPlate row={row} onOpen={onOpen} />
            {/* VoiceOver reads the note with the card's name. */}
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={styles.note}
            >
              <Plate points={wedges.communityPlate} color={ink} />
              <Icon name="favorite" color={tokens.colors.accent} size={card.note.star} />
              <Text
                {...roleTextSize('communityNote')}
                style={[typeStyle('communityNote', tokens), styles.noteText, { color: cream }]}
              >
                {note}
              </Text>
            </View>
          </Animated.View>
          {mascotWidth > 0 && (
            <View testID="community-word-mascot" pointerEvents="none">
              {mascot(mascotWidth)}
            </View>
          )}
        </PagerScrollView>
        <ScrollMoreHint
          more={scrollMore.more}
          color={tokens.colors.accent}
          ink={ink}
          testID="feed-notice-communityWord-more"
        />
      </View>
      <Button
        variant="inverse"
        label={row.kind === 'word' ? openWord : openEntry}
        testID="community-word-button"
        onPress={onOpen}
      />
    </View>
  );
}

/** The cream plate with the Entry's title and second line, a Correction's form struck out. */
function EntryPlate({ row, onOpen }: { row: EntryRowModel; onOpen: () => void }) {
  const { strings, voice } = useEdition();
  const tokens = useTokens();
  const { ink, background: cream } = useSchemeColors('light');
  const deep = useDeepAccent();
  const subtitle = entryRowSubtitle(strings.correctionCard, row);
  const struck = row.kind === 'correction' ? subtitle.indexOf(row.secondLine) : -1;
  const struckEnd = struck + row.secondLine.length;
  return (
    <Pressable
      testID="community-word-open"
      accessibilityRole="button"
      // The voices break a word at the Stress mark, so VoiceOver reads the card without it.
      accessibilityLabel={withoutStress(`${row.title}, ${subtitle}`)}
      {...voice}
      onPress={onOpen}
      style={({ pressed }) => [styles.plate, { opacity: pressed ? 0.9 : 1 }]}
    >
      <Plate points={wedges.communityPlate} color={cream} />
      <WholeWordsText
        {...roleTextSize('communityWord')}
        text={row.title}
        typeRole="communityWord"
        stepped
        lines={4}
        style={[typeStyle('communityWord', tokens), styles.centred, { color: ink }]}
      />
      <Text
        {...roleTextSize('communityDefinition')}
        style={[typeStyle('communityDefinition', tokens), styles.centred, { color: ink }]}
      >
        {struck < 0 ? (
          subtitle
        ) : (
          <>
            {subtitle.slice(0, struck)}
            <Text style={[styles.struck, { textDecorationColor: deep.ground }]}>
              {subtitle.slice(struck, struckEnd)}
            </Text>
            {subtitle.slice(struckEnd)}
          </>
        )}
      </Text>
    </Pressable>
  );
}

/** A slanted plate behind the whole of its parent, the parent's padding included. */
function Plate({ points, color }: { points: WedgePoints; color: string }) {
  return (
    <View testID="community-word-layer" pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Wedge points={points} color={color} {...whole} />
    </View>
  );
}

/** The rays behind the card, from a point a little above its middle to past its edges. */
function Rays({ color }: { color: string }) {
  const { width, height } = card.rays.box;
  return (
    <View testID="community-word-layer" pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg
        {...whole}
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        preserveAspectRatio="xMidYMid slice"
        accessible={false}
      >
        <Path d={RAYS} fill={color} />
      </Svg>
    </View>
  );
}

/** The rays as one path: each as wide as the gap to the next. */
const RAYS = Array.from({ length: card.rays.count }, (_, ray) => {
  const { count, centre, reach } = card.rays;
  const step = Math.PI / count;
  const at = (angle: number) =>
    `${(centre.x + reach * Math.cos(angle)).toFixed(1)},${(centre.y + reach * Math.sin(angle)).toFixed(1)}`;
  return `M${String(centre.x)},${String(centre.y)} L${at(2 * ray * step)} L${at((2 * ray + 1) * step)} Z`;
}).join(' ');

/** The Mascot's figure is this much wider than tall, its rays over it included. */
const MASCOT_ASPECT = 150 / 112;

/** The width the Mascot takes in a room `height` tall, its own padding kept; 0 while it would be too small. */
function widthIn(height: number): number {
  const width = Math.min((height - 2 * space[4]) * MASCOT_ASPECT, card.mascot.width);
  return width < card.mascot.least ? 0 : width;
}

/** The plate growing into place, once, when its page comes on screen; whole and still under Reduce Motion. */
function usePlateEntrance() {
  const reduceMotion = useReduceMotionKnown();
  const onScreen = useFeedPage().phase !== 'waiting';
  const grown = useSharedValue(reduceMotion === true ? 1 : 0);
  useEffect(() => {
    if (reduceMotion === true) grown.value = 1;
    else if (reduceMotion === false && onScreen)
      grown.value = withTiming(1, {
        duration: motion.fly.duration,
        easing: bezier(motion.fly.easing),
        reduceMotion: ReduceMotion.Never,
      });
  }, [reduceMotion, onScreen, grown]);
  return useAnimatedStyle(() => ({
    transform: [{ scale: card.plate.from + (1 - card.plate.from) * grown.value }],
  }));
}

/**
 * A drawing as large as the layer it lies in. The layer has no padding: an
 * absolute child's 100% leaves its parent's padding out, which drew the plates
 * smaller than their text.
 */
const whole = { width: '100%', height: '100%' } as const;

const styles = StyleSheet.create({
  card: {
    flex: 1,
    alignSelf: 'stretch',
    borderRadius: noticeCard.radius,
    overflow: 'hidden',
    paddingTop: card.padding.top,
    paddingBottom: card.padding.bottom,
    paddingHorizontal: card.padding.horizontal,
    gap: card.gap,
  },
  // To the card's sides, so the scroll view never cuts the corners of the turned plate.
  body: { flex: 1, marginHorizontal: -card.padding.horizontal },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: card.gap,
    paddingHorizontal: card.padding.horizontal,
  },
  noMascot: { justifyContent: 'space-around' },
  title: {
    maxWidth: card.title.maxWidth,
    paddingVertical: card.title.padding.vertical,
    paddingHorizontal: card.title.padding.horizontal,
  },
  centred: { textAlign: 'center' },
  plateAndNote: { alignSelf: 'stretch', alignItems: 'center' },
  plate: {
    alignSelf: 'stretch',
    paddingTop: card.plate.padding.top,
    paddingBottom: card.plate.padding.bottom,
    paddingHorizontal: card.plate.padding.horizontal,
    gap: card.plate.gap,
    transform: [{ rotate: card.plate.turn }],
  },
  struck: { textDecorationLine: 'line-through' },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: card.note.gap,
    paddingVertical: card.note.padding.vertical,
    paddingHorizontal: card.note.padding.horizontal,
    marginTop: -card.note.over,
    transform: [{ rotate: card.note.turn }],
  },
  noteText: { flexShrink: 1 },
});
