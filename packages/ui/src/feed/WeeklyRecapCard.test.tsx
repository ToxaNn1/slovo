import type { WeeklyRecapModel } from '@slovo/core';
import { EditionProvider, ReduceMotionProvider, WeeklyRecapCard } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { testStrings } from '../test-strings';
import { feedShort, iconButton, typeRoles, weeklyRecapPage } from '../tokens';

const strings = testStrings({
  feedNotices: {
    weeklyRecap: {
      title: 'Your week',
      dates: '{fromDay}.{fromMonth}–{toDay}.{toMonth}',
      seen: 'seen',
      saved: 'saved',
      known: 'known',
      streak: 'streak',
      xp: 'XP',
      goalDays: 'goal days',
      done: 'Done',
      folded: 'The recap comes again on Monday.',
      restore: 'Restore',
      spoken: {
        seen: { one: '{count} entry seen', other: '{count} entries seen' },
        saved: { one: '{count} entry saved', other: '{count} entries saved' },
        known: { one: 'marked known: {count} entry', other: 'marked known: {count} entries' },
        streak: { one: 'streak: {count} day', other: 'streak: {count} days' },
        xp: { one: '{count} XP this week', other: '{count} XP this week' },
        goalDays: { one: 'goal met on {count} day', other: 'goal met on {count} days' },
      },
    },
  },
  share: { share: 'Share' },
});

const recap: WeeklyRecapModel = {
  firstDay: { year: 2026, month: 10, day: 19 },
  lastDay: { year: 2026, month: 10, day: 25 },
  seen: 23,
  saved: 4,
  known: 9,
  streak: 6,
};

async function renderCard(
  props: Parameters<typeof WeeklyRecapCard>[0],
  { reduceMotion = false } = {},
) {
  await render(
    <ReduceMotionProvider reduceMotion={reduceMotion}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <WeeklyRecapCard {...props} />
      </EditionProvider>
    </ReduceMotionProvider>,
  );
}

describe('the Weekly Recap card', () => {
  it("shows «Your week» with the week's Seen, saved and Known numbers and the Streak, each under its label, which VoiceOver reads in the Edition's words", async () => {
    await renderCard({ recap });

    expect(screen.getByTestId('feed-notice-weeklyRecap')).toBeTruthy();
    expect(screen.getByText('Your week')).toBeTruthy();
    expect(screen.getByLabelText('23 entries seen')).toBeTruthy();
    expect(screen.getByLabelText('4 entries saved')).toBeTruthy();
    expect(screen.getByLabelText('marked known: 9 entries')).toBeTruthy();
    expect(screen.getByLabelText('streak: 6 days')).toBeTruthy();
    expect(screen.getByText('23')).toBeTruthy();
    expect(screen.getByText('seen')).toBeTruthy();
  });

  it('VoiceOver reads a number of one in its singular', async () => {
    await renderCard({ recap: { ...recap, saved: 1, streak: 1 } });

    expect(screen.getByLabelText('1 entry saved')).toBeTruthy();
    expect(screen.getByLabelText('streak: 1 day')).toBeTruthy();
  });

  it('leaves the Known number out when the recap has none, with the Knowledge Marks off', async () => {
    const { known: _, ...withoutKnown } = recap;
    await renderCard({ recap: withoutKnown });

    expect(screen.getByLabelText('23 entries seen')).toBeTruthy();
    expect(screen.queryByText('known')).toBeNull();
  });

  it("shows the week's XP and goal days when the recap has them", async () => {
    await renderCard({ recap: { ...recap, xp: 140, goalDays: 3 } });

    expect(screen.getByLabelText('140 XP this week')).toBeTruthy();
    expect(screen.getByLabelText('goal met on 3 days')).toBeTruthy();
    expect(screen.queryByText('3/7')).toBeNull();
    expect(screen.queryByText('3')).toBeNull();
  });

  it('leaves XP and goal days out when the recap has none', async () => {
    await renderCard({ recap });

    expect(screen.getByLabelText('marked known: 9 entries')).toBeTruthy();
    expect(screen.queryByText('XP')).toBeNull();
    expect(screen.queryByText('goal days')).toBeNull();
  });

  it('leaves the Streak out while the reader hides it', async () => {
    await renderCard({ recap, hideStreak: true });

    expect(screen.getByLabelText('marked known: 9 entries')).toBeTruthy();
    expect(screen.queryByText('streak')).toBeNull();
  });

  it('shows only its title while the numbers are not read yet', async () => {
    await renderCard({ recap: undefined });

    expect(screen.getByText('Your week')).toBeTruthy();
    expect(screen.queryByText('seen')).toBeNull();
  });

  it('opens its Share Card from «Share» once its numbers are read', async () => {
    const onShare = jest.fn();
    await renderCard({ recap, onShare });

    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));

    expect(onShare).toHaveBeenCalledTimes(1);
  });

  // App pass 06.12: on iPhone SE the title touched «ГОТОВО».
  it('on the smallest phone keeps its title further from «Done», free to shrink more, the card tighter', async () => {
    const window = Dimensions.get('window');
    Dimensions.set({ window: { ...window, height: 667 } });
    try {
      await renderCard({ recap, onDone: jest.fn(), onShare: jest.fn() });
      expect(screen.getByTestId('weekly-recap-title-row')).toHaveStyle({
        gap: feedShort.recap.titleGap,
      });
      expect(screen.getByText('Your week')).toHaveProp(
        'minimumFontScale',
        feedShort.recap.titleMinScale,
      );
      expect(screen.getByTestId('feed-notice-weeklyRecap')).toHaveStyle({
        padding: feedShort.padding,
        gap: feedShort.recap.gap,
      });
    } finally {
      Dimensions.set({ window });
    }
  });

  it('keeps the board’s title room on a taller phone', async () => {
    await renderCard({ recap, onDone: jest.fn() });
    expect(screen.getByTestId('weekly-recap-title-row')).toHaveStyle({
      gap: weeklyRecapPage.titleGap,
    });
    expect(screen.getByText('Your week')).toHaveProp(
      'minimumFontScale',
      weeklyRecapPage.titleMinScale,
    );
  });

  it('lets «Share» reach into the padding, so the title row is no taller than the title and its dates (check 15.11)', async () => {
    await renderCard({ recap, onShare: jest.fn() });

    expect(screen.getByTestId('feed-notice-weeklyRecap-share').parent).toHaveStyle({
      marginVertical:
        -(
          iconButton.side -
          typeRoles.noticeTitle.lineHeight -
          typeRoles.recapDates.lineHeight -
          weeklyRecapPage.datesGap
        ) / 2,
    });
  });

  it('has no «Share» without sharing, or while its numbers are not read', async () => {
    await renderCard({ recap });
    expect(screen.getByLabelText('marked known: 9 entries')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();

    await renderCard({ recap: undefined, onShare: jest.fn() });
    expect(screen.getByText('Your week')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  });

  it("shows the week's dates beside its title, each day and month as numbers", async () => {
    await renderCard({ recap: { ...recap, lastDay: { year: 2026, month: 11, day: 1 } } });

    expect(screen.getByText('19.10–01.11')).toBeTruthy();
    expect(screen.getByLabelText('Your week. 19.10–01.11')).toBeTruthy();
  });

  it('«Done» plays the fold before it folds the card away', async () => {
    jest.useFakeTimers();
    const onDone = jest.fn();
    await renderCard({ recap, onDone });

    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500);
    });

    expect(onDone).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('«Done» folds the card away at once under Reduce Motion', async () => {
    const onDone = jest.fn();
    await renderCard({ recap, onDone }, { reduceMotion: true });

    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));

    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('«Done» folds the card away once under Reduce Motion, also on a double tap', async () => {
    const onDone = jest.fn();
    await renderCard({ recap, onDone }, { reduceMotion: true });

    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));

    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('has no «Done» without a way to fold it, or while its numbers are not read', async () => {
    await renderCard({ recap });
    expect(screen.getByLabelText('marked known: 9 entries')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();

    await renderCard({ recap: undefined, onDone: jest.fn() });
    expect(screen.getByText('Your week')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
  });
});
