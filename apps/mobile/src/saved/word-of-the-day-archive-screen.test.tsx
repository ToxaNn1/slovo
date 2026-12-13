import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openComposition, systemRandom, type Composition } from '@slovo/core';
import type { Word } from '@slovo/contracts';
import {
  createMemoryContentPort,
  type UserStateFacts,
  seedUserState,
  loadEdition,
} from '@slovo/core/testing';
import { coreTokens, EditionProvider } from '@slovo/ui';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderInGestureRoot } from '../shell/test-render';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import WordOfTheDayArchiveScreen from '../app/saved/words-of-the-day/index';
import { activeEditionFiles, editionStrings } from '../edition/edition';
import { editionAtLaunch as edition } from '../edition/edition-at-launch';
import { ShellProvider } from '../shell-value';
import { opened, switchedTo, testShell } from '../shell/test-support';

const { config } = activeEditionFiles;

/** The composition the screen reads, opened afresh for each test. */
let composition: Composition;

/** The screens the screen pushed, in order. */
const mockPushed: string[] = [];

jest.mock('expo-router', () => ({
  usePathname: () => '/saved/words-of-the-day',
  useRouter: () => ({
    back: () => undefined,
    push: (href: string) => {
      mockPushed.push(href);
    },
  }),
}));

const strings = editionStrings.wordOfTheDayArchive;

/** A Word with its Lemma, stressed on the given letter, and nothing else the list reads. */
const word = (id: string, lemma: string, stressed: number, retired = false): Word => ({
  kind: 'word',
  id,
  lemma,
  stress: [stressed],
  partOfSpeech: 'adjective',
  primaryDefinition: `The meaning of ${lemma}.`,
  extraDefinitions: [],
  examples: [{ text: `Речення: ${lemma}.` }],
  synonyms: [],
  antonyms: [],
  registers: [],
  categoryId: 'nature',
  rarity: 3,
  sources: [{ title: 'Test source' }],
  correctionIds: [],
  outOfGame: false,
  retired,
});

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** The archive as kept on each local date, by Word id. */
const kept = (days: Record<string, string>): UserStateFacts => ({ wordOfTheDayArchive: days });

async function open(facts: UserStateFacts) {
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [{ id: 'nature', displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
      words: [
        word('w_quiet', 'сумирний', 3),
        word('w_gentle', 'лагідний', 3),
        word('w_old', 'стародавній', 6, true),
      ],
    }),
    edition: loadEdition(config),
    userState: await seedUserState(facts),
    clock: { now: () => new Date('2026-10-27T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
  });
}

/** Lets the list's read and the renders after it finish. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

// A tree of its own on purpose: the chips are checked against the Core's tokens,
// which a screen reads with no `TokensProvider` over it; the app's tree gives the Edition's.
async function renderArchive() {
  await renderInGestureRoot(
    <SafeAreaProvider initialMetrics={metrics}>
      <ShellProvider
        shell={testShell({ composition: opened(composition), remoteSwitches: switchedTo(edition) })}
      >
        <EditionProvider edition={edition} strings={editionStrings}>
          <WordOfTheDayArchiveScreen />
        </EditionProvider>
      </ShellProvider>
    </SafeAreaProvider>,
  );
  await settle();
}

beforeEach(() => {
  mockPushed.length = 0;
});

describe('the Word of the Day archive screen «Слова дня»', () => {
  it('lists each day newest first, the Word with its meaning and the date on a chip, a Retired Word in its place', async () => {
    jest.useFakeTimers({ advanceTimers: true, now: new Date('2026-10-27T09:00:00Z') });
    await open(kept({ '2026-10-25': 'w_gentle', '2026-10-27': 'w_quiet', '2026-10-26': 'w_old' }));

    await renderArchive();

    expect(screen.getByText(strings.title)).toBeOnTheScreen();
    const rows = screen.getAllByTestId(/^words-of-the-day-row-[\d-]+-open$/);
    expect(
      rows.map((row) => {
        const parts = String(row.props['accessibilityLabel']).split(', ');
        return [parts[0], parts.at(-1)];
      }),
    ).toEqual([
      ['сумирний', '27 жовтня'],
      ['стародавній', '26 жовтня'],
      ['лагідний', '25 жовтня'],
    ]);
    // Today's chip is marked in the accent colour, an earlier day's is sunken.
    expect(screen.getByTestId('words-of-the-day-row-2026-10-27-day')).toHaveStyle({
      backgroundColor: coreTokens.colors.light.accent,
    });
    expect(screen.getByTestId('words-of-the-day-row-2026-10-26-day')).toHaveStyle({
      backgroundColor: coreTokens.colors.light.surfaceSunken,
    });
    expect(screen.queryByTestId('words-of-the-day-empty')).not.toBeOnTheScreen();
    jest.useRealTimers();
  });

  it('opens the Entry of a tapped day', async () => {
    await open(kept({ '2026-10-26': 'w_gentle', '2026-10-27': 'w_quiet' }));
    await renderArchive();

    await fireEvent.press(screen.getByTestId('words-of-the-day-row-2026-10-26-open'));
    await settle();

    expect(mockPushed).toEqual(['/saved/words-of-the-day/w_gentle']);
  });

  it('says so while no day is kept', async () => {
    await open({});

    await renderArchive();

    expect(screen.getByTestId('words-of-the-day-empty')).toHaveTextContent(
      `${strings.empty.title}${strings.empty.message}`,
    );
    expect(screen.getByTestId('mascot-sleeps')).toBeOnTheScreen();
    expect(screen.queryAllByTestId(/^words-of-the-day-row-/)).toEqual([]);
  });

  it('lists the day the Feed keeps while the screen is shown', async () => {
    await open({});
    await renderArchive();
    const today = composition.feed.cards[0]?.entryId ?? '';

    await act(async () => {
      await composition.openedFromNotification(today);
    });

    expect(screen.getByTestId('words-of-the-day-row-2026-10-27')).toBeOnTheScreen();
    expect(screen.queryByTestId('words-of-the-day-empty')).toBeNull();
  });
});
