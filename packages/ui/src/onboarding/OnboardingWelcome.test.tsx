import { EditionProvider, OnboardingWelcome, type HeroWord } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const strings = testStrings({
  splash: { wordmark: 'SLOVO' },
  onboarding: {
    skip: 'Skip',
    stepLabel: 'Step {step} of {total}',
    welcome: {
      shout: 'WORD',
      start: 'Start',
      title: 'Rare words',
      subtitle: 'One a day',
      statistics: 'Anonymous statistics are on.',
    },
  },
});

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const hero: HeroWord = {
  lemma: 'hori\u0301zon',
  accessibilityLabel: 'horizon, stress on i',
  definition: 'The line where the sky meets the earth.',
};

async function renderWelcome(
  word: HeroWord | undefined,
  statisticsLine = false,
  { width, height } = { width: 390, height: 844 },
) {
  const handlers = { onStart: jest.fn(), onSkip: jest.fn() };
  await render(
    <SafeAreaProvider initialMetrics={{ ...metrics, frame: { x: 0, y: 0, width, height } }}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <OnboardingWelcome
          step={1}
          total={4}
          hero={word}
          statisticsLine={statisticsLine}
          {...handlers}
        />
      </EditionProvider>
    </SafeAreaProvider>,
  );
  return handlers;
}

describe('OnboardingWelcome', () => {
  it('shows the hero Word with its Definition, the promise and the first page dot', async () => {
    await renderWelcome(hero);

    expect(screen.getByLabelText('horizon, stress on i')).toBeTruthy();
    expect(screen.getByText('The line where the sky meets the earth.')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Rare words' })).toBeTruthy();
    expect(screen.getByText('One a day')).toBeTruthy();
    expect(screen.getByLabelText('Step 1 of 4')).toBeTruthy();
    expect(screen.queryByText('STEP 1 OF 4')).toBeNull();
  });

  it('leaves the hero Word out when there is none to show', async () => {
    await renderWelcome(undefined);

    expect(screen.queryByTestId('onboarding-hero-lemma')).toBeNull();
    expect(screen.queryByTestId('onboarding-hero-definition')).toBeNull();
    expect(screen.getByRole('header', { name: 'Rare words' })).toBeTruthy();
  });

  it('says the statistics are on in one line when told to, and nothing of them otherwise', async () => {
    await renderWelcome(hero, true);

    expect(screen.getByText('Anonymous statistics are on.')).toBeTruthy();

    await renderWelcome(hero, false);

    expect(screen.queryByText('Anonymous statistics are on.')).toBeNull();
  });

  it('starts on «start» and finishes on «skip»', async () => {
    const { onStart, onSkip } = await renderWelcome(hero);

    await fireEvent.press(screen.getByRole('button', { name: 'Start' }));

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onSkip).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));

    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  // Emulator look 27.12: at 360 × 640 three title lines pushed «Пізніше» under the navigation bar.
  it('sets the title smaller on the shortest window only, never on iPhone SE', async () => {
    const titleSize = async (frame: { width: number; height: number }) => {
      await renderWelcome(undefined, false, frame);
      const { style } = screen.getByRole('header', { name: 'Rare words' }).props as {
        style: StyleProp<TextStyle>;
      };
      return Number(StyleSheet.flatten(style)?.fontSize);
    };
    const board = await titleSize({ width: 390, height: 844 });
    expect(await titleSize({ width: 375, height: 667 })).toBe(board);
    expect(await titleSize({ width: 360, height: 640 })).toBeCloseTo(board * 0.82);
  });
});
