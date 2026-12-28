'use no memo';
import type { CalendarDay, CalendarWeek } from '@slovo/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fill, useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useTextScale } from '../text-scale';
import { calendarDay, space, typeStyle, roleTextSize } from '../tokens';
import { dayDate, dayLabel } from './day-label';
import { DayGlyph, type DayGlyphName } from './DayGlyph';
import { Frost } from './Frost';
import { useProfileCompact, useRaised } from './raised';

/**
 * One day of the Break card's strip (`XSaved` p1) as a square tile over its
 * edge: an Active Day filled over the accent edge, today plain over the
 * accent edge, a missed day plain, a frozen day cream under frost, a Break
 * day sunken with the edge inside its top, and a day to come a dashed outline.
 */
export function CalendarStripDay({ day }: { day: CalendarDay }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const key = useSchemeColors('light');
  const { strings, voice } = useEdition();
  const look = {
    active: { face: colors.accent, edge: colors.accentEdge, number: colors.onAccent },
    today: { face: colors.ink, edge: colors.accent, number: colors.background },
    missed: { face: colors.tile, edge: colors.tileEdge, number: colors.muted },
    // Cream is the same in both Themes, so its number is the light Theme's ink.
    frozen: { face: key.background, edge: colors.tileEdge, number: key.ink },
    // Pressed in: no edge under it, the edge drawn inside its top instead.
    break: { face: colors.surfaceSunken, edge: undefined, number: colors.ink },
    future: { face: 'transparent', edge: undefined, number: colors.muted },
  }[day.state];
  return (
    <View
      testID={`stats-calendar-${day.date}`}
      accessible
      accessibilityLabel={dayLabel(strings, day)}
      {...voice}
      style={styles.squareCell}
    >
      {look.edge !== undefined && (
        <View
          style={[
            styles.tile,
            styles.squareTile,
            styles.squareEdge,
            { backgroundColor: look.edge },
          ]}
        />
      )}
      <View
        testID={`stats-calendar-${day.date}-face`}
        style={[
          styles.tile,
          styles.squareTile,
          { backgroundColor: look.face },
          day.state === 'future' && [styles.future, { borderColor: colors.line }],
          day.state === 'break' && [styles.squareSunken, { borderTopColor: colors.tileEdge }],
        ]}
      >
        {day.state === 'frozen' && <Frost />}
        <Text
          {...roleTextSize('freezeDay')}
          style={[typeStyle('freezeDay', tokens), { color: look.number }]}
        >
          {day.day}
        </Text>
      </View>
    </View>
  );
}

/** The ground, the edge under it, the colour on it and the mark of a day in each state (`Userie`). */
function useDayLooks() {
  const { colors } = useTokens();
  const raised = useRaised();
  return {
    active: {
      face: colors.accent,
      edge: colors.accentEdge,
      on: colors.onAccent,
      glyph: 'check',
    },
    missed: { face: colors.tile, edge: colors.tileEdge, on: colors.muted, glyph: undefined },
    frozen: { face: raised, edge: colors.tileEdge, on: colors.ink, glyph: 'snow' },
    break: { face: raised, edge: colors.tileEdge, on: colors.ink, glyph: 'pause' },
    today: { face: colors.ink, edge: colors.accent, on: colors.background, glyph: undefined },
    future: { face: 'transparent', edge: undefined, on: colors.muted, glyph: undefined },
  } as const satisfies Record<
    CalendarDay['state'],
    { face: string; edge: string | undefined; on: string; glyph: DayGlyphName | undefined }
  >;
}

/**
 * One day of the grid (`Userie`): an Active Day the accent under a check, a
 * missed day plain with its number, a frozen day and a Break day quiet under
 * their marks, today filled, its check once it is an Active Day, and a day to
 * come only a dashed outline. With `onPress` it is a button whose tile
 * presses down onto its edge.
 */
function CalendarDayTile({
  day,
  onPress,
}: {
  day: CalendarDay;
  onPress: (() => void) | undefined;
}) {
  const tokens = useTokens();
  const { strings, voice } = useEdition();
  const look = useDayLooks()[day.state];
  const glyph = day.state === 'today' && day.active ? 'check' : look.glyph;
  const tile = (pressed: boolean) => (
    <>
      {look.edge !== undefined && (
        <View style={[styles.tile, styles.edge, { backgroundColor: look.edge }]} />
      )}
      <View
        testID={`stats-calendar-${day.date}-face`}
        style={[
          styles.tile,
          { backgroundColor: look.face },
          day.state === 'future' && [styles.future, { borderColor: tokens.colors.muted }],
          pressed && styles.pressed,
        ]}
      >
        {glyph === undefined ? (
          <Text
            {...roleTextSize('calendarDay')}
            style={[typeStyle('calendarDay', tokens), { color: look.on }]}
          >
            {day.day}
          </Text>
        ) : (
          <DayGlyph name={glyph} size={calendarDay.glyph} color={look.on} />
        )}
      </View>
    </>
  );
  const shared = {
    testID: `stats-calendar-${day.date}`,
    accessible: true,
    accessibilityLabel: dayLabel(strings, day),
    ...voice,
    style: styles.cell,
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
 * What each look of a day means, three to a line, or two on a narrow phone or
 * at a larger text size, in even columns.
 */
function Legend() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const looks = useDayLooks();
  const compact = useProfileCompact();
  const scale = useTextScale();
  // Three words of a larger text run off even the widest phone.
  const narrow = compact || scale > 1;
  const words = strings.stats.calendar.legend;
  const marks = [
    ['active', 'check'],
    ['missed', 'dash'],
    ['frozen', 'snow'],
    ['break', 'pause'],
    ['today', 'check'],
    ['future', undefined],
  ] as const;
  const columns = narrow ? 2 : 3;
  return (
    <View testID="stats-calendar-legend" style={styles.legend}>
      {Array.from({ length: columns }, (_, column) => (
        <View key={column} style={styles.legendColumn}>
          {marks
            .filter((_mark, index) => index % columns === column)
            .map(([state, glyph]) => {
              const { face, edge, on } = looks[state];
              return (
                <View key={state} style={styles.legendRow}>
                  <View
                    style={[
                      styles.legendTile,
                      { backgroundColor: face },
                      edge === undefined
                        ? [styles.future, { borderColor: colors.muted }]
                        : { boxShadow: `0 ${String(calendarDay.legend.edge)}px 0 ${edge}` },
                    ]}
                  >
                    {glyph !== undefined && (
                      <DayGlyph name={glyph} size={calendarDay.legend.glyph} color={on} />
                    )}
                  </View>
                  <Text
                    {...roleTextSize('calendarLegend')}
                    {...voice}
                    style={[typeStyle('calendarLegend', tokens), { color: colors.ink }]}
                  >
                    {words[state]}
                  </Text>
                </View>
              );
            })}
        </View>
      ))}
    </View>
  );
}

/**
 * The Active Days calendar: the 35 days ending with the current week, five
 * rows Monday first under the weekday names, across months. Each
 * day reads its date and state. With `onDayText`, a tap on a day hands its
 * text to the caller to show in a toast (board `SlovoApp` profile): an Active
 * Day, a day missed and a day to come by the board's texts, today with its
 * Word `todayWord` once kept, and a Break day, a frozen day and today before
 * its Word by their date and state. A `legend` under it says what each look
 * of a day means. With no weeks, as with its Feature Switch
 * off, it draws nothing.
 */
export function ActiveDaysCalendar({
  weeks,
  onDayText,
  todayWord,
  legend = false,
}: {
  weeks: readonly CalendarWeek[];
  /** Shows the text of the day tapped; without it the days are not buttons. */
  onDayText?: ((text: string) => void) | undefined;
  /** The Lemma of today's Word of the Day, once the archive keeps it. */
  todayWord?: string | undefined;
  legend?: boolean;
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
      {legend && <Legend />}
    </View>
  );
}

const styles = StyleSheet.create({
  calendar: { gap: space[2] },
  // A week steps by its tile and the board's gap: the tile's edge sinks into that gap.
  weeks: { gap: calendarDay.rowGap - calendarDay.edge },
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
  future: { borderWidth: calendarDay.futureBorder, borderStyle: 'dashed' },
  legend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    // The last week's edge and the calendar's own gap are part of the board's room over the legend.
    paddingTop: calendarDay.legend.top - calendarDay.edge - space[2],
  },
  legendColumn: { gap: calendarDay.legend.gap },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: calendarDay.legend.textGap },
  legendTile: {
    width: calendarDay.legend.width,
    height: calendarDay.legend.height,
    borderRadius: calendarDay.legend.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
