import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fill, type Word } from '@slovo/contracts';
import { openComposition, type AnyEntryCard } from '@slovo/core';
import { createMemoryContentPort, seedUserState } from '@slovo/core/testing';
import { EntryCard, UndoToastProvider } from '@slovo/ui';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { editionStrings } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { CLEAR_SCREEN_MS, MascotCelebrations } from '../mascot/mascot';
import { renderApp } from '../shell/test-app';
import { layOutSheets } from '../shell/test-render';
import { opened, testShell } from '../shell/test-support';
import { useEntrySlots } from './entry-actions';

// A mark set in the «⋯» sheet answers a Review, so it can earn a Badge and a new
// Level while the sheet is up. iOS presents one modal at a time and never shows
// one it refused, so a celebration opened then would hold every later one.

const wordOf = (id: string): Word => ({
  kind: 'word',
  id,
  lemma: 'слово',
  stress: [2],
  partOfSpeech: 'noun',
  primaryDefinition: 'The meaning of the test Word.',
  extraDefinitions: [],
  examples: [],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'nature',
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: [],
  outOfGame: false,
  retired: false,
});

/** The Entries confirmed before: one more earns the Badge of 10. */
const confirmed = Array.from({ length: 9 }, (_, index) => `w_confirmed_${String(index)}`);

const badgeName = '10 підтверджених';
const levelTitle = fill(editionStrings.settings.profile.newLevel.title, {
  level: '1',
  name: edition.levels.names[0] ?? '',
});

/** A card with its «⋯» sheet, which a button takes off the screen. */
function LeavingCard({ card }: { card: AnyEntryCard }) {
  const [gone, setGone] = useState(false);
  return (
    <>
      {!gone && <SlottedCard card={card} />}
      <Pressable
        testID="leave"
        onPress={() => {
          setGone(true);
        }}
      />
    </>
  );
}

function SlottedCard({ card }: { card: AnyEntryCard }) {
  return <EntryCard card={card} slots={useEntrySlots(card)} />;
}

/**
 * Opens the «⋯» sheet of a Word whose Review of 7 days is due: «Знаю» there
 * confirms it, the 10th, and its XP reaches Level 1 when `nearLevel`.
 */
async function openMenuOfDueWord({ nearLevel = false, reduceMotion = false } = {}) {
  const composition = await openComposition({
    content: createMemoryContentPort({ words: ['w_test', ...confirmed].map(wordOf) }),
    edition,
    userState: await seedUserState({
      knowledge: {
        w_test: { mark: 'known', step: 7, reviewDay: '2026-01-01', learned: false },
      },
      confirmed: Object.fromEntries(confirmed.map((id) => [id, '2026-01-01T09:00:00.000Z'])),
      xpLog: nearLevel
        ? {
            seeded: {
              kind: 'xp',
              date: '2026-01-01',
              at: '2026-01-01T09:00:00.000Z',
              source: 'daily-crossword',
              amount: 49,
            },
          }
        : {},
    }),
    clock: { now: () => new Date(), timeZone: () => 'Europe/Kyiv' },
    random: { next: () => 0.5 },
  });
  const card = await composition.entryCard('w_test');
  if (card === undefined) throw new Error('No card for w_test');
  await renderApp(
    {
      index: () => (
        <UndoToastProvider>
          <LeavingCard card={card} />
          <MascotCelebrations />
        </UndoToastProvider>
      ),
    },
    { shell: testShell({ composition: opened(composition) }), settings: { reduceMotion } },
  );
  jest.useFakeTimers();
  await fireEvent.press(screen.getByRole('button', { name: 'Більше дій' }));
  await layOutSheets();
  await pass(500);
}

/** Lets the given milliseconds pass on the faked timers. */
async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function press(name: string) {
  await fireEvent.press(screen.getByRole('button', { name }));
  await pass(0);
}

/** Presses an item of the «⋯» sheet. */
async function pressItem(name: string) {
  await fireEvent.press(within(screen.getByTestId('entry-menu')).getByRole('button', { name }));
  await pass(0);
}

const menu = () => screen.queryByTestId('entry-menu');
const stamp = () => screen.queryByText(badgeName);
const level = () => screen.queryByText(levelTitle);

describe('a celebration earned by a mark set in the «⋯» sheet', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('waits for the sheet to be gone, then stamps the Badge', async () => {
    await openMenuOfDueWord();
    await pressItem('Знаю');

    expect(menu()).not.toBeNull();
    expect(stamp()).toBeNull();
    // The hold is over and the sheet slides away.
    await pass(400);
    expect(menu()).not.toBeNull();
    expect(stamp()).toBeNull();
    await pass(300);
    expect(menu()).toBeNull();
    // Not in the moment iOS takes the sheet away either.
    expect(stamp()).toBeNull();
    await pass(CLEAR_SCREEN_MS);
    expect(stamp()).toBeOnTheScreen();
    await press(editionStrings.settings.profile.badgeStamp.done);
    await pass(1000);
    expect(stamp()).toBeNull();
  });

  it('shows the new Level, then the Badge once the Level’s screen has faded away', async () => {
    await openMenuOfDueWord({ nearLevel: true });
    await pressItem('Знаю');
    expect(level()).toBeNull();
    await pass(400);
    await pass(300);

    expect(menu()).toBeNull();
    await pass(CLEAR_SCREEN_MS);
    expect(level()).toBeOnTheScreen();
    expect(stamp()).toBeNull();
    await press(editionStrings.settings.profile.newLevel.done);
    expect(level()).toBeNull();
    expect(stamp()).toBeNull();
    await pass(CLEAR_SCREEN_MS);
    expect(stamp()).toBeOnTheScreen();
  });

  it('waits when the reader closes the sheet before its hold is over', async () => {
    await openMenuOfDueWord();
    await pressItem('Знаю');
    await pass(100);
    await pressItem('Скасувати');
    expect(stamp()).toBeNull();
    await pass(300);

    expect(menu()).toBeNull();
    // Not in the moment iOS takes the sheet away either.
    expect(stamp()).toBeNull();
    await pass(CLEAR_SCREEN_MS);
    expect(stamp()).toBeOnTheScreen();
  });

  it('waits for the sheet under Reduce Motion too', async () => {
    await openMenuOfDueWord({ reduceMotion: true });
    await pressItem('Знаю');
    expect(menu()).not.toBeNull();
    expect(stamp()).toBeNull();
    await pass(300);

    expect(menu()).toBeNull();
    // Not in the moment iOS takes the sheet away either.
    expect(stamp()).toBeNull();
    await pass(CLEAR_SCREEN_MS);
    expect(stamp()).toBeOnTheScreen();
  });

  it('waits on for the sheet the «⋯» sheet opens after itself', async () => {
    await openMenuOfDueWord();
    await pressItem('Знаю');
    await pass(400);
    await pass(300);
    expect(menu()).toBeNull();
    // Opened again before the Badge came: its rows take no tap while it shows the new mark.
    await press('Більше дій');
    await layOutSheets();
    await pass(500);
    expect(stamp()).toBeNull();
    await pressItem('Повідомити про помилку');
    await pass(1000);

    expect(screen.getByRole('button', { name: 'Надіслати' })).toBeOnTheScreen();
    expect(stamp()).toBeNull();
    await layOutSheets();
    await pass(500);
    await fireEvent.press(
      screen.getByTestId('mistake-report-scrim', { includeHiddenElements: true }),
    );
    await pass(400);
    await pass(CLEAR_SCREEN_MS);
    expect(stamp()).toBeOnTheScreen();
  });

  it('stays when a sheet opens over it, as the answer’s after a new Level', async () => {
    await openMenuOfDueWord();
    await pressItem('Знаю');
    await pass(400);
    await pass(300);
    await pass(CLEAR_SCREEN_MS);
    expect(stamp()).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('collection-button', { includeHiddenElements: true }));
    await pass(1000);
    expect(stamp()).toBeOnTheScreen();
  });

  it('comes when the card goes with its sheet still open', async () => {
    await openMenuOfDueWord();
    await pressItem('Знаю');
    await fireEvent.press(screen.getByTestId('leave', { includeHiddenElements: true }));
    await pass(0);

    expect(menu()).toBeNull();
    // Not in the moment iOS takes the sheet away either.
    expect(stamp()).toBeNull();
    await pass(CLEAR_SCREEN_MS);
    expect(stamp()).toBeOnTheScreen();
  });
});
