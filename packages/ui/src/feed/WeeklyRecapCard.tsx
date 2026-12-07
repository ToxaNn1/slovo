'use no memo';
// Reanimated code: the React Compiler skips this module.

import { dateParts, type DatesStrings, type Plural } from '@slovo/contracts';
import { sentences, type WeeklyRecapModel } from '@slovo/core';
import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { fill, useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { IconButton } from '../primitives/IconButton';
import { PressedTile } from '../primitives/PressedTile';
import { bezier } from '../primitives/timing';
import { useCascade } from '../primitives/useCascade';
import { useFeedPage } from '../primitives/FeedPage';
import {
  feedShort,
  iconButton,
  motion,
  noticeCard,
  typeRoles,
  typeStyle,
  weeklyRecapPage,
  roleTextSize,
} from '../tokens';
import { FeedNoticeCard } from './FeedNoticeCard';
import { useShortFeed } from './feed-short';
import { DigitText } from '../primitives/DigitText';
import { WeekDots } from '../primitives/WeekDots';
import { WholeWordsText } from '../primitives/WholeWordsText';

const { enter, pop, fold } = weeklyRecapPage;
const popEasing = bezier(motion.pop.easing);
const foldEasing = bezier(fold.easing);

/**
 * The Weekly Recap card «Твій тиждень» (board f5): its title with the week's
 * dates under it and, when sharing is there, the Share icon in the top-right corner;
 * the past week's Entries Seen, Favorites added and Known marks, and the
 * current Streak, then the week's XP and goal days out of 7, each on a tile
 * three to a row, the Streak's tile red; and «Готово» beside the title, which
 * folds the card away.
 * The Known number, the XP and the goal days are left out when the recap has
 * none, and the Streak while the reader hides it. Until its numbers are read
 * the card shows its title alone.
 * It rises in, its tiles popping in one after another; «Готово» plays the
 * fold, then tells `onDone`. Under Reduce Motion it only fades in, and
 * «Готово» tells `onDone` at once.
 */
export function WeeklyRecapCard({
  recap,
  hideStreak = false,
  onShare,
  onDone,
}: {
  recap: WeeklyRecapModel | undefined;
  hideStreak?: boolean;
  /** Opens the share sheet with the recap's Share Card; without it, no Share. */
  onShare?: (() => void) | undefined;
  /** Folds the card away once its fold has played; without it, no «Готово». */
  onDone?: (() => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { strings, voice } = useEdition();
  const turnActions = useFeedPage().turnActions;
  const words = strings.feedNotices.weeklyRecap;
  const entered = useCascade(0, {
    variant: 'rise',
    stagger: 0,
    duration: enter.duration,
    delay: enter.delay,
  });
  const folding = useFold(onDone);
  // On iPhone SE the title kept clear of «Готово» and the card lower, for the Yesterday under it (app pass 06.12).
  const short = useShortFeed();
  const dates = recap === undefined ? undefined : datesOf(words.dates, strings.dates, recap);
  const numbers =
    recap === undefined
      ? []
      : (
          [
            { key: 'seen', value: recap.seen, shows: String(recap.seen) },
            { key: 'saved', value: recap.saved, shows: String(recap.saved) },
            { key: 'known', value: recap.known, shows: String(recap.known) },
            {
              key: 'streak',
              value: hideStreak ? undefined : recap.streak,
              shows: String(recap.streak),
            },
            { key: 'xp', value: recap.xp, shows: String(recap.xp) },
            {
              key: 'goalDays',
              value: recap.goalDays,
              shows: { weekDays: recap.goalDays ?? 0 },
            },
          ] as const
        ).flatMap(({ key, value, shows }) =>
          value === undefined
            ? []
            : [{ key, value, shows, label: words[key], spoken: words.spoken[key] }],
        );
  // Every label at one size: the widest word of them all sets it (app pass 07.12).
  const labelWords = numbers.flatMap(({ label }) => label.split(' '));
  return (
    <Animated.View
      testID="weekly-recap"
      onLayout={folding.measure}
      style={[styles.folding, folding.style]}
    >
      <Animated.View style={entered}>
        <FeedNoticeCard
          notice="weeklyRecap"
          gap={short ? feedShort.recap.gap : weeklyRecapPage.gap}
          {...(short ? { padding: feedShort.padding } : {})}
        >
          <View
            testID="weekly-recap-title-row"
            style={[styles.titleRow, short && { gap: feedShort.recap.titleGap }]}
          >
            <View
              accessible
              accessibilityLabel={sentences([words.title, dates])}
              {...voice}
              {...turnActions}
              style={styles.titleTexts}
            >
              <Text
                {...roleTextSize('noticeTitle')}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={
                  short ? feedShort.recap.titleMinScale : weeklyRecapPage.titleMinScale
                }
                style={[typeStyle('noticeTitle', tokens), { color: colors.ink }]}
              >
                {words.title}
              </Text>
              {dates !== undefined && (
                <Text
                  {...roleTextSize('recapDates')}
                  style={[typeStyle('recapDates', tokens), { color: colors.muted }]}
                >
                  {dates}
                </Text>
              )}
            </View>
            {recap !== undefined && onDone !== undefined && (
              <PressedTile
                tone="inverse"
                depth="action"
                radius={radii.button}
                onPress={folding.start}
                accessibilityLabel={words.done}
                faceStyle={styles.done}
                testID="feed-notice-weeklyRecap-done"
              >
                <Text
                  {...roleTextSize('recapDone')}
                  {...voice}
                  style={[typeStyle('recapDone', tokens), { color: colors.background }]}
                >
                  {words.done}
                </Text>
              </PressedTile>
            )}
            {recap !== undefined && onShare !== undefined && (
              // «Share» reaches into the card's padding, so the row is only as tall as the title
              // and its dates, and the Yesterday under it keeps to the page (check 15.11).
              <View style={styles.share}>
                <IconButton
                  icon="share"
                  accessibilityLabel={strings.share.share}
                  onPress={onShare}
                  testID="feed-notice-weeklyRecap-share"
                />
              </View>
            )}
          </View>
          {numbers.length > 0 && (
            <View style={styles.grid}>
              {rowsOf(numbers, noticeCard.recap.columns).map((row, rowIndex) => (
                <View key={row.map(({ key }) => key).join()} style={styles.row}>
                  {row.map(({ key, value, shows, label, spoken }, column) => (
                    <RecapNumber
                      key={key}
                      testID={`weekly-recap-${key}`}
                      index={rowIndex * noticeCard.recap.columns + column}
                      value={value}
                      shows={shows}
                      label={label}
                      labelWords={labelWords}
                      spoken={spoken}
                      marked={key === 'streak'}
                    />
                  ))}
                  {Array.from({ length: noticeCard.recap.columns - row.length }, (_, gap) => (
                    <View key={`gap-${String(gap)}`} style={styles.tile} />
                  ))}
                </View>
              ))}
            </View>
          )}
        </FeedNoticeCard>
      </Animated.View>
    </Animated.View>
  );
}

/** The week's dates, «26.10–01.11»: tight dates, in digits, as the card has little room. */
function datesOf(
  template: string,
  dates: Pick<DatesStrings, 'months'>,
  { firstDay, lastDay }: WeeklyRecapModel,
): string {
  const from = dateParts(dates, firstDay, 'tight');
  const to = dateParts(dates, lastDay, 'tight');
  return fill(template, {
    fromDay: from.day,
    fromMonth: from.month,
    toDay: to.day,
    toMonth: to.month,
  });
}

/**
 * The card's fold (the board's `wkOut`): it fades, rises, turns and shrinks,
 * then its room closes, and `onDone` is told; under Reduce Motion `onDone`
 * is told at once. The room closes only once the card's height is measured.
 */
function useFold(onDone: (() => void) | undefined) {
  const reduceMotion = useReduceMotion();
  const progress = useSharedValue(0);
  const height = useSharedValue(0);
  // Set at once on the first tap, so a double tap folds the card once.
  const tapped = useRef(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  const folded = () => done.current?.();
  const style = useAnimatedStyle(() => {
    const p = progress.value;
    if (p === 0) return {};
    const out = Math.min(p / fold.share, 1);
    const closing = Math.max((p - fold.share) / (1 - fold.share), 0);
    return {
      opacity: 1 - out,
      transform: [
        { translateY: fold.rise * out },
        { rotate: `${String(fold.turn * out)}deg` },
        { scale: 1 - (1 - fold.scale) * out },
      ],
      ...(height.value > 0
        ? {
            height: height.value * (1 - closing),
            marginBottom: -weeklyRecapPage.pageGap * closing,
          }
        : {}),
    };
  });
  return {
    style,
    measure: ({ nativeEvent }: { nativeEvent: { layout: { height: number } } }) => {
      if (progress.value === 0) height.value = nativeEvent.layout.height;
    },
    start: () => {
      if (tapped.current) return;
      tapped.current = true;
      if (reduceMotion) {
        onDone?.();
        return;
      }
      // The fold's own end tells `onDone`, so the card leaves on the frame it
      // is folded, not on a JS timer beside it (27.11 pass).
      progress.value = withTiming(
        1,
        { duration: fold.duration, easing: foldEasing, reduceMotion: ReduceMotion.Never },
        (finished) => {
          'worklet';
          if (finished === true) scheduleOnRN(folded);
        },
      );
    },
  };
}

/** The items in rows of `columns`, the last row possibly shorter. */
function rowsOf<Item>(items: readonly Item[], columns: number): Item[][] {
  return Array.from({ length: Math.ceil(items.length / columns) }, (_, row) =>
    items.slice(row * columns, (row + 1) * columns),
  );
}

function RecapNumber({
  value,
  shows,
  label,
  labelWords,
  spoken,
  testID,
  index,
  marked,
}: {
  value: number;
  /** The number as the tile shows it, or the goal days as seven dots. */
  shows: string | { readonly weekDays: number };
  label: string;
  /** The words of every label in the grid, so all of them share one size. */
  labelWords: readonly string[];
  /** What VoiceOver reads for the number, in the Edition's plural forms. */
  spoken: Plural;
  testID: string;
  /** The tile's place on the card, which it pops in after (the board's `slPop`). */
  index: number;
  /** The Streak's tile: red, with the key ink. */
  marked: boolean;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const keyInk = useSchemeColors('light').ink;
  const { voice, count } = useEdition();
  const popped = usePop(index);
  const ink = marked ? keyInk : colors.ink;
  return (
    // VoiceOver reads the number and its label as one element, in the Edition's words.
    <Animated.View
      testID={testID}
      accessible
      accessibilityLabel={count(spoken, value)}
      {...voice}
      style={[
        styles.tile,
        styles.number,
        {
          borderRadius: radii.tile,
          backgroundColor: marked ? colors.accent : colors.surfaceSunken,
        },
        popped,
      ]}
    >
      {typeof shows === 'string' ? (
        <DigitText
          {...roleTextSize('recapNumber')}
          style={[typeStyle('recapNumber', tokens), { color: ink }]}
        >
          {shows}
        </DigitText>
      ) : (
        <WeekDots
          days={shows.weekDays}
          color={ink}
          size={noticeCard.recap.weekDot}
          height={typeRoles.recapNumber.lineHeight}
        />
      )}
      {/* A label never breaks inside a word: at the largest system text it shrinks to its widest
          word (app pass 07.12). */}
      <WholeWordsText
        {...roleTextSize('recapLabelMarked')}
        text={label}
        sharedWords={labelWords}
        typeRole="recapLabelMarked"
        // Every label in full ink, so it reads as well as its number.
        style={[typeStyle('recapLabelMarked', tokens), { color: ink }]}
      />
    </Animated.View>
  );
}

/** A tile's pop (the board's `slPop`), after the tiles before it; none under Reduce Motion. */
function usePop(index: number) {
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(reduceMotion ? 1 : pop.from);
  useEffect(() => {
    if (reduceMotion) {
      scale.value = 1;
      return;
    }
    const leg = (to: number, duration: number) =>
      withTiming(to, { duration, easing: popEasing, reduceMotion: ReduceMotion.Never });
    scale.value = withDelay(
      pop.delay + index * pop.stagger,
      withSequence(
        leg(pop.peak, pop.duration * pop.peakAt),
        leg(1, pop.duration * (1 - pop.peakAt)),
      ),
      ReduceMotion.Never,
    );
  }, [scale, index, reduceMotion]);
  return useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
}

const styles = StyleSheet.create({
  folding: { transformOrigin: 'top' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: weeklyRecapPage.titleGap },
  // The dates under the title, and «Готово» beside them, leave the Yesterday under the
  // card room for all its options (owner, 30.11).
  titleTexts: { flex: 1, gap: weeklyRecapPage.datesGap },
  share: {
    marginVertical:
      -(
        iconButton.side -
        typeRoles.noticeTitle.lineHeight -
        typeRoles.recapDates.lineHeight -
        weeklyRecapPage.datesGap
      ) / 2,
  },
  grid: { alignSelf: 'stretch', gap: noticeCard.recap.gap },
  row: { flexDirection: 'row', gap: noticeCard.recap.gap },
  tile: { flex: 1 },
  number: {
    paddingVertical: noticeCard.recap.padding.vertical,
    paddingHorizontal: noticeCard.recap.padding.horizontal,
    gap: noticeCard.recap.lineGap,
  },
  done: {
    minHeight: weeklyRecapPage.doneHeight,
    paddingHorizontal: weeklyRecapPage.donePadding,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
