import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  openComposition,
  systemRandom,
  type Composition,
  type Edition,
  type FeatureSwitch,
} from '@slovo/core';
import {
  createMemoryContentPort,
  LATER_QUESTIONS,
  seedUserState,
  loadEdition,
} from '@slovo/core/testing';
import { Stack } from 'expo-router';
import { Text } from 'react-native';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';

import SettingsScreen from '../app/settings';
import QuestionnaireScreen from '../app/settings/questionnaire';
import { LaterQuestionNotice } from '../feed/later-question-notice';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { screenSettled } from '../use-open-screen';
import { wordIn } from '../mix/test-support';
import { opened, settingsAt, switchedTo, testShell } from '../shell/test-support';

const { config } = activeEditionFiles;

/**
 * The UA Edition as it ships, with «Що тобі цікаво?» on, the Feature
 * Switches `off` given off and, given one, the Daily Goal a reader has until they choose one.
 */
function shippedEdition({ off = [] }: { off?: readonly FeatureSwitch[] } = {}): Edition {
  const { featureSwitches, userSettingDefaults, ...rest } = config as {
    featureSwitches: Record<string, string>;
    userSettingDefaults: Record<string, unknown>;
  };
  return loadEdition({
    ...rest,
    featureSwitches: {
      ...featureSwitches,
      account: 'off',
      interestsQuestion: 'on',
      ...Object.fromEntries(off.map((feature) => [feature, 'off'])),
    },
    userSettingDefaults,
  });
}

/** The UA Edition as it ships, with the Feature Switches given off. */
const editionWithout = (...off: FeatureSwitch[]) => shippedEdition({ off });

/** The Edition the shell reads in effect. */
let editionInEffect: Edition;

/** The composition the shell reads, opened afresh for each test. */
let composition: Composition;

jest.mock('../account/account', () => ({ useAccountInEffect: () => undefined }));
jest.mock('../notifications/notifications', () => ({ useNotificationsSummary: () => '' }));

const { settings, feedNotices } = editionStrings;

/** Lets the Core's reads and writes and the renders after them finish. */
async function settle() {
  for (let turn = 0; turn < 10; turn += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function openWith(edition: Edition) {
  editionInEffect = edition;
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' },
        { id: 'food', displayName: 'Їжа', description: 'Їжа.', tone: 'loud' },
      ],
      words: [wordIn('nature'), wordIn('food')],
    }),
    edition,
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-27T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
  });
}

/** Settings as the app routes to it, with the questionnaire a push away, and the Feed Notice of `notice`. */
async function render(notice?: Parameters<typeof LaterQuestionNotice>[0]['question']) {
  const shell = testShell({
    composition: opened(composition),
    remoteSwitches: switchedTo(editionInEffect),
    settings: await settingsAt(),
  });
  await renderApp(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'settings/index': SettingsScreen,
      'settings/questionnaire': QuestionnaireScreen,
      'settings/mix': () => <Text>Mix in Settings</Text>,
      'settings/rarity-test': () => <Text>Rarity Test</Text>,
      'mix/index': () => <Text>Mix tab</Text>,
      notice: () => (notice === undefined ? null : <LaterQuestionNotice question={notice} />),
    },
    { shell, initialUrl: notice === undefined ? '/settings' : '/notice' },
  );
  await settle();
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole('button', { name: new RegExp(`^${name}`) }));
  await settle();
}

beforeEach(async () => {
  await openWith(editionWithout());
});

describe('Settings › «Анкета: підлаштувати Стрічку»', () => {
  it('is one screen: «Навіщо», the self-rating and the interests, with no «Рівень», which asks the same (owner, 07.12)', async () => {
    await render();
    screenSettled();
    await press(settings.rows.questionnaire);

    expect(screen.getByText(settings.questionnaireRetake.title)).toBeTruthy();
    expect(screen.queryByTestId('questionnaire-level-good')).toBeNull();
    expect(screen.getByTestId('questionnaire-why-rare-words')).toBeTruthy();
    expect(screen.getByTestId('questionnaire-selfRating-many')).toBeTruthy();
    expect(screen.getByTestId('questionnaire-interest-food')).toBeTruthy();
  });

  it('writes the answers on «ГОТОВО» and nothing when left without it', async () => {
    await render();
    screenSettled();
    const ceiling = composition.rarityRange.state.to;
    const categoryIds = composition.mix.state.categoryIds;

    await press(settings.rows.questionnaire);
    await press('Знаю дуже багато');
    await fireEvent.press(screen.getByTestId('questionnaire-interest-food'));
    await settle();
    await fireEvent.press(screen.getByTestId('questionnaire-back'));
    await settle();
    expect(composition.rarityRange.state.to).toBe(ceiling);
    expect(composition.mix.state.categoryIds).toEqual(categoryIds);

    screenSettled();
    await press(settings.rows.questionnaire);
    // The self-rating sets no Rarity Range; it only decides whether to offer
    // the Rarity Test.
    await press('Знаю дуже багато');
    await fireEvent.press(screen.getByTestId('questionnaire-interest-food'));
    await press(settings.questionnaireRetake.done);
    expect(composition.rarityRange.state).toEqual({ from: 1, to: 5 });
    expect(composition.mix.state.categoryIds).toEqual(['nature']);
    expect(composition.mix.state.hiddenCategories.map(({ id }) => id)).toEqual(['food']);
    expect(screen.queryByTestId('questionnaire')).toBeNull();
  });

  it('starts from the last answers, so the reader sees what they chose before (owner, 18.11)', async () => {
    await render();
    await act(async () => {
      await composition.questionnaire.answer('selfRating', 'many');
      await composition.rarityRange.set({ from: 2, to: 3 });
    });
    screenSettled();

    await press(settings.rows.questionnaire);
    await settle();

    expect(
      screen.getByTestId('questionnaire-selfRating-many').props['accessibilityState'],
    ).toMatchObject({ selected: true });
    expect(
      screen.getByTestId('questionnaire-why-rare-words').props['accessibilityState'],
    ).toMatchObject({ selected: false });

    // «ГОТОВО» applies no answer left as it was, so the Rarity Range set since stays.
    await press(settings.questionnaireRetake.done);
    expect(composition.rarityRange.state).toEqual({ from: 2, to: 3 });
  });

  it('logs why the last answers could not be read, and still shows the questions', async () => {
    jest
      .spyOn(composition.questionnaire, 'answers')
      .mockRejectedValue(new Error('The user state is closed'));
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await render();
    screenSettled();

    await press(settings.rows.questionnaire);

    expect(screen.getByTestId('questionnaire-selfRating-many')).toBeOnTheScreen();
    expect(logged).toHaveBeenCalledWith(
      'Could not read the last answers of the questionnaire',
      expect.any(Error),
    );
    logged.mockRestore();
  });

  it('applies the answers once when «ГОТОВО» is tapped twice before they are written', async () => {
    await render();
    screenSettled();
    const write = composition.questionnaire.answer.bind(composition.questionnaire);
    let written: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      written = resolve;
    });
    // The write is held until both taps are in.
    const answer = jest
      .spyOn(composition.questionnaire, 'answer')
      .mockImplementation((question, answerId) => held.then(() => write(question, answerId)));

    await press(settings.rows.questionnaire);
    await press('Знаю дуже багато');
    const done = screen.getByTestId('questionnaire-done');
    await fireEvent.press(done);
    await fireEvent.press(done);
    written();
    await settle();

    expect(answer).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('questionnaire')).toBeNull();
  });

  it('has no «Рівень» and «Навіщо» while the questionnaire is off, and the self-rating still', async () => {
    await openWith(editionWithout('questionnaire'));
    await render();
    screenSettled();
    await press(settings.rows.questionnaire);

    expect(screen.queryByTestId('questionnaire-level-good')).toBeNull();
    expect(screen.queryByTestId('questionnaire-why-rare-words')).toBeNull();
    expect(screen.getByTestId('questionnaire-selfRating-many')).toBeTruthy();
  });

  it('asks «Рівень» in place of the self-rating while the Rarity Test is off', async () => {
    await openWith(editionWithout('rarityTest'));
    await render();
    screenSettled();
    await press(settings.rows.questionnaire);

    expect(screen.getByTestId('questionnaire-level-good')).toBeTruthy();
    expect(screen.queryByTestId('questionnaire-level-dont-know')).toBeNull();
    expect(screen.queryByTestId('questionnaire-selfRating-many')).toBeNull();
  });

  it('has no interests while «Що тобі цікаво?» is off', async () => {
    await openWith(editionWithout('interestsQuestion'));
    await render();
    screenSettled();
    await press(settings.rows.questionnaire);

    expect(screen.getByTestId('questionnaire-selfRating-many')).toBeTruthy();
    expect(screen.queryByText(feedNotices.laterQuestions.interests.title)).toBeNull();
    expect(screen.queryByTestId('questionnaire-interest-food')).toBeNull();
  });

  it('is not in Settings while the questionnaire, the Rarity Test and «Що тобі цікаво?» are off', async () => {
    await openWith(editionWithout('questionnaire', 'rarityTest', 'interestsQuestion'));
    await render();

    expect(
      screen.queryByRole('button', { name: new RegExp(settings.rows.questionnaire) }),
    ).toBeNull();
  });
});

describe('The Feed Notice of a later question', () => {
  it('sets the Daily Goal picked, the Edition’s highlighted goal until the reader picks another', async () => {
    await openWith(shippedEdition());
    await render('wordGoalChoice');
    expect(screen.getByTestId('later-question-daily-goal-10')).toBeSelected();

    await fireEvent.press(screen.getByTestId('later-question-daily-goal-50'));
    await press(feedNotices.laterQuestions.done);

    expect(composition.xpLog.state.dailyGoal?.goal).toBe(50);
  });

  it('opens the tab «Мої Теми» from «Зараз» on the Mix review while the tab is on, not a copy in Settings', async () => {
    await openWith(shippedEdition());
    await render('mixReview');
    screenSettled();

    await fireEvent.press(screen.getByTestId('later-question-mixReview-open'));
    await settle();

    expect(screen).toHavePathname('/mix');
  });

  it('opens «Мої Теми» in Settings from «Зараз» on the Mix review while the tab is off', async () => {
    await openWith(editionWithout('mixTab'));
    await render('mixReview');
    screenSettled();

    await fireEvent.press(screen.getByTestId('later-question-mixReview-open'));
    await settle();

    expect(screen).toHavePathname('/settings/mix');
  });

  it('opens the Rarity Test from «Зараз» as opened from the Feed, so its back link names the Feed', async () => {
    await render('rarityTest');
    screenSettled();

    await fireEvent.press(screen.getByTestId('later-question-rarityTest-open'));
    await settle();

    expect(screen).toHavePathname('/settings/rarity-test');
    expect(screen).toHaveSearchParams({ from: 'feed' });
  });

  it('settles «Пізніше» once when it is tapped twice before it is written', async () => {
    await openWith(shippedEdition());
    const write = composition.questionnaire.later.bind(composition.questionnaire);
    let written: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      written = resolve;
    });
    // The write is held until both taps are in.
    const later = jest
      .spyOn(composition.questionnaire, 'later')
      .mockImplementation((question) => held.then(() => write(question)));
    await render('mixReview');

    const button = screen.getByTestId('later-question-mixReview-later');
    await fireEvent.press(button);
    await fireEvent.press(button);
    written();
    await settle();

    expect(later).toHaveBeenCalledTimes(1);
  });

  it('asks the self-rating on tiles as the Game’s options, and a tile pressed is picked and answers (owner, 16.11)', async () => {
    await openWith(shippedEdition());
    const answer = jest.spyOn(composition.questionnaire, 'answer');
    await render('selfRating');
    const { options } = composition.questionnaire;

    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    for (const { id, label } of options.selfRating) {
      expect(screen.getByRole('button', { name: label })).not.toBeSelected();
      expect(screen.getByTestId(`later-question-selfRating-${id}-face`)).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: feedNotices.laterQuestions.later })).toBeTruthy();

    const [first] = options.selfRating;
    if (first === undefined) throw new Error('The Edition has no self-rating answer');
    await fireEvent.press(screen.getByRole('button', { name: first.label }));
    await settle();

    expect(screen.getByRole('button', { name: first.label })).toBeSelected();
    expect(answer).toHaveBeenCalledWith('selfRating', first.id);
  });

  it.each(LATER_QUESTIONS)(
    'fills its page as the Quick Question does, and %s scrolls inside its card (owner, 16.11)',
    async (question) => {
      await openWith(shippedEdition());
      await render(question);

      const card = screen.getByTestId(`feed-notice-${question}`);
      expect(within(card).getByTestId(`feed-notice-${question}-scroll`).type).toBe('RCTScrollView');
      expect(
        within(card).getByRole('button', { name: feedNotices.laterQuestions.later }),
      ).toBeTruthy();
    },
  );
});

describe('Settings › «Анкета» › its header', () => {
  it('keeps the back header above the list, so it stays put under the status bar while the list scrolls', async () => {
    await render();
    screenSettled();
    await press(settings.rows.questionnaire);

    expect(screen.getByTestId('questionnaire-back')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('questionnaire-scroll')).queryByTestId('questionnaire-back'),
    ).toBeNull();
  });
});
