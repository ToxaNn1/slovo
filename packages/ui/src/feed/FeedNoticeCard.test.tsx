import type { MixPlace } from '@slovo/contracts';
import type { Haptics } from '@slovo/core';
import {
  EnoughForTodayCard,
  EditionProvider,
  FirstWeekCard,
  FeedPage,
  HapticsProvider,
  LevelMilestoneCard,
  NotificationAskCard,
} from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { testStrings } from '../test-strings';

const strings = testStrings({
  feedNotices: {
    enoughForToday: {
      message: 'Maybe enough for today?',
      body: '{n} cards behind you.',
      keepGoing: 'Keep going',
    },
    notificationExplainer: {
      title: 'Send the word?',
      message: 'Two a day at most.',
      yes: 'Yes',
      later: 'Later',
    },
    notificationReask: {
      title: 'Once more?',
      message: 'The word each morning.',
      yes: 'Yes',
      later: 'Later',
    },
    levelMilestone: {
      title: 'Level {level}: {name}',
      message: {
        tab: 'Try rarer words or a new Category on the Mix tab.',
        settings: 'Try rarer words or a new Category in Settings.',
      },
    },
    firstWeek: {
      close: 'Got it',
      lastDayTitle: 'A week with us',
      days: [
        { title: 'Know it or not?', text: 'Tap Know or Don’t know.' },
        { title: 'Time for a Game', text: 'The Game tab waits.' },
        { title: 'Save the best', text: 'Tap the heart.' },
        {
          title: 'Your Mix',
          text: { tab: 'It is on the Mix tab.', settings: 'It is in Settings, My Mix.' },
        },
        {
          title: 'Always near',
          text: { widget: 'Add the widget.', noWidget: 'Turn the Word of the Day on.' },
        },
        { title: 'Check yourself', text: 'Turn Self-check on.' },
      ],
      lastDayText: {
        one: 'Thanks for staying! Your streak is {count} day.',
        other: 'Thanks for staying! Your streak is {count} days.',
      },
      lastDayTextNoStreak: 'Thanks for staying! Come back for new words.',
    },
  },
});

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

async function renderFeed(
  notice: ReactNode,
  turnToNext: () => void = jest.fn(),
  mixPlace: MixPlace = 'tab',
) {
  // A card that fills its page scrolls inside it, through the gesture root the app puts at its root.
  await render(
    <GestureHandlerRootView>
      <EditionProvider edition={{ locale: 'en' }} strings={strings} mixPlace={mixPlace}>
        <HapticsProvider haptics={haptics}>
          <FeedPage page={{ phase: 'current', inPager: true, turnToNext }}>{notice}</FeedPage>
        </HapticsProvider>
      </EditionProvider>
    </GestureHandlerRootView>,
  );
}

// Ticket #1368, ADR 0066: the level milestone suggests and forces nothing.
describe('the level-milestone card', () => {
  it('names the Level and its Edition name and suggests a wider rarity or a new Category, with no button', async () => {
    await renderFeed(<LevelMilestoneCard level={5} name="Sprout" />);

    expect(screen.getByTestId('feed-notice-levelMilestone')).toBeTruthy();
    expect(screen.getByText('Level 5: Sprout')).toBeTruthy();
    expect(screen.getByText('Try rarer words or a new Category on the Mix tab.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sends the reader to Settings while the Mix has no tab (CONTEXT.md, Mix)', async () => {
    await renderFeed(<LevelMilestoneCard level={5} name="Sprout" />, jest.fn(), 'settings');

    expect(screen.getByText('Try rarer words or a new Category in Settings.')).toBeTruthy();
    expect(screen.queryByText('Try rarer words or a new Category on the Mix tab.')).toBeNull();
  });
});

describe('the «enough for today» card', () => {
  it('asks the reader to stop for today, with a button to keep going', async () => {
    await renderFeed(<EnoughForTodayCard />);

    expect(screen.getByTestId('feed-notice-enoughForToday')).toBeTruthy();
    expect(screen.getByText('Maybe enough for today?')).toBeTruthy();
    expect(screen.getByText('50 cards behind you.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep going' })).toBeTruthy();
  });

  it('shows the sleeping Mascot', async () => {
    await renderFeed(<EnoughForTodayCard />);

    expect(screen.getByTestId('mascot-sleeps')).toBeTruthy();
  });

  it('reads its text to VoiceOver as one element, then the button', async () => {
    await renderFeed(<EnoughForTodayCard />);

    expect(screen.getByLabelText('Maybe enough for today? 50 cards behind you.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep going' })).toBeTruthy();
  });

  it('turns to the next card on «Keep going», as a swipe would', async () => {
    const turnToNext = jest.fn();
    await renderFeed(<EnoughForTodayCard />, turnToNext);

    await fireEvent.press(screen.getByRole('button', { name: 'Keep going' }));

    expect(turnToNext).toHaveBeenCalledTimes(1);
  });
});

describe('the notification explainer card', () => {
  it('asks for permission only on «Yes», then turns to the next card', async () => {
    const turnToNext = jest.fn();
    const onYes = jest.fn();
    await renderFeed(
      <NotificationAskCard notice="notificationExplainer" onYes={onYes} />,
      turnToNext,
    );
    expect(screen.getByLabelText('Send the word? Two a day at most.')).toBeTruthy();
    expect(onYes).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Yes' }));

    expect(onYes).toHaveBeenCalledTimes(1);
    expect(turnToNext).toHaveBeenCalledTimes(1);
  });

  it('turns to the next card on «Later» without asking, as a swipe past it would', async () => {
    const turnToNext = jest.fn();
    const onYes = jest.fn();
    await renderFeed(
      <NotificationAskCard notice="notificationExplainer" onYes={onYes} />,
      turnToNext,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Later' }));

    expect(onYes).not.toHaveBeenCalled();
    expect(turnToNext).toHaveBeenCalledTimes(1);
  });

  it('shows the re-ask with its own text', async () => {
    await renderFeed(<NotificationAskCard notice="notificationReask" onYes={() => undefined} />);

    expect(screen.getByTestId('feed-notice-notificationReask')).toBeTruthy();
    expect(screen.getByText('Once more?')).toBeTruthy();
  });
});

describe('the first-week card', () => {
  it('shows what the app offers on day 1, with «Got it»', async () => {
    await renderFeed(<FirstWeekCard day={1} streak={undefined} widget />);

    expect(screen.getByTestId('feed-notice-firstWeek')).toBeTruthy();
    expect(screen.getByText('Know it or not?')).toBeTruthy();
    expect(screen.getByText('Tap Know or Don’t know.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Got it' })).toBeTruthy();
  });

  it('reads its title and text to VoiceOver as one element, with no stop after a question mark', async () => {
    await renderFeed(<FirstWeekCard day={1} streak={undefined} widget />);

    expect(screen.getByLabelText('Know it or not? Tap Know or Don’t know.')).toBeTruthy();
  });

  it('puts a stop between a title and its text where the title has none', async () => {
    await renderFeed(<FirstWeekCard day={7} streak={undefined} widget />);

    expect(
      screen.getByLabelText('A week with us. Thanks for staying! Come back for new words.'),
    ).toBeTruthy();
  });

  it('shows the happy Mascot on day 7', async () => {
    await renderFeed(<FirstWeekCard day={7} streak={undefined} widget />);
    expect(screen.getByTestId('mascot-happy')).toBeTruthy();
  });

  it('shows no Mascot before day 7', async () => {
    await renderFeed(<FirstWeekCard day={6} streak={undefined} widget />);
    expect(screen.getByText('Check yourself')).toBeTruthy();
    expect(screen.queryByTestId('mascot-happy')).toBeNull();
  });

  it('names the Mix tab on day 4 while it is shown, and Settings while it is not (CONTEXT.md, Mix)', async () => {
    await renderFeed(<FirstWeekCard day={4} streak={undefined} widget />);
    expect(screen.getByText('It is on the Mix tab.')).toBeTruthy();

    await renderFeed(<FirstWeekCard day={4} streak={undefined} widget />, jest.fn(), 'settings');
    expect(screen.getByText('It is in Settings, My Mix.')).toBeTruthy();
    expect(screen.queryByText('It is on the Mix tab.')).toBeNull();
  });

  it('offers the widget on day 5 only on a phone that has it', async () => {
    await renderFeed(<FirstWeekCard day={5} streak={undefined} widget />);
    expect(screen.getByText('Add the widget.')).toBeTruthy();

    await renderFeed(<FirstWeekCard day={5} streak={undefined} widget={false} />);
    expect(screen.getByText('Turn the Word of the Day on.')).toBeTruthy();
    expect(screen.queryByText('Add the widget.')).toBeNull();
  });

  it('shows the card of its own day', async () => {
    await renderFeed(<FirstWeekCard day={6} streak={undefined} widget />);

    expect(screen.getByText('Check yourself')).toBeTruthy();
    expect(screen.queryByText('Know it or not?')).toBeNull();
  });

  it('shows the Streak on day 7', async () => {
    await renderFeed(<FirstWeekCard day={7} streak={7} widget />);

    expect(screen.getByText('A week with us')).toBeTruthy();
    expect(screen.getByText('Thanks for staying! Your streak is 7 days.')).toBeTruthy();
  });

  it('names no Streak on day 7 while the Streak is hidden', async () => {
    await renderFeed(<FirstWeekCard day={7} streak={undefined} widget />);

    expect(screen.getByText('A week with us')).toBeTruthy();
    expect(screen.getByText('Thanks for staying! Come back for new words.')).toBeTruthy();
    expect(screen.queryByText(/streak/)).toBeNull();
  });

  it('has no «Got it» outside the Feed’s pager, where there is no next card', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <FirstWeekCard day={1} streak={undefined} widget />
      </EditionProvider>,
    );

    expect(screen.getByText('Know it or not?')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
  });

  it('turns to the next card on «Got it», as a swipe would', async () => {
    const turnToNext = jest.fn();
    await renderFeed(<FirstWeekCard day={1} streak={undefined} widget />, turnToNext);

    await fireEvent.press(screen.getByRole('button', { name: 'Got it' }));

    expect(turnToNext).toHaveBeenCalledTimes(1);
  });
});
