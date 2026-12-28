import type { CalendarDay, CalendarWeek } from '@slovo/core';
import {
  ActiveDaysCalendar,
  coreTokens,
  EditionProvider,
  fontScaleCap,
  TokensProvider,
} from '@slovo/ui';
import { describe, expect, it } from '@jest/globals';
import { render, screen, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const plural = (text: string) => ({ one: text, few: text, many: text, other: text });
const monthNames = (suffix: string) =>
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(
    (name) => `${name}${suffix}`,
  );

const strings = testStrings({
  game: { round: { progress: '{passed} of {total}' } },
  stats: {
    title: 'Stats',
    streak: plural('days in a row'),
    bestStreak: 'best streak {count}',
    seenToday: plural('seen today'),
    favorites: 'favorites',
    inCollections: plural('in collections'),
    calendar: {
      label: 'Active days',
      weekdays: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
      days: {
        active: '{day} {month}, active',
        missed: '{day} {month}, missed',
        today: 'Today, {day} {month}',
        todayActive: 'Today, {day} {month}, active',
        future: '{day} {month}, to come',
        break: '{day} {month}, break',
        frozen: '{day} {month}, frozen',
      },
      legend: {
        active: 'Active',
        missed: 'Missed',
        frozen: 'Frozen',
        break: 'Break',
        today: 'Today',
        future: 'To come',
      },
    },
  },
  dates: { months: monthNames('.') },
});

/** 35 days from Monday 28 September 2026, today 28 October, each in the state `stateOf` gives. */
function weeksOf(stateOf: (month: number, day: number) => CalendarDay['state']): CalendarWeek[] {
  const days: CalendarDay[] = Array.from({ length: 35 }, (_, index) => {
    const at = new Date(Date.UTC(2026, 8, 28 + index));
    const month = at.getUTCMonth() + 1;
    const day = at.getUTCDate();
    const date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const state = stateOf(month, day);
    return state === 'today'
      ? { date, day, month, state, active: false }
      : { date, day, month, state };
  });
  return Array.from({ length: 5 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}

const weeks = weeksOf((month, day) => {
  if (month === 10 && day === 28) return 'today';
  if (month === 11 || (month === 10 && day > 28)) return 'future';
  if (month === 10 && day === 5) return 'frozen';
  if (month === 10 && day === 12) return 'break';
  return day === 1 || day === 30 ? 'active' : 'missed';
});

// A red accent, as in the UA Edition, so that each day state has its own face.
const light = { ...coreTokens.colors.light, accent: '#E0301E' };
const tokens = { ...coreTokens, colors: { ...coreTokens.colors, light } };

async function renderCalendar(calendar: readonly CalendarWeek[], legend = false) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <TokensProvider tokens={tokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <ActiveDaysCalendar weeks={calendar} legend={legend} />
        </EditionProvider>
      </TokensProvider>
    </SafeAreaProvider>,
  );
}

describe('the Active Days calendar', () => {
  it('shows the 35 days across months under the weekday names, with no month title', async () => {
    await renderCalendar(weeks);

    expect(screen.getByText('Mo', { includeHiddenElements: true })).toBeOnTheScreen();
    // VoiceOver reads the calendar's name over its weekday names, and each day its own date.
    expect(screen.getByRole('header', { name: 'Active days' })).toBeOnTheScreen();
    expect(screen.queryByText(/2026/)).not.toBeOnTheScreen();
    expect(screen.getByLabelText('28 Sep., missed')).toBeOnTheScreen();
    expect(screen.getByLabelText('30 Sep., active')).toBeOnTheScreen();
    expect(screen.getByLabelText('1 Oct., active')).toBeOnTheScreen();
    expect(screen.getByLabelText('5 Oct., frozen')).toBeOnTheScreen();
    expect(screen.getByLabelText('12 Oct., break')).toBeOnTheScreen();
    expect(screen.getByLabelText('Today, 28 Oct.')).toBeOnTheScreen();
    expect(screen.getByLabelText('1 Nov., to come')).toBeOnTheScreen();
  });

  it('keeps the day numbers and weekday names to their cells at the largest text sizes', async () => {
    await renderCalendar(weeks);

    const day = within(screen.getByLabelText('28 Sep., missed')).getByText('28', {
      includeHiddenElements: true,
    });
    expect(day).toHaveProp('maxFontSizeMultiplier', fontScaleCap.number);
    expect(screen.getByText('Mo', { includeHiddenElements: true })).toHaveProp(
      'maxFontSizeMultiplier',
      fontScaleCap.number,
    );
  });

  it('draws each day in its state: active the accent, today filled, missed plain, a freeze and a Break sunken, to come dashed', async () => {
    await renderCalendar(weeks);

    const { accent, background, ink, muted, surfaceSunken, tile } = light;
    const face = (date: string) => screen.getByTestId(`stats-calendar-${date}-face`);
    expect(face('2026-10-01')).toHaveStyle({ backgroundColor: accent });
    expect(face('2026-10-28')).toHaveStyle({ backgroundColor: ink });
    expect(face('2026-10-02')).toHaveStyle({ backgroundColor: tile });
    expect(face('2026-10-05')).toHaveStyle({ backgroundColor: surfaceSunken });
    expect(face('2026-10-12')).toHaveStyle({ backgroundColor: surfaceSunken });
    expect(face('2026-11-01')).toHaveStyle({
      backgroundColor: 'transparent',
      borderStyle: 'dashed',
    });
    expect(within(face('2026-10-28')).getByText('28')).toHaveStyle({ color: background });
    expect(within(face('2026-10-02')).getByText('2')).toHaveStyle({ color: muted });
  });

  it('draws no number on a marked day: an Active Day, a frozen one and a Break day have a mark in place of their number', async () => {
    await renderCalendar(weeks);

    for (const [date, number] of [
      ['2026-10-01', '1'],
      ['2026-10-05', '5'],
      ['2026-10-12', '12'],
    ] as const) {
      const face = screen.getByTestId(`stats-calendar-${date}-face`);
      expect(within(face).queryByText(number)).toBeNull();
      expect(face.children).toHaveLength(1);
    }
  });

  it('marks today with a check once it is an Active Day', async () => {
    await renderCalendar(
      weeks.map((week) =>
        week.map((day) => (day.state === 'today' ? { ...day, active: true } : day)),
      ),
    );

    const today = screen.getByLabelText('Today, 28 Oct., active');
    expect(within(today).queryByText('28')).toBeNull();
    expect(screen.getByTestId('stats-calendar-2026-10-28-face').children).toHaveLength(1);
  });

  it('says what each look means in a legend, where it is asked for', async () => {
    await renderCalendar(weeks);
    expect(screen.queryByTestId('stats-calendar-legend')).toBeNull();

    await renderCalendar(weeks, true);

    const legend = within(screen.getByTestId('stats-calendar-legend'));
    for (const word of ['Active', 'Missed', 'Frozen', 'Break', 'Today', 'To come'])
      expect(legend.getByText(word)).toBeOnTheScreen();
  });

  it.each([
    [440, 1, 3],
    [440, 1.2, 2],
    [375, 1, 2],
  ])(
    'draws the legend of a %s pt wide phone at a text size of %s in %s columns, so no word leaves the screen',
    async (width, fontScale, columns) => {
      const window = Dimensions.get('window');
      Dimensions.set({ window: { ...window, width, fontScale } });
      try {
        await renderCalendar(weeks, true);
        expect(screen.getByTestId('stats-calendar-legend').children).toHaveLength(columns);
      } finally {
        Dimensions.set({ window });
      }
    },
  );

  it('is left out with no weeks, as with its Feature Switch off', async () => {
    await renderCalendar(weeks);
    expect(screen.getByTestId('stats-calendar')).toBeOnTheScreen();

    await renderCalendar([]);

    expect(screen.queryByTestId('stats-calendar')).not.toBeOnTheScreen();
  });
});
