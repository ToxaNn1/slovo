import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import {
  openComposition,
  type Composition,
  type TrackedUserState,
  type Edition,
  type NotificationSchedulerPort,
} from '@slovo/core';
import {
  createFakeNotificationScheduler,
  createMemoryContentPort,
  seedUserState,
  type UserStateFacts,
  type XpRecord,
  loadEdition,
} from '@slovo/core/testing';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import HomeScreen from '../app/feed';
import { opened, switchedTo, testShell } from '../shell/test-support';
import EntryLayout from '../app/entry/_layout';
import EntryFromLinkScreen from '../app/entry/[entryId]';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { screenSettled } from '../use-open-screen';

const { config } = activeEditionFiles;

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { edition: { wordOfTheDayFontFamily: 'Unbounded' } } } },
}));

/** The UA Edition as its config file gives it, every Feature Switch as it ships. */
const shippedEdition: Edition = loadEdition(config);
// Feed Notices take one card each, a later question before the explainer.
const withoutLaterQuestions: Edition = {
  ...shippedEdition,
  isFeatureEnabled: (feature) =>
    feature !== 'laterQuestions' && shippedEdition.isFeatureEnabled(feature),
};

/** The user state the settings and the composition keep, opened afresh for each test. */
let userState: TrackedUserState;

/** The composition the screens read, opened afresh for each test. */
let composition: Composition;

const clock = { now: () => new Date('2026-10-28T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

// The app in the foreground, where the Feed gets its next card ready.
jest.mock('../foreground/in-foreground', () => ({ useInForeground: () => true }));

/** A Word of the Edition's first Category, with the Stress on its second letter. */
function word(id: string, lemma: string): Word {
  return {
    kind: 'word',
    id,
    lemma,
    stress: [1],
    partOfSpeech: 'adjective',
    primaryDefinition: `Значення слова ${lemma}.`,
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId: 'emotions-character',
    rarity: 3,
    sources: [{ title: 'Словник' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
  };
}

/** One XP record of `amount` from a game round on the local day `date`, at 08:00 in Kyiv. */
const xp = (date: string, amount: number): XpRecord => ({
  kind: 'xp',
  date,
  at: new Date(`${date}T08:00:00+03:00`).toISOString(),
  source: 'game-round',
  amount,
});

/**
 * Opens the composition over two Words, and the `words` given after them, for a reader who finished the
 * onboarding with the facts given, on 2026-10-28 in Kyiv: with the XP
 * earned before, each record on its own day, and signed in or out as
 * `signedIn` says, as the app tells the Core once the Account is open.
 */
async function open(
  facts: UserStateFacts,
  {
    scheduler,
    edition: openedEdition = shippedEdition,
    xp: earned = [],
    signedIn,
    words: more = [],
  }: {
    scheduler?: NotificationSchedulerPort;
    edition?: Edition;
    xp?: readonly XpRecord[];
    signedIn?: () => boolean;
    words?: readonly Word[];
  } = {},
) {
  userState = await seedUserState(
    {
      ...facts,
      // The gestures hint was shown on an earlier launch: its finger demo loops for as long as
      // the sheet is open, which settling every timer would never finish. It has its own test.
      gesturesHintShown: true,
      xpLog: Object.fromEntries(earned.map((record, index) => [`seeded-${String(index)}`, record])),
    },
    { clock },
  );
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'emotions-character', displayName: 'Емоції', description: 'Емоції.', tone: 'loud' },
      ],
      words: [word('w_sumyrnyi', 'сумирний'), word('w_lahidnyi', 'лагідний'), ...more],
    }),
    edition: openedEdition,
    userState: userState,
    clock,
    // The first Word in each draw, so each opening shows the same Word of the Day.
    random: { next: () => 0 },
    ...(signedIn === undefined ? {} : { signedIn }),
    ...(scheduler === undefined
      ? {}
      : {
          scheduling: {
            scheduler,
            ellipsis: '…',
            titles: ['{word}'],
            farewell: 'Пауза',
            streakWarning: 'Серія',
            goalNotMet: 'Ціль',
            noWordToday: 'Ще без слова',
          },
        }),
  });
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  screenSettled();
});

async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.runAllTimersAsync();
  });
}

/** The Shell the app draws under: the settings and the composition over the test's user state. */
const shell = () =>
  testShell({
    userState: opened(userState),
    remoteSwitches: switchedTo(shippedEdition),
    composition: opened(composition),
  });

/** The Account screen stands in: the save-progress Notice opens it, and its own tests draw it. */
const AccountStandIn = () => null;

/** The app on the Feed, with the Entry screen a link opens and the Account screen a Notice opens. */
async function openApp() {
  const app = await renderApp(
    {
      index: HomeScreen,
      'entry/_layout': EntryLayout,
      'entry/[entryId]': EntryFromLinkScreen,
      'settings/account': AccountStandIn,
    },
    { shell: shell() },
  );
  await settle();
  // The pager lays its pages out once it knows its height.
  await fireEvent(screen.getByTestId('feed'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
  });
  await settle();
  // Not the render result itself: an async function would await it, as it is thenable.
  return { pathname: () => app.getPathname() };
}

const hidden = { includeHiddenElements: true };

/** How far, in points, a drag goes before the swipe takes it, as on the device. */
const ACTIVATION = 12;

/** One swipe up on the Feed, which turns it to the next page. */
async function swipeUp() {
  const distance = -400;
  await settle(() => {
    fireGestureHandler(getByGestureTestId('feed-swipe'), [
      { state: State.BEGAN, translationY: 0, velocityY: 0 },
      { state: State.ACTIVE, translationY: -ACTIVATION, velocityY: -1000 },
      { state: State.ACTIVE, translationY: -ACTIVATION, velocityY: -1000 },
      { state: State.ACTIVE, translationY: distance, velocityY: -1000 },
      { state: State.END, translationY: distance, velocityY: -1000 },
    ]);
  });
}

/** The position of the Feed page that holds `element`, from the `feed-card-N` test ID above it. */
function pageOf(element: ReturnType<typeof screen.getByTestId>): number {
  for (let node: typeof element | null = element; node !== null; node = node.parent) {
    const match = /^feed-card-(\d+)$/.exec(String((node.props as { testID?: unknown }).testID));
    if (match !== null) return Number(match[1]);
  }
  throw new Error('The element is on no Feed page');
}

/** Swipes the Feed up to the page that holds `element`. */
async function swipeTo(element: ReturnType<typeof screen.getByTestId>) {
  for (let page = pageOf(element); page > 0; page -= 1) await swipeUp();
}

describe('the Feed Notices on the Feed', () => {
  it('shows the first-week card of the first Active Day after the onboarding', async () => {
    await open({
      onboardingFinished: '2026-10-28T08:00:00Z',
      firstWeekFrom: '2026-10-28',
    });
    await openApp();

    const card = screen.getByTestId('feed-notice-firstWeek', hidden);
    const [day1] = editionStrings.feedNotices.firstWeek.days;
    expect(within(card).getByText(day1.title, hidden)).toBeTruthy();
  });

  it('never brings the first-week card closed with «Зрозуміло» back once the reader hides the next Entry (QA 10.12)', async () => {
    await open(
      { onboardingFinished: '2026-10-28T08:00:00Z', firstWeekFrom: '2026-10-28' },
      { words: [word('w_tykhyi', 'тихий'), word('w_smilyvyi', 'сміливий')] },
    );
    await openApp();
    await swipeTo(screen.getByTestId('feed-notice-firstWeek', hidden));
    expect(screen.queryByTestId('feed-notice-firstWeek')).not.toBeNull();

    await settle(() => fireEvent.press(screen.getByTestId('feed-notice-firstWeek-action')));
    const next = composition.feed.cards[composition.feed.position]?.entryId;
    if (next === undefined) throw new Error('No Entry after the first-week card.');
    await settle(() => composition.hide({ kind: 'entry', entryId: next }));

    expect(screen.queryByTestId('feed-notice-firstWeek')).toBeNull();
  });

  it('shows a reader past the first week with no other notice due only the Daily Goal later question', async () => {
    await open({ onboardingFinished: '2026-09-01T09:00:00Z' });
    await openApp();

    expect(screen.getAllByTestId('word-card', hidden).length).toBeGreaterThan(0);
    expect(
      screen
        .getAllByTestId(/^feed-notice-\w+$/, hidden)
        .map(({ props }) => String(props['testID'])),
    ).toEqual(['feed-notice-wordGoalChoice']);
  });

  it('shows the notification explainer by day 3, and the device is not asked before «Так»', async () => {
    const scheduler = createFakeNotificationScheduler({ permission: 'not-asked' });
    await open(
      { onboardingFinished: '2026-10-26T08:00:00Z' },
      { scheduler, edition: withoutLaterQuestions },
    );
    await openApp();

    const card = screen.getByTestId('feed-notice-notificationExplainer', hidden);
    const { title, yes } = editionStrings.feedNotices.notificationExplainer;
    expect(within(card).getByText(title, hidden)).toBeTruthy();
    expect(within(card).getByText(yes, hidden)).toBeTruthy();
    expect(await scheduler.permission()).toBe('not-asked');
  });

  it('shows no explainer to a reader the device asked already', async () => {
    const scheduler = createFakeNotificationScheduler({ permission: 'denied' });
    await open({ onboardingFinished: '2026-10-26T08:00:00Z' }, { scheduler });
    await openApp();

    expect(screen.queryByTestId('feed-notice-notificationExplainer', hidden)).toBeNull();
  });

  it('offers a signed-out reader to save progress on the day the Streak reaches 3, and «Зберегти прогрес» opens the Account screen', async () => {
    await open(
      { onboardingFinished: '2026-09-01T09:00:00Z' },
      {
        edition: withoutLaterQuestions,
        xp: [xp('2026-10-26', 5), xp('2026-10-27', 5), xp('2026-10-28', 5)],
        signedIn: () => false,
      },
    );
    const app = await openApp();

    const card = screen.getByTestId('feed-notice-saveProgress', hidden);
    const { title, save } = editionStrings.feedNotices.saveProgress;
    expect(within(card).getByText(title, hidden)).toBeTruthy();
    expect(within(card).getByText(save, hidden)).toBeTruthy();

    // The Notice is a page the reader swipes to; until then the pager takes no touch on it.
    await swipeTo(card);
    await settle(() => fireEvent.press(screen.getByRole('button', { name: save })));

    expect(app.pathname()).toBe('/settings/account');
  });

  it('shows the level-milestone Notice on the day the reader reaches Level 5', async () => {
    // Level 5 of the UA Edition costs 306 XP in all: 300 earned before, and today's 10 reach it.
    await open(
      { onboardingFinished: '2026-09-01T09:00:00Z' },
      { edition: withoutLaterQuestions, xp: [xp('2026-10-20', 300), xp('2026-10-28', 10)] },
    );
    await openApp();

    const card = screen.getByTestId('feed-notice-levelMilestone', hidden);
    expect(within(card).getByText('Рівень 5 — Читач', hidden)).toBeTruthy();
    expect(
      within(card).getByText(editionStrings.feedNotices.levelMilestone.message.tab, hidden),
    ).toBeTruthy();
  });

  // App pass 06.12, bug 4: a reader on Level 25 read «Рівень 20 — Словолюб» in the Feed.
  it("says the reader's Level on the level-milestone Notice, past the milestone and after a level-up while it is on screen", async () => {
    // 300 XP before and 100 today: past Level 5 (306 XP in all), not yet at 10.
    await open(
      { onboardingFinished: '2026-09-01T09:00:00Z' },
      { edition: withoutLaterQuestions, xp: [xp('2026-10-20', 300), xp('2026-10-28', 100)] },
    );
    await openApp();
    const reader = (): string => {
      const level = composition.xpLog.state.level;
      return `Рівень ${String(level?.level)} — ${level?.name ?? ''}`;
    };
    const before = reader();
    expect(before).not.toBe('Рівень 5 — Читач');

    const card = screen.getByTestId('feed-notice-levelMilestone', hidden);
    expect(within(card).getByText(before, hidden)).toBeTruthy();

    // Games won while the card is on screen: 20 × 5 XP is a level-up.
    await act(async () => {
      for (let game = 0; game < 20; game += 1)
        composition.xpLog
          .award({ source: 'game-finished', mode: 'x', right: 1, played: 1, won: true })
          .commit();
      await Promise.resolve();
    });
    expect(reader()).not.toBe(before);
    expect(within(card).getByText(reader(), hidden)).toBeTruthy();
  });

  it('asks «Може, на сьогодні досить?» with the board text once 50 cards are Seen today', async () => {
    // 50 distinct Entries Seen this morning in Kyiv, the threshold (ADR 0066).
    const seenWords = Array.from({ length: 50 }, (_, index) =>
      word(`w_seen_${String(index)}`, `слово${String(index)}`),
    );
    const seen = { seenAt: '2026-10-28T06:00:00.000Z', wordOfTheDay: false };
    await open(
      {
        onboardingFinished: '2026-09-01T09:00:00Z',
        history: Object.fromEntries(seenWords.map(({ id }) => [id, seen])),
      },
      { edition: withoutLaterQuestions, words: seenWords },
    );
    await openApp();

    const card = within(screen.getByTestId('feed-notice-enoughForToday', hidden));
    expect(card.getByText('Може, на сьогодні досить?', hidden)).toBeTruthy();
    // The board text in «ти».
    expect(
      card.getByText(
        'Уже 50 карток позаду. Рідкісні слова краще засвоюються невеликими порціями.',
        hidden,
      ),
    ).toBeTruthy();
    // «Гортати далі» turns the pager, so it stands on the card the Feed is on.
    await swipeTo(screen.getByTestId('feed-notice-enoughForToday', hidden));
    expect(
      within(screen.getByTestId('feed-notice-enoughForToday', hidden)).getByRole('button', {
        name: 'Ще одне слово',
        ...hidden,
      }),
    ).toBeTruthy();
  });
});

describe('the Daily Goal later question on the Feed (QA 10.12)', () => {
  /** Whether the page the pager rests on holds `testID`: only its page is there for touches. */
  const onScreen = (testID: string) => screen.queryByTestId(testID) !== null;

  it('turns past the question on one tap of «Пізніше»', async () => {
    await open({ onboardingFinished: '2026-09-01T09:00:00Z' });
    await openApp();
    await swipeTo(screen.getByTestId('feed-notice-wordGoalChoice', hidden));
    expect(onScreen('feed-notice-wordGoalChoice')).toBe(true);

    await settle(() => fireEvent.press(screen.getByTestId('later-question-wordGoalChoice-later')));

    expect(onScreen('feed-notice-wordGoalChoice')).toBe(false);
  });

  it('leaves the question once the reader chose a Daily Goal while it waited in the Feed', async () => {
    await open({ onboardingFinished: '2026-09-01T09:00:00Z' });
    await openApp();
    expect(screen.getByTestId('feed-notice-wordGoalChoice', hidden)).toBeTruthy();

    await settle(() => composition.xpLog.setDailyGoal(10));

    expect(screen.queryByTestId('feed-notice-wordGoalChoice', hidden)).toBeNull();
  });
});
