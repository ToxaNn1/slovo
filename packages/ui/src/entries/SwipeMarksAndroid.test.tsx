import type { EntryFeedCard, Haptics } from '@slovo/core';
import { EditionProvider, EntryCard, HapticsProvider, UndoToastProvider } from '@slovo/ui';
import { swipeStampLayout } from '@slovo/ui/tokens';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, within } from '@testing-library/react-native';
import { Dimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { testStrings } from '../test-strings';

// Drawn as on Android, whose file Metro alone takes (`platform-os.ts`).
jest.mock('../tokens/platform-os', () => ({ drawnOn: 'android' }));

const strings = testStrings({
  idiomCard: {
    tabs: { essence: 'Essence', origin: 'Origin', example: 'Example' },
    idiomTypes: { idiom: 'idiom', placeName: 'place name', proverb: 'proverb' },
    heading: '{expression}, {type}',
    etymology: 'Origin',
    source: 'Source: {source}',
  },
  knowledge: {
    known: 'Known',
    unknown: 'Unknown',
    review: 'Review',
    swipe: {
      edges: { known: 'KNOW', unknown: "DON'T KNOW" },
      stamps: { known: '✓ KNOW', unknown: '✗ NEW', correctionKnown: '✓ I SAY IT RIGHT' },
      toasts: {
        known: 'Marked: known',
        unknown: 'Marked: unknown',
        correctionKnown: 'Marked: I say it right',
      },
      undo: 'Undo',
    },
  },
});

const card: EntryFeedCard = {
  kind: 'idiom',
  entryId: 'c1',
  model: {
    kind: 'idiom',
    idiomId: 'c1',
    expression: 'Berdychiv',
    idiomType: 'placeName',
    primaryDefinition: 'A town in the Zhytomyr region.',
    extraDefinitions: [],
    examples: [],
    etymology: 'Named after the Berdy tribe.',
    sourceNames: [],
  },
};

const haptics: Haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

const window = Dimensions.get('window');

async function renderMarked(size: { width: number; height: number }, under?: number) {
  Dimensions.set({ window: { ...window, ...size } });
  await render(
    <GestureHandlerRootView>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <HapticsProvider haptics={haptics}>
          <UndoToastProvider>
            <EntryCard
              card={card}
              page={{ testID: 'page', ...(under !== undefined && { under }) }}
              slots={{
                corner: null,
                swipe: { mark: 'known', onMark: () => undefined, onUndo: () => undefined },
              }}
            />
          </UndoToastProvider>
        </HapticsProvider>
      </EditionProvider>
    </GestureHandlerRootView>,
  );
}

afterEach(() => {
  Dimensions.set({ window });
});

// «Суфлер» on a 360 × 640 phone: its tab had room for one line, and opened into its scroll.
describe('a card that fills its page on Android', () => {
  it.each([
    { phone: 'shorter than the iPhone SE', size: { width: 360, height: 640 }, room: 0, foot: 12 },
    { phone: 'as tall as the iPhone SE', size: { width: 375, height: 667 }, room: 40, foot: 24 },
  ])('leaves $room points under it on a phone $phone', async ({ size, room, foot }) => {
    await renderMarked(size);

    expect(screen.getByTestId('swipe-frame')).toHaveStyle({ paddingBottom: room });
    expect(screen.getByTestId('page-frame')).toHaveStyle({ paddingBottom: foot });
    // The stamp hangs off the card, not the page: it keeps its place over the tab
    // names, and with less room under the card it does not come down onto them.
    expect(within(screen.getByTestId('swipe-card')).getByTestId('swipe-stamp')).toHaveStyle({
      bottom: swipeStampLayout.raised,
    });
  });

  // A list's Feed has no tab bar: Android's three navigation buttons lie over its foot.
  it('stands over the navigation buttons where no tab bar is under it', async () => {
    await renderMarked({ width: 360, height: 640 }, 48);

    expect(screen.getByTestId('page-frame')).toHaveStyle({ paddingBottom: 60 });
  });
});
