import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { openComposition, type Composition } from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import { Slot } from 'expo-router';
import type { ComponentType } from 'react';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen } from 'expo-router/testing-library';

import HomeScreen from '../app/(home)/index';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { ScreenStack } from '../entries/screen-stack';
import { screenSettled } from '../use-open-screen';
import { Onboarding } from './onboarding';

const { onboarding: strings } = editionStrings;

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { edition: { wordOfTheDayFontFamily: 'Unbounded' } } } },
}));

const clock = { now: () => new Date('2026-11-04T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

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

let composition: Composition;

/** The app of a new reader on 2026-11-04 in Kyiv: the home, with the Onboarding over it as the root layout draws it. */
async function openApp(Screens: ComponentType = Slot) {
  const shipped = loadEdition(activeEditionFiles.config);
  const userState = await seedUserState({}, { clock });
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'emotions-character', displayName: 'Емоції', description: 'Емоції.', tone: 'loud' },
      ],
      words: Array.from({ length: 8 }, (_, index) =>
        word(`w_${String(index)}`, `слово${String(index)}`),
      ),
    }),
    edition: shipped,
    userState,
    clock,
    random: { next: () => 0 },
  });
  const shell = testShell({
    userState: opened(userState),
    remoteSwitches: switchedTo(shipped),
    composition: opened(composition),
  });
  await renderApp(
    {
      _layout: () => (
        <>
          <Screens />
          <Onboarding />
        </>
      ),
      index: HomeScreen,
    },
    { shell },
  );
  await settle();
}

async function settle(action: () => unknown = () => undefined) {
  await act(async () => {
    await action();
    await jest.runAllTimersAsync();
  });
  // The first Word's red gives way, and lets VoiceOver reach the step, only
  // once Reduce Motion has answered, which is after the first pass.
  await act(() => jest.runAllTimersAsync());
}

const press = (testID: string) => settle(() => fireEvent.press(screen.getByTestId(testID)));

/** The shout of every Onboarding step, in the order the reader meets them. */
const shouts = [
  strings.welcome.shout,
  strings.firstWord.shout,
  strings.voiceStep.shout,
  strings.playStep.shout,
  strings.level.shout,
  strings.why.shout,
  strings.source.shout,
  strings.dailyGoal.shout,
  strings.notificationTime.shout,
];

/** The first Word's step opens under a bare red band, its shout never shown (owner, 15.12). */
const unshown = strings.firstWord.shout;

/** Expects step `number` of the nine on screen, under its shout (if it shows one) and no other. */
function expectStep(number: number) {
  const shout = shouts[number - 1] ?? '';
  expect(screen.getByLabelText(`Крок ${String(number)} з ${String(shouts.length)}`)).toBeTruthy();
  if (shout !== unshown) expect(screen.getByText(shout)).toBeTruthy();
  for (const other of shouts.filter((each) => each !== shout)) {
    expect(screen.queryByText(other)).toBeNull();
  }
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  screenSettled();
});

// Spec #1553, ticket #1562: the whole onboarding flow lands on the home, the Dashboard.
describe('the whole onboarding flow', () => {
  it('walks СЛОВО → ТРИМАЙ! → ГОЛОС → ГРАЙ! → РІВЕНЬ? → НАВІЩО? → ЗВІДКИ? → ЦІЛЬ → НАГАДУВАННЯ and lands on the Dashboard', async () => {
    await openApp();
    // The Onboarding covers the home: a modal over it hides it from the reader.
    expect(screen.queryByTestId('dashboard')).toBeNull();
    expect(shouts).toEqual([
      'СЛОВО',
      'ТРИМАЙ!',
      'ГОЛОС',
      'ГРАЙ!',
      'РІВЕНЬ?',
      'НАВІЩО?',
      'ЗВІДКИ?',
      'ЦІЛЬ',
      'ДЗИНЬ!',
    ]);

    expectStep(1);
    expect(screen.getByText(strings.welcome.title)).toBeTruthy();
    await press('onboarding-start');

    expectStep(2);
    expect(screen.getByTestId('onboarding-first-word')).toBeTruthy();
    await press('onboarding-next');

    expectStep(3);
    expect(screen.getByTestId('onboarding-voice')).toBeTruthy();
    await press('onboarding-next');

    expectStep(4);
    expect(screen.getByTestId('onboarding-play')).toBeTruthy();
    await press('onboarding-next');

    expectStep(5);
    expect(screen.getByText(strings.level.title)).toBeTruthy();
    await press('onboarding-answer-good');

    expectStep(6);
    expect(screen.getByText(strings.why.title)).toBeTruthy();
    await press('onboarding-later');

    expectStep(7);
    expect(screen.getByText(strings.source.title)).toBeTruthy();
    await press('onboarding-answer-friends');

    expectStep(8);
    expect(screen.getByTestId('onboarding-daily-goal')).toBeTruthy();
    await press('onboarding-done');

    expectStep(9);
    expect(screen.getByTestId('onboarding-notification-time')).toBeTruthy();
    await press('onboarding-time-done');

    // The Dashboard: nothing covers it.
    expect(composition.onboarding.state).toEqual({ status: 'finished', finishedAt: clock.now() });
    for (const shout of shouts) expect(screen.queryByText(shout)).toBeNull();
    expect(screen.queryByTestId('onboarding-notification-time')).toBeNull();
    expect(screen.getByTestId('dashboard')).toBeTruthy();
  });

  // Pass of 28.12: the clock and the battery were black on the black panel in the light Theme.
  it('keeps the status bar light over its dark panel, and gives it back to the light Theme after', async () => {
    await openApp(ScreenStack);
    const statusBars = () => [
      ...new Set(
        screen.container
          .queryAll((node) => typeof node.props['statusBarStyle'] === 'string')
          .map((node) => node.props['statusBarStyle'] as string),
      ),
    ];
    expect(statusBars()).toEqual(['light']);

    await settle(() => composition.onboarding.finish());
    expect(statusBars()).toEqual(['dark']);
  });
});
