import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openComposition, systemRandom, type Composition, type Edition } from '@slovo/core';
import { createMemoryContentPort, seedUserState, loadEdition } from '@slovo/core/testing';
import { fill, type Category } from '@slovo/contracts';
import { systemSchedule } from '@slovo/ui';
import { disabledOpacity, minTouchTarget } from '@slovo/ui/tokens';
import { AppState, StyleSheet, Text } from 'react-native';
import { router, Stack } from 'expo-router';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen, within } from 'expo-router/testing-library';

import MixTabScreen from '../app/mix';
import MixScreen from '../app/settings/mix';
import HiddenScreen from '../app/settings/hidden';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { correctionIn, wordIn } from './test-support';
import { opened, settingsAt, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

const { config } = activeEditionFiles;

const strings = editionStrings.mix.corrections;

/** The UA Edition as its config file gives it, every Feature Switch as it ships. */
const shippedEdition = loadEdition(config);

/** The composition the Mix screen reads, opened afresh for each test. */
let composition: Composition;

/** The Language Pack's Categories, in its order. */
const categories: Category[] = [
  {
    id: 'human-body',
    displayName: 'Людина і тіло',
    description: 'Людина.',
    tone: 'loud',
  },
  {
    id: 'emotions-character',
    displayName: 'Емоції та характер',
    description: 'Емоції.',
    tone: 'loud',
  },
];

/** The Language Pack's Categories of Corrections, in its order. */
const correctionCategories: Category[] = [
  { id: 'work', displayName: 'На роботі', description: 'На роботі.', tone: 'loud' },
  { id: 'shop', displayName: 'У магазині', description: 'У магазині.', tone: 'loud' },
];

/** Lets the Mix's writes and the renders after them finish. */
async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

/** Waits out the pause after the last tap on a cover, and lets the Mix keep the choices. */
async function tapsSettled() {
  await act(async () => {
    // Expo Router's test renderer runs on Jest's fake timers.
    await jest.runOnlyPendingTimersAsync();
  });
  await settle();
}

/** Taps a tile, a cover or a chip and lets the Mix keep the change. */
async function press(id: string) {
  await fireEvent.press(screen.getByTestId(id, { includeHiddenElements: true }));
  await settle();
}

/** Opens the kinds' sheet and, from it, the sheet of the Categories of Corrections. */
async function openCorrectionCategories() {
  await press('mix-tile-kinds');
  await press('mix-correction-categories');
}

beforeEach(async () => {
  composition = await openComposition({
    content: createMemoryContentPort({
      categories,
      words: categories.flatMap(({ id }) => [
        wordIn(id),
        ...(shippedEdition.subcategories[id] ?? []).map((one) => wordIn(id, one.id)),
      ]),
      correctionCategories,
      corrections: correctionCategories.map(({ id }) => correctionIn(id)),
    }),
    edition: shippedEdition,
    userState: await seedUserState(),
    clock: { now: () => new Date('2026-10-25T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
    schedule: systemSchedule,
  });
});

/** Settings › Мій Мікс as the app routes to it, or the tab «Мікс» opened on `url`. */
async function renderChoices(url = '/settings/mix', editionInEffect: Edition = shippedEdition) {
  const shell = testShell({
    composition: opened(composition),
    settings: await settingsAt({}),
    remoteSwitches: switchedTo(editionInEffect),
  });
  await renderApp(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      'settings/mix': MixScreen,
      'mix/index': MixTabScreen,
      'mix/category/[categoryId]': () => <Text>Category</Text>,
      'settings/category/[categoryId]': () => <Text>Category</Text>,
      'settings/rarity-test': () => <Text>Rarity Test</Text>,
      'settings/hidden': HiddenScreen,
    },
    { shell, initialUrl: url },
  );
  await settle();
}

const mixStrings = editionStrings.mix;

/** «N з 2» beside the title. */
const selected = (count: number) => fill(mixStrings.count, { selected: String(count), total: '2' });

const hidden = { includeHiddenElements: true };
/** The strip «Слова» at the foot of a Category's cover, which opens it. */
const strip = (id: string) => screen.getByTestId(`mix-chip-${id}`, hidden);
/** A Category's cover over its strip, the checkbox that says whether it is in the Mix. */
const box = (id: string) => screen.getByTestId(`mix-chip-${id}-toggle`, hidden);

describe('the Category covers on the Мій Мікс screen', () => {
  it('shows a cover for each Category, every one chosen, in its group, under «N з M»', async () => {
    await renderChoices();
    expect(screen.getByRole('checkbox', { name: 'Людина і тіло' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Емоції та характер' })).toBeChecked();
    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(2));
    expect(screen.getByRole('header', { name: 'Про людину' })).toBeOnTheScreen();
    expect(screen.getByTestId('mix-group-0-count')).toHaveTextContent('2 з 2');
    expect(screen.getByRole('button', { name: 'Зняти всі: Про людину' })).toHaveTextContent(
      'Зняти всі',
    );
  });

  it('counts the choice as a cover turns off and on', async () => {
    await renderChoices();
    await press('mix-chip-emotions-character-toggle');
    expect(screen.getByRole('checkbox', { name: 'Емоції та характер' })).not.toBeChecked();
    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(1));
    await press('mix-chip-emotions-character-toggle');
    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(2));
  });

  it('counts the choice beside the title in the same frame as the cover, before the Mix keeps it', async () => {
    await renderChoices();

    await press('mix-chip-emotions-character-toggle');

    expect(box('emotions-character')).not.toBeChecked();
    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(1));
    expect(screen.getByTestId('mix-selected')).toHaveAccessibleName('Вибрано 1 з 2 тем');
    expect(composition.mix.state.categoryIds).toContain('emotions-character');
    await tapsSettled();
    expect(composition.mix.state.categoryIds).not.toContain('emotions-character');
    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(1));
  });

  it('counts a group’s «Зняти всі» beside the title before the Mix keeps it', async () => {
    await renderChoices();
    const write = composition.mix.setCategories.bind(composition.mix);
    let written: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      written = resolve;
    });
    jest
      .spyOn(composition.mix, 'setCategories')
      .mockImplementation((ids, inMix, of) => held.then(() => write(ids, inMix, of)));

    await press('mix-group-0');

    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(1));
    written();
    await settle();
    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(1));
  });

  it('keeps the last Category in the Mix and says why', async () => {
    await renderChoices();
    await press('mix-chip-emotions-character-toggle');
    const last = screen.getByRole('checkbox', { name: 'Людина і тіло' });
    // Not disabled: a disabled cover drops the tap on the device, and the toast with it (app pass 06.12).
    expect(last).toBeEnabled();
    expect(last.props['accessibilityHint']).toBe(mixStrings.lastCategoryHint);
    // It stays as bright as a cover that can be taken out (owner, 30.11).
    expect(last).not.toHaveStyle({ opacity: disabledOpacity });
    // No line under the grid: the toast alone says it, never twice (app pass 07.12, B-35).
    expect(screen.queryByText(mixStrings.lastCategoryHint, hidden)).not.toBeOnTheScreen();
    await press('mix-chip-human-body-toggle');
    expect(last).toBeChecked();
    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(1));
    // The tap is never silent: a toast says why (app pass 06.12).
    expect(screen.getByTestId('undo-toast-message', hidden)).toHaveTextContent(
      mixStrings.lastCategoryHint,
    );
  });

  it('puts every Category of a group back in with «Вибрати всі»', async () => {
    await renderChoices();
    await press('mix-chip-emotions-character-toggle');
    expect(screen.getByTestId('mix-group-0-count')).toHaveTextContent('1 з 2');
    expect(screen.getByTestId('mix-group-0')).toHaveTextContent('Вибрати всі');
    await press('mix-group-0');
    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(2));
  });

  it('keeps one cover lit at once when «Зняти всі» takes out a group that holds the last Categories', async () => {
    await renderChoices();
    const write = composition.mix.setCategories.bind(composition.mix);
    let written: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      written = resolve;
    });
    // The write is held, so the screen shows what it chose before the Mix keeps it.
    jest
      .spyOn(composition.mix, 'setCategories')
      .mockImplementation((ids, inMix, of) => held.then(() => write(ids, inMix, of)));

    await press('mix-group-0');

    expect(box('emotions-character')).toBeChecked();
    expect(box('human-body')).not.toBeChecked();
    written();
    await settle();
    expect(box('emotions-character')).toBeChecked();
    expect(box('human-body')).not.toBeChecked();
  });

  it('opens a Category’s screen on a tap of its strip «Слова», and leaves it in the Mix', async () => {
    await renderChoices('/mix');
    screenSettled();

    await fireEvent.press(strip('emotions-character'));
    await settle();

    expect(screen).toHavePathname('/mix/category/emotions-character');
    expect(composition.mix.state.categoryIds).toContain('emotions-character');
  });

  it('opens a Category’s screen on the Settings stack from Settings › «Мій Мікс», so the way back leads there', async () => {
    await renderChoices('/settings/mix');
    screenSettled();

    await fireEvent.press(strip('emotions-character'));
    await settle();

    expect(screen).toHavePathname('/settings/category/emotions-character');
  });

  it('opens the last Category’s screen by its strip, though its cover takes nothing out', async () => {
    await renderChoices('/mix');
    await press('mix-chip-emotions-character-toggle');
    screenSettled();

    await fireEvent.press(strip('human-body'));
    await settle();

    expect(screen).toHavePathname('/mix/category/human-body');
  });

  it('takes a Category out on a tap of its cover and stays on the screen', async () => {
    await renderChoices('/mix');
    screenSettled();

    await press('mix-chip-emotions-character-toggle');

    expect(box('emotions-character')).not.toBeChecked();
    expect(screen).toHavePathname('/mix');
  });

  it('names the strip «Слова: …» to VoiceOver, apart from the checkbox', async () => {
    await renderChoices();

    expect(screen.getByRole('button', { name: 'Слова: Людина і тіло' })).toBe(strip('human-body'));
    expect(strip('human-body')).toHaveTextContent('Слова');
  });

  it('says which Category went and puts it back with «Скасувати»', async () => {
    await renderChoices();
    await press('mix-chip-emotions-character-toggle');
    expect(screen.getByTestId('undo-toast-message', hidden)).toHaveTextContent(
      'Прибрано: Емоції та характер',
    );

    await press('undo-toast-action');

    expect(box('emotions-character')).toBeChecked();
    await tapsSettled();
    expect(composition.mix.state.categoryIds).toContain('emotions-character');
  });

  it('puts a Category that was in only in part back with the same Subcategories out', async () => {
    const [first] = shippedEdition.subcategories['emotions-character'] ?? [];
    if (first === undefined) throw new Error('The Edition has no Subcategory to take out');
    await composition.mix.setSubcategory('emotions-character', first.id, false);
    await renderChoices();
    await press('mix-chip-emotions-character-toggle');
    // Kept before the undo: the Mix forgets the Subcategories of a Category that is out.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(700);
    });
    expect(composition.mix.state.categoryIds).not.toContain('emotions-character');

    await press('undo-toast-action');
    await tapsSettled();

    expect(composition.mix.state.categoryIds).toContain('emotions-character');
    expect(composition.mix.state.subcategoriesOut).toEqual({ 'emotions-character': [first.id] });
  });

  it('says how many a group’s «Зняти всі» took out, that one stays, and puts them back', async () => {
    await renderChoices();
    await press('mix-group-0');
    expect(screen.getByTestId('undo-toast-message', hidden)).toHaveTextContent(
      'Прибрано тем: 1. Одна лишається завжди.',
    );

    await press('undo-toast-action');

    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(2));
  });

  it('takes the toast away once the Category is back in by its cover', async () => {
    await renderChoices();
    await press('mix-chip-emotions-character-toggle');
    await press('mix-chip-emotions-character-toggle');

    expect(screen.queryByTestId('undo-toast', hidden)).toBeNull();
  });

  it('has VoiceOver read «N з M» as the Categories in the Mix', async () => {
    await renderChoices();
    await press('mix-chip-emotions-character-toggle');

    expect(screen.getByTestId('mix-selected')).toHaveAccessibleName('Вибрано 1 з 2 тем');
  });

  it('gives a group’s «Вибрати всі» / «Зняти всі» a tap area of the full touch target', async () => {
    await renderChoices();

    expect(StyleSheet.flatten(screen.getByTestId('mix-group-0').props['style'])).toHaveProperty(
      'minHeight',
      minTouchTarget,
    );
  });
});

const chipOf = (id: string) => screen.getByTestId(`mix-correction-chip-${id}`, hidden);

describe('the Categories of Corrections on the Мій Мікс screen', () => {
  it('shows a chip for each, all on, that VoiceOver reads as a Category of Corrections', async () => {
    await renderChoices();
    await openCorrectionCategories();

    for (const { id, displayName } of correctionCategories) {
      expect(chipOf(id)).toHaveAccessibleName(fill(strings.category, { category: displayName }));
      expect(chipOf(id)).toHaveTextContent(displayName);
      expect(chipOf(id)).toBeSelected();
    }
  });

  it('takes one out of the Mix and puts it back, leaving the others and the Words’ Categories as they are', async () => {
    await renderChoices();
    await openCorrectionCategories();

    await press('mix-correction-chip-work');
    expect(chipOf('work')).not.toBeSelected();
    expect(chipOf('shop')).toBeSelected();
    expect(box('human-body')).toBeChecked();
    expect(composition.mix.state.correctionCategories.categoryIds).toEqual(['shop']);

    await press('mix-correction-chip-work');
    expect(chipOf('work')).toBeSelected();
  });

  it('disables the last one in the Mix and says why', async () => {
    await renderChoices();
    await openCorrectionCategories();

    await press('mix-correction-chip-work');

    expect(chipOf('shop')).toBeDisabled();
    expect(chipOf('shop')).toHaveProp('accessibilityHint', strings.lastCategoryHint);
    // The line is hidden from VoiceOver, which reads it as the chip's hint instead.
    expect(screen.getByTestId('mix-correction-last-category-hint', hidden)).toHaveTextContent(
      strings.lastCategoryHint,
    );
    expect(screen.queryByTestId('mix-last-category-hint', hidden)).toBeNull();
  });

  it('follows the «Виправлення» choice: gone while it is off, back as they were when it is on', async () => {
    await renderChoices();
    await openCorrectionCategories();
    await press('mix-correction-chip-work');
    await press('mix-correction-categories-back');

    await press('mix-corrections-off');
    expect(screen.queryByTestId('mix-correction-categories', hidden)).toBeNull();

    await press('mix-corrections-normal');
    await press('mix-correction-categories');
    expect(chipOf('work')).not.toBeSelected();
    expect(chipOf('shop')).toBeSelected();
  });
});

describe('eligibility on the Мій Мікс screen', () => {
  // The app in the foreground, as on the device; the test renderer's AppState knows no state.
  const appState: { currentState: unknown } = AppState;
  const unknownState = appState.currentState;
  beforeEach(() => {
    appState.currentState = 'active';
  });
  afterEach(() => {
    appState.currentState = unknownState;
  });

  /** Spies on the Chosen Mix the screen enters, recording when it is left. */
  function spyOnEntering(events: string[]) {
    const { chosenMix } = composition;
    const enter = chosenMix.enter.bind(chosenMix);
    jest.spyOn(chosenMix, 'enter').mockImplementation(() => {
      events.push('held');
      const leave = enter();
      return async () => {
        await leave();
        events.push('released');
      };
    });
    composition.mix.subscribe(() => {
      events.push(`mix ${composition.mix.state.categoryIds.join(',')}`);
    });
  }

  it('is held while the screen is open, so the taps that settle only change the Mix', async () => {
    const events: string[] = [];
    spyOnEntering(events);
    await renderChoices();

    await press('mix-chip-emotions-character-toggle');
    await tapsSettled();

    expect(events).toEqual(['held', 'mix human-body']);
  });

  it('is released once the screen goes, after the choices still waiting are kept', async () => {
    const events: string[] = [];
    spyOnEntering(events);
    await renderChoices();

    await press('mix-chip-emotions-character-toggle');
    await act(async () => {
      router.push('/settings/hidden');
      await Promise.resolve();
    });
    await settle();
    await settle();
    // The screen the reader went to draws first; the following waits for it.
    expect(events).toEqual(['held']);

    await tapsSettled();
    await settle();

    expect(events).toEqual(['held', 'mix human-body', 'released']);
  });
});

describe('the Мій Мікс screen', () => {
  it('keeps its back header above the list, so it stays put while the list scrolls (D-8)', async () => {
    await renderChoices();

    expect(screen.getByRole('header', { name: mixStrings.title })).toBeOnTheScreen();
    expect(screen.getByTestId('mix-back')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('mix-scroll')).queryByRole('header', { name: mixStrings.title }),
    ).toBeNull();
  });

  it('sets «Рідкість», the same Rarity Range as Settings (ADR 0156)', async () => {
    await renderChoices();
    await press('mix-tile-rarity');
    expect(screen.getByTestId('mix-rarity-bar-5')).toBeSelected();

    await press('mix-rarity-bar-3');

    expect(composition.rarityRange.state).toEqual({ from: 1, to: 3 });
    expect(screen.getByTestId('mix-rarity-bar-3')).toBeSelected();
  });

  it('reads the kinds tile as «Типи карток: 3 з 4» to VoiceOver, not «3/4»', async () => {
    await renderChoices();

    const kinds = screen.getByTestId('mix-tile-kinds');
    const value: unknown = screen.getByTestId('mix-tile-kinds-value').props['children'];
    const [selected, total] = String(value).split('/');
    expect(kinds).toHaveAccessibleName(
      fill(mixStrings.tiles.kindsLabel, { selected: selected ?? '', total: total ?? '' }),
    );
  });

  it('opens the Rarity Test from the «Рідкість» sheet', async () => {
    await renderChoices('/mix');
    await press('mix-tile-rarity');
    screenSettled();

    await press('mix-rarity-test');

    expect(screen).toHavePathname('/settings/rarity-test');
  });

  it('offers no Rarity Test in the «Рідкість» sheet while the rarityTest switch is off', async () => {
    await renderChoices('/mix', {
      ...shippedEdition,
      isFeatureEnabled: (feature) =>
        feature !== 'rarityTest' && shippedEdition.isFeatureEnabled(feature),
    });
    await press('mix-tile-rarity');

    expect(screen.getByTestId('mix-rarity-bar-3')).toBeOnTheScreen();
    expect(screen.queryByTestId('mix-rarity-test')).toBeNull();
  });

  it('shows no «Рідкість» while the rarityCeiling switch is off', async () => {
    await renderChoices('/settings/mix', {
      ...shippedEdition,
      isFeatureEnabled: (feature) =>
        feature !== 'rarityCeiling' && shippedEdition.isFeatureEnabled(feature),
    });

    expect(screen.queryByTestId('mix-tile-rarity')).toBeNull();
    expect(screen.getByTestId('mix-tile-kinds')).toBeOnTheScreen();
    expect(screen.getByTestId('mix-selected')).toBeOnTheScreen();
  });

  it('opens as the root of the tab «Мікс», with its choices and no way back (CONTEXT.md, Mix)', async () => {
    await renderChoices('/mix');

    expect(screen.getByRole('header', { name: mixStrings.title })).toBeOnTheScreen();
    expect(screen.queryByTestId('mix-back')).toBeNull();
    expect(screen.getByTestId('mix-tile-rarity')).toBeOnTheScreen();
    expect(screen.getByTestId('mix-selected')).toHaveTextContent(selected(2));
  });
});
