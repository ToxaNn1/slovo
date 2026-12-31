import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { openComposition } from '@slovo/core';
import { createMemoryContentPort, loadEdition, seedUserState } from '@slovo/core/testing';
import { renderApp } from '../shell/test-app';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import { Dimensions } from 'react-native';

import CategoryFeedScreen from '../app/category-feed/[categoryId]';
import { activeEditionFiles } from '../edition/edition';
import { opened, switchedTo, testShell } from '../shell/test-support';
import { screenSettled } from '../use-open-screen';

// Drawn as on Android, whose file Metro alone takes (`platform-os.ts`).
jest.mock('../../../../packages/ui/src/tokens/platform-os', () => ({ drawnOn: 'android' }));

const window = Dimensions.get('window');
/** Android's three navigation buttons. */
const BUTTONS = 48;

afterEach(() => {
  Dimensions.set({ window });
  jest.useRealTimers();
  screenSettled();
});

describe("a list's Feed on a short Android phone", () => {
  it("stands its card over the phone's navigation buttons, as no tab bar is under it", async () => {
    jest.useFakeTimers({ now: new Date('2026-10-28T09:00:00Z') });
    Dimensions.set({ window: { ...window, width: 360, height: 640 } });
    const clock = { now: () => new Date(), timeZone: () => 'Europe/Kyiv' };
    const shipped = loadEdition(activeEditionFiles.config);
    const edition = {
      ...shipped,
      isFeatureEnabled: (feature: Parameters<typeof shipped.isFeatureEnabled>[0]) =>
        feature === 'categoryFeed' ||
        feature === 'categoryScreens' ||
        shipped.isFeatureEnabled(feature),
    };
    const userState = await seedUserState(
      { onboardingFinished: '2026-09-01T09:00:00.000Z' },
      { clock },
    );
    const composition = await openComposition({
      content: createMemoryContentPort({
        categories: [
          { id: 'nature', displayName: 'Природа', description: 'Ліс і поле.', tone: 'loud' },
        ],
        words: [
          {
            kind: 'word',
            id: 'w_bir',
            lemma: 'бір',
            stress: [1],
            partOfSpeech: 'noun',
            primaryDefinition: 'Сосновий ліс.',
            extraDefinitions: [],
            examples: [],
            synonyms: [],
            antonyms: [],
            registers: [],
            categoryId: 'nature',
            rarity: 3,
            sources: [{ title: 'Словник' }],
            correctionIds: [],
            outOfGame: false,
            retired: false,
          },
        ],
      }),
      edition,
      userState,
      clock,
      random: { next: () => 0 },
    });
    await renderApp(
      { index: () => null, 'category-feed/[categoryId]': CategoryFeedScreen },
      {
        shell: testShell({
          userState: opened(userState),
          remoteSwitches: switchedTo(edition),
          composition: opened(composition),
        }),
        initialUrl: '/category-feed/nature?from=w_bir',
        insets: { top: 24, left: 0, right: 0, bottom: BUTTONS },
      },
    );
    await act(async () => {
      await jest.runAllTimersAsync();
    });
    await act(async () => {
      await fireEvent(screen.getByTestId('category-feed'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 560 } },
      });
      await jest.runAllTimersAsync();
    });

    expect(screen.getByTestId('category-feed-card-0-frame')).toHaveStyle({
      paddingBottom: BUTTONS + 12,
    });
  });
});
