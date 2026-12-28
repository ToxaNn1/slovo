import type { EntryKind } from '@slovo/contracts';
import type { ProgressState } from '@slovo/core';
import { StyleSheet, Text, View } from 'react-native';

import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { Button, ButtonsInSheet } from '../primitives/Button';
import { IconButton } from '../primitives/IconButton';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { knownLine } from './known-line';
import { moodLine, type MoodDays } from './mood-line';
import { fill, useEdition } from '../providers/EditionProvider';
import { space, STACK_AT_FONT_SCALE, statsSheetLayout, typeStyle, roleTextSize } from '../tokens';
import { useTextScale } from '../text-scale';
import { useTokens } from '../providers/TokensProvider';

/** One count of the sheet's grid: the number over the words that name it. */
function Count({
  value,
  label,
  stacked,
  testID,
  spoken,
}: {
  value: number | string;
  label: string;
  stacked: boolean;
  testID: string;
  /** What VoiceOver reads for it, when the number and its words don't say it well. */
  spoken?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    // VoiceOver reads the number and its words as one element, in the order they show.
    <View
      testID={testID}
      accessible
      accessibilityLabel={spoken}
      {...voice}
      style={[
        styles.count,
        stacked && styles.countStacked,
        { backgroundColor: colors.surfaceSunken },
      ]}
    >
      <Text
        {...roleTextSize('statsCount')}
        style={[typeStyle('statsCount', tokens), { color: colors.ink }]}
      >
        {value}
      </Text>
      <Text
        {...roleTextSize('statsCountLabel')}
        style={[typeStyle('statsCountLabel', tokens), { color: colors.muted }]}
      >
        {label}
      </Text>
    </View>
  );
}

/**
 * The stats sheet the Stats pill opens, in the cards of XSaved's Streak
 * screens (`statsSheetLayout`): the big Streak with its Best Streak on an ink
 * card, then, each on its own card, the Entries Seen
 * today, the Favorites count and the Entries in Collections, each in the
 * Edition's plural form, then the Best result of each Game Mode with one, in
 * the order the modes register («12 з 15» out of a Round limit, a bare «16»
 * without one, as the Game hub has it), and
 * under them the Known count of each kind of Entry shown, and the Entries
 * due for Review today, unless the knowledge rows are hidden, then the days
 * by Mood once a Mood was chosen: the Known counts two by two under «ЗНАЮ»
 * on a card of their own, the due and Mood lines on the next; the Active Days
 * calendar lives on the profile alone (owner, 17.11). No scroll bar shows. It
 * closes with its close button at the top right (QA 10.12: the sheet had no
 * visible way out), a swipe down, on its top or, while its content is scrolled to
 * the top, on its body, as on a small screen the body fills it (a swipe
 * down on content scrolled lower scrolls it up first), a tap outside or
 * VoiceOver's escape gesture, and
 * with Reduce Motion it appears without sliding. While the reader hides the
 * Streak, the Streak with its Best Streak is left out. «Грати зараз», given
 * a way to play, ends the sheet; with the Game off there is none. Needs a
 * `SafeAreaProvider` above it.
 */
export function StatsSheet({
  visible,
  stats,
  hideStreak = false,
  knowledge = ['word', 'correction', 'idiom'],
  moodDays = [],
  onClose,
  onPlay,
}: {
  visible: boolean;
  stats: ProgressState;
  hideStreak?: boolean;
  /** The knowledge rows, with the kinds of Entry whose Known count shows, in order, or none. */
  knowledge?: readonly EntryKind[] | 'none';
  /** The days each Mood was chosen on, in display order; without a chosen day the row is left out. */
  moodDays?: readonly MoodDays[];
  onClose: () => void;
  /** Opens the Game tab, from «Грати зараз»; none while the Game is off, and the button is left out. */
  onPlay?: (() => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice, count, form } = useEdition();
  const stacked = useTextScale() > STACK_AT_FONT_SCALE;
  const words = strings.stats;
  const streak = count(words.streak, stats.streak);
  const bestStreak = fill(words.bestStreak, { count: String(stats.bestStreak) });
  const bests = stats.gameBests.flatMap(({ modeId, best }) => {
    const title = strings.game.modes[modeId]?.title;
    if (title === undefined) return [];
    const n = String(best.result);
    const result =
      best.of === undefined ? n : fill(words.gameBestOf, { n, total: String(best.of) });
    return [{ modeId, title, result }];
  });
  const moods = moodLine(words, moodDays, count);
  return (
    <BottomSheet visible={visible} onClose={onClose} testID="stats-sheet">
      <View style={styles.head}>
        <IconButton
          icon="close"
          accessibilityLabel={words.close}
          onPress={onClose}
          testID="stats-sheet-close"
        />
      </View>
      <SheetScrollView testID="stats-sheet-scroll" contentContainerStyle={styles.content}>
        {/* VoiceOver reads the sheet's name first, then the texts in the order they show, as it reads a group. */}
        {!hideStreak && (
          <View
            testID="stats-streak"
            accessible
            accessibilityRole="header"
            accessibilityLabel={[words.title, String(stats.streak), streak, bestStreak].join(', ')}
            {...voice}
            style={[
              styles.streakRow,
              stacked && styles.streakStacked,
              { backgroundColor: colors.panel },
            ]}
          >
            <Text
              {...roleTextSize('statsStreak')}
              style={[typeStyle('statsStreak', tokens), { color: colors.panelAccent }]}
            >
              {stats.streak}
            </Text>
            <View style={stacked ? styles.streakWordsStacked : styles.streakWords}>
              {/* «днів поспіль» keeps whole words: capped, and shrunk to its widest word. */}
              <WholeWordsText
                {...roleTextSize('statsStreakLabel')}
                text={streak}
                typeRole="statsStreakLabel"
                style={[typeStyle('statsStreakLabel', tokens), { color: colors.onPanel }]}
              />
              <Text
                {...roleTextSize('statsNote')}
                style={[
                  typeStyle('statsNote', tokens),
                  styles.bestStreak,
                  { color: colors.onPanel },
                ]}
              >
                {bestStreak}
              </Text>
            </View>
          </View>
        )}
        <View style={styles.grid}>
          <Count
            testID="stats-seen-today"
            stacked={stacked}
            value={stats.seenToday}
            label={count(words.seenToday, stats.seenToday)}
          />
          <Count
            testID="stats-favorites"
            stacked={stacked}
            value={stats.favorites}
            label={words.favorites}
          />
          <Count
            testID="stats-in-collections"
            stacked={stacked}
            value={stats.inCollections}
            label={count(words.inCollections, stats.inCollections)}
          />
        </View>
        {bests.length > 0 && (
          <View
            testID="stats-game-bests"
            style={[styles.lines, { backgroundColor: colors.surfaceSunken }]}
          >
            <Text
              {...roleTextSize('statsKicker')}
              {...voice}
              accessibilityRole="header"
              style={[typeStyle('statsKicker', tokens), styles.kicker, { color: colors.muted }]}
            >
              {words.gameBests}
            </Text>
            {bests.map(({ modeId, title, result }) => (
              <View
                key={modeId}
                testID={`stats-game-best-${modeId}`}
                accessible
                accessibilityLabel={`${title}: ${result}`}
                {...voice}
                style={[styles.best, stacked && styles.bestStacked]}
              >
                <Text
                  {...roleTextSize('statsLine')}
                  style={[typeStyle('statsLine', tokens), styles.bestTitle, { color: colors.ink }]}
                >
                  {title}
                </Text>
                <Text
                  {...roleTextSize('statsLine')}
                  style={[typeStyle('statsLine', tokens), { color: colors.ink }]}
                >
                  {result}
                </Text>
              </View>
            ))}
          </View>
        )}
        {knowledge !== 'none' && (
          <View
            testID="stats-known"
            accessible
            accessibilityLabel={knownLine(words, stats.known, knowledge, count)}
            {...voice}
            style={[styles.lines, { backgroundColor: colors.surfaceSunken }]}
          >
            <Text
              {...roleTextSize('statsKicker')}
              style={[typeStyle('statsKicker', tokens), styles.kicker, { color: colors.muted }]}
            >
              {fill(words.known, { counts: '' }).trim()}
            </Text>
            <View style={styles.kinds}>
              {knowledge.map((kind) => (
                <View key={kind} style={[styles.kind, stacked && styles.countStacked]}>
                  <Text
                    {...roleTextSize('statsKnownCount')}
                    style={[typeStyle('statsKnownCount', tokens), { color: colors.ink }]}
                  >
                    {stats.known[kind]}
                  </Text>
                  <Text
                    {...roleTextSize('statsCountLabel')}
                    style={[typeStyle('statsCountLabel', tokens), { color: colors.muted }]}
                  >
                    {fill(form(words.knownByKind[kind], stats.known[kind]), { count: '' }).trim()}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}
        {(knowledge !== 'none' || moods !== undefined) && (
          <View style={[styles.lines, { backgroundColor: colors.surfaceSunken }]}>
            {knowledge !== 'none' && (
              <Text
                {...roleTextSize('statsLine')}
                testID="stats-due-today"
                {...voice}
                style={[typeStyle('statsLine', tokens), { color: colors.ink }]}
              >
                {fill(words.dueToday, { count: String(stats.dueToday) })}
              </Text>
            )}
            {moods !== undefined && (
              <Text
                {...roleTextSize('statsLine')}
                testID="stats-moods"
                {...voice}
                style={[typeStyle('statsLine', tokens), { color: colors.ink }]}
              >
                {moods}
              </Text>
            )}
          </View>
        )}
        {onPlay !== undefined && (
          <ButtonsInSheet>
            <Button label={words.playNow} onPress={onPlay} testID="stats-play-now" />
          </ButtonsInSheet>
        )}
      </SheetScrollView>
    </BottomSheet>
  );
}

const card = statsSheetLayout;

const styles = StyleSheet.create({
  head: { alignItems: 'flex-end' },
  content: {
    paddingHorizontal: space[1],
    paddingTop: space[4],
    paddingBottom: space[4],
    gap: card.gap,
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: card.streakCard.gap,
    padding: card.streakCard.padding,
    borderRadius: card.streakCard.radius,
  },
  streakStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: space[2] },
  streakWords: { flex: 1, gap: space[1] },
  // Stretched, so the label's line is the card's width.
  streakWordsStacked: { alignSelf: 'stretch', gap: space[1] },
  bestStreak: { opacity: 0.8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: card.gap },
  // Two cards a row; a card left alone on its row takes the whole row.
  count: {
    flexGrow: 1,
    flexBasis: '40%',
    padding: card.countCard.padding,
    gap: card.countCard.gap,
    borderRadius: card.countCard.radius,
  },
  countStacked: { flexBasis: '100%' },
  kicker: { textTransform: 'uppercase' },
  // A mode's name at the start of its row, its record at the end; under it with a large text.
  best: { flexDirection: 'row', justifyContent: 'space-between', gap: space[3] },
  bestStacked: { flexDirection: 'column', gap: 0 },
  bestTitle: { flexShrink: 1 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space[4] },
  // Two kinds a row, each its number over its name.
  kind: { flexBasis: '50%', gap: space[1], paddingRight: space[3] },
  lines: {
    padding: card.linesCard.padding,
    gap: card.linesCard.gap,
    borderRadius: card.linesCard.radius,
  },
});
