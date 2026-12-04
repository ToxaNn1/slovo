'use no memo';
import type { CalendarDay, CalendarWeek } from '@slovo/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fill, useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { calendarDay, space, typeStyle, roleTextSize } from '../tokens';
import { dayDate, dayLabel } from './day-label';
import { Frost } from './Frost';

/**
 * One day of the grid as a tile over its edge: an Active Day red, today in
 * ink over a red edge, a missed day plain, a frozen day cream under frost, a
 * Break day sunken, pressed into its place with the edge inside its top, and
 * a day to come no tile, only a dashed outline (board 10). With `onPress` it
 * is a button whose tile presses down onto its edge. The Break card's strip
 * draws its days with it too, `square` as `XSaved` p1: square tiles with a
 * smaller corner and edge and the strip's plain numbers.
 */
export function CalendarDayTile({
  day,
  onPress,
  square = false,
}: {
  day: CalendarDay;
  onPress: (() => void) | undefined;
  square?: boolean;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  // The number on red is the ink of the light Theme in both Themes, as on every red face.
  const key = useSchemeColors('light');
  const keyInk = key.ink;
  const { strings, voice } = useEdition();
  const look = {
    active: { face: colors.accent, edge: colors.accentEdge, number: keyInk },
    today: { face: colors.ink, edge: colors.accent, number: colors.background },
    missed: { face: colors.tile, edge: colors.tileEdge, number: colors.muted },
    // Cream is the same in both Themes, so its number is the light Theme's ink.
    frozen: { face: key.background, edge: colors.tileEdge, number: keyInk },
    // Pressed in: no edge under it, the edge drawn inside its top instead.
    break: { face: colors.surfaceSunken, edge: undefined, number: colors.ink },
    future: { face: 'transparent', edge: undefined, number: colors.muted },
  }[day.state];
  const tile = (pressed: boolean) => (
    <>
      {look.edge !== undefined && (
        <View
          style={[
            styles.tile,
            styles.edge,
            square && [styles.squareTile, styles.squareEdge],
            { backgroundColor: look.edge },
          ]}
        />
      )}
      <View
        testID={`stats-calendar-${day.date}-face`}
        style={[
          styles.tile,
          square && styles.squareTile,
          { backgroundColor: look.face },
          day.state === 'future' && [styles.future, { borderColor: colors.line }],
          day.state === 'break' && [
            square ? styles.squareSunken : [styles.pressed, styles.sunken],
            { borderTopColor: colors.tileEdge },
          ],
          pressed && styles.pressed,
        ]}
      >
        {day.state === 'frozen' && <Frost />}
        <Text
          {...roleTextSize(square ? 'freezeDay' : 'calendarDay')}
          style={[typeStyle(square ? 'freezeDay' : 'calendarDay', tokens), { color: look.number }]}
        >
          {day.day}
        </Text>
      </View>
    </>
  );
  const shared = {
    testID: `stats-calendar-${day.date}`,
    accessible: true,
    accessibilityLabel: dayLabel(strings, day),
    ...voice,
    style: square ? styles.squareCell : styles.cell,
  };
  return onPress === undefined ? (
    <View {...shared}>{tile(false)}</View>
  ) : (
    <Pressable {...shared} accessibilityRole="button" onPress={onPress}>
      {({ pressed }) => tile(pressed)}
    </Pressable>
  );
}

/**
 * The Active Days calendar: the 35 days ending with the current week, five
 * rows Monday first under the weekday names, across months. Each
 * day reads its date and state. With `onDayText`, a tap on a day hands its
 * text to the caller to show in a toast (board `SlovoApp` profile): an Active
 * Day, a day missed and a day to come by the board's texts, today with its
 * Word `todayWord` once kept, and a Break day, a frozen day and today before
 * its Word by their date and state. With no weeks, as with its Feature Switch
 * off, it draws nothing.
 */
export function ActiveDaysCalendar({
  weeks,
  onDayText,
  todayWord,
}: {
  weeks: readonly CalendarWeek[];
  /** Shows the text of the day tapped; without it the days are not buttons. */
  onDayText?: ((text: string) => void) | undefined;
  /** The Lemma of today's Word of the Day, once the archive keeps it. */
  todayWord?: string | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  if (weeks.length === 0) return null;
  const words = strings.stats.calendar;
  /** The text a tap on the day shows. */
  function textOf(day: CalendarDay): string {
    const date = dayDate(strings, day);
    switch (day.state) {
      case 'active':
        return fill(words.lines.active, date);
      case 'missed':
        return fill(words.lines.missed, date);
      case 'future':
        return words.lines.future;
      case 'today':
        return todayWord === undefined
          ? dayLabel(strings, day)
          : // The Word opens a sentence: its first letter capital.
            fill(words.lines.today, {
              word:
                todayWord.charAt(0).toLocaleUpperCase(voice.accessibilityLanguage) +
                todayWord.slice(1),
            });
      case 'break':
      case 'frozen':
        return dayLabel(strings, day);
    }
  }
  return (
    <View testID="stats-calendar" style={styles.calendar}>
      {/* Each day reads its own date, so VoiceOver reads the calendar's name over the weekday names. */}
      <View
        style={styles.week}
        accessible
        accessibilityRole="header"
        accessibilityLabel={words.label}
        {...voice}
      >
        {words.weekdays.map((weekday) => (
          <Text
            {...roleTextSize('calendarWeekday')}
            key={weekday}
            style={[typeStyle('calendarWeekday', tokens), styles.weekday, { color: colors.muted }]}
          >
            {weekday}
          </Text>
        ))}
      </View>
      <View style={styles.weeks}>
        {weeks.map((week) => (
          <View key={week[0]?.date} style={styles.week}>
            {week.map((day) => (
              <CalendarDayTile
                key={day.date}
                day={day}
                onPress={
                  onDayText === undefined
                    ? undefined
                    : () => {
                        onDayText(textOf(day));
                      }
                }
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { gap: space[2] },
  // A week steps by its tile and the board's gap: the tile's edge sinks into that gap.
  weeks: { gap: calendarDay.gap - calendarDay.edge },
  week: { flexDirection: 'row', gap: calendarDay.gap },
  weekday: {
    flex: 1,
    textAlign: 'center',
  },
  cell: { flex: 1, height: calendarDay.height + calendarDay.edge },
  tile: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: calendarDay.height,
    borderRadius: calendarDay.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  edge: { top: calendarDay.edge },
  // The Break card's square day: the cell is the tile, its edge hangs into the strip's gap.
  squareCell: { flex: 1, aspectRatio: 1 },
  squareTile: { height: '100%', borderRadius: calendarDay.square.radius },
  squareEdge: { top: calendarDay.square.edge },
  squareSunken: { borderTopWidth: calendarDay.square.edge, overflow: 'hidden' },
  pressed: { top: calendarDay.edge },
  sunken: { borderTopWidth: calendarDay.edge, overflow: 'hidden' },
  future: { borderWidth: calendarDay.futureBorder, borderStyle: 'dashed' },
});
