import type { ShareCardContent } from '@slovo/core';
import {
  BadgeStamp,
  coreTokens,
  EditionProvider,
  EmptyState,
  EndOfCycleCard,
  MascotShownProvider,
  NewLevelScreen,
  OnboardingStep,
  ReduceMotionProvider,
  SplashOverlay,
  TokensProvider,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ShareCard } from '../share/ShareCard';
import { testStrings } from '../test-strings';

const strings = testStrings({
  endOfCycle: { title: 'You have seen every word', message: 'Swipe on to start again.' },
  onboarding: { skip: 'Skip', stepLabel: 'Step {step} of {total}' },
});

/** `children` under the Edition, with the Mascot on or off. */
async function draw(shown: boolean, children: ReactNode) {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <TokensProvider tokens={coreTokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <ReduceMotionProvider reduceMotion>
            <MascotShownProvider shown={shown}>{children}</MascotShownProvider>
          </ReduceMotionProvider>
        </EditionProvider>
      </TokensProvider>
    </SafeAreaProvider>,
  );
}

/** A Mascot slot the app hands in, found by its test id. */
const slot = <Text testID="slot-mascot">Mascot</Text>;
const slotAt = (_width: number) => slot;

const hidden = { includeHiddenElements: true };

const word: ShareCardContent = {
  shows: 'w1',
  overline: 'Word of the Day',
  label: 'Word of the Day. bustle, stress on u. noun. A fuss.',
  body: { kind: 'word', lemma: 'bústle', grammar: 'n. · coll.', definition: 'A fuss.' },
};

const places: readonly { name: string; view: ReactNode; mascot: string }[] = [
  { name: 'the end-of-Cycle card', view: <EndOfCycleCard />, mascot: 'mascot-waits' },
  {
    name: 'the share card',
    view: <ShareCard content={word} watermark="SLOVO" format="story" width={300} />,
    mascot: 'share-card-mascot',
  },
  {
    name: 'the Badge stamp',
    view: (
      <BadgeStamp
        shape="hexagon"
        symbol="7"
        name="A week"
        kicker="BADGE"
        line="A new Badge."
        doneLabel="DONE"
        mascot={slotAt}
        onClose={jest.fn()}
      />
    ),
    mascot: 'slot-mascot',
  },
  {
    name: 'the new Level screen',
    view: (
      <NewLevelScreen
        level={4}
        kicker="LEVEL"
        title="Level 4"
        line="A new Level!"
        doneLabel="DONE"
        mascot={slotAt}
        onClose={jest.fn()}
      />
    ),
    mascot: 'slot-mascot',
  },
  {
    name: 'an empty state',
    view: <EmptyState title="Nothing yet" message="Come back later." mascot={slotAt} />,
    mascot: 'slot-mascot',
  },
  {
    name: 'an onboarding step',
    view: (
      <OnboardingStep
        step={1}
        total={4}
        shout="HOLD!"
        onSkip={jest.fn()}
        footer={<Text>Take</Text>}
        mascot={slot}
      >
        <Text>Card</Text>
      </OnboardingStep>
    ),
    mascot: 'slot-mascot',
  },
];

describe('the Mascot switch', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it.each(places)('draws the Mascot in $name while it is on', async ({ view, mascot }) => {
    await draw(true, view);

    expect(screen.getByTestId(mascot, hidden)).toBeTruthy();
  });

  it.each(places)(
    'draws no Mascot, nor its place, in $name while it is off',
    async ({ view, mascot }) => {
      await draw(false, view);

      expect(screen.queryByTestId(mascot, hidden)).toBeNull();
    },
  );

  it('keeps the share card watermark at the right without the Mascot', async () => {
    await draw(false, <ShareCard content={word} watermark="SLOVO" format="story" width={300} />);

    const footer = screen.getByTestId('share-card-footer');
    expect(StyleSheet.flatten(footer.props['style'])).toMatchObject({
      justifyContent: 'flex-end',
    });
  });

  it.each([true, false])(
    'the splash jumps the Mascot in only while it is on (%s)',
    async (shown) => {
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
      await draw(shown, <SplashOverlay wordmark="SLOVO" tagline="rare words" onDone={jest.fn()} />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });

      expect(screen.queryByTestId('splash-mascot', hidden) !== null).toBe(shown);
    },
  );
});
