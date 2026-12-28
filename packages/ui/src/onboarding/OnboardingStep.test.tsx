import {
  coreTokens,
  EditionProvider,
  OnboardingStep,
  OnboardingSteps,
  OnboardingWelcome,
  TokensProvider,
} from '@slovo/ui';
import { capitalMarkRoom } from '@slovo/ui/tokens';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

const strings = testStrings({
  splash: { wordmark: 'SLOVO' },
  onboarding: {
    skip: 'Skip',
    exit: 'To words',
    stepLabel: 'Step {step} of {total}',
    welcome: { shout: 'WORD', start: 'Start', title: 'Rare words', subtitle: 'One a day' },
  },
});

interface Metrics {
  frame: { x: number; y: number; width: number; height: number };
  insets: { top: number; left: number; right: number; bottom: number };
}

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
/** The phone the board is drawn on, with its notch and home indicator. */
const notched: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};
/** The smallest phone: iPhone SE. */
const small: Metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

async function renderWelcome(on: Metrics = metrics, step = 1) {
  await render(
    <SafeAreaProvider initialMetrics={on}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <OnboardingWelcome
          step={step}
          total={4}
          hero={undefined}
          statisticsLine={false}
          onStart={jest.fn()}
          onSkip={jest.fn()}
        />
      </EditionProvider>
    </SafeAreaProvider>,
  );
}

/** How far the step's content is from its place, sideways, and how opaque. */
function stepNow(): { aside: number; opacity: number } {
  // The intro moves as a whole; any other step slides its content in over a ground that stands.
  const sliding = screen.queryByTestId('onboarding-sliding', { includeHiddenElements: true });
  const style = getAnimatedStyle(sliding ?? screen.getByTestId('onboarding')) as {
    transform?: { translateX: number }[];
    opacity?: number;
  };
  return { aside: style.transform?.[0]?.translateX ?? 0, opacity: style.opacity ?? 1 };
}

/** How far the shout word is from its place, sideways. */
function shoutAside(): number {
  const style = getAnimatedStyle(screen.getByTestId('onboarding-shout')) as {
    transform?: { translateX?: number }[];
  };
  return style.transform?.[0]?.translateX ?? 0;
}

/** A view's own numeric style, flattened, with what its animated style draws now. */
function styleOf(testID: string): Record<string, unknown> {
  const element = screen.getByTestId(testID);
  const flat = StyleSheet.flatten(element.props['style']) as Record<string, unknown>;
  const animated = ['onboarding-hero', 'onboarding-art', 'onboarding-shout'].includes(testID);
  return animated ? { ...flat, ...getAnimatedStyle(element) } : flat;
}

/** On the screen: how much the red top's art is scaled, and the highest point of the turned shout word. */
function shoutOnScreen(): { scale: number; highest: number } {
  const art = styleOf('onboarding-art');
  const transform = art['transform'] as { scale: number }[];
  const scale = transform[0]?.scale ?? 1;
  const shout = styleOf('onboarding-shout');
  const width = Number(art['width']) - Number(shout['left']) - Number(shout['right']);
  // Turned 8° about its middle, the word's right end rises by half its width times sin 8°.
  const rise = (width / 2) * Math.sin((8 * Math.PI) / 180);
  return { scale, highest: scale * (Number(shout['top']) - rise) };
}

/** Lets the given milliseconds pass on the faked timers. */
async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

function reduceMotion(on: boolean) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(on);
}

// The animation audit (O5): an onboarding step comes in within 300 ms.
describe('An onboarding step', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    reduceMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('moves VoiceOver to a later step once it has slid in, not while it is still clear', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockReturnValue();
    focus.mockClear();
    await renderWelcome(metrics, 2);
    await pass(150);

    expect(focus).not.toHaveBeenCalled();

    await pass(150);

    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0]?.[1]).toBe('focus');
  });

  it('names its «Skip» to VoiceOver in the Edition’s words', async () => {
    await renderWelcome();

    expect(screen.getByTestId('onboarding-skip')).toHaveProp('accessibilityLabel', 'Skip');
  });

  it('offers «To words» beside «Skip» only with an exit, each calling its own', async () => {
    const onSkip = jest.fn();
    const onExit = jest.fn();
    const step = (exit?: () => void) => (
      <SafeAreaProvider initialMetrics={metrics}>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <OnboardingStep step={2} total={4} shout="GO" onSkip={onSkip} onExit={exit} footer={null}>
            <Text>Body</Text>
          </OnboardingStep>
        </EditionProvider>
      </SafeAreaProvider>
    );
    const { rerender } = await render(step());
    expect(screen.queryByTestId('onboarding-exit')).toBeNull();

    await rerender(step(onExit));
    await fireEvent.press(screen.getByRole('button', { name: 'To words' }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onSkip).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('slides in from the side in 300 ms', async () => {
    await renderWelcome();
    await pass(150);

    expect(stepNow().aside).toBeGreaterThan(0);

    await pass(150);

    expect(stepNow()).toEqual({ aside: 0, opacity: 1 });
  });

  it('stands on an opaque ground with its red top from its first frame, the Feed behind never blinking through', async () => {
    await renderWelcome();

    const ground: unknown = StyleSheet.flatten(screen.getByTestId('onboarding').props['style']);
    expect(ground).toMatchObject({ backgroundColor: expect.stringMatching(/^#/) });
    expect(getAnimatedStyle(screen.getByTestId('onboarding')).opacity ?? 1).toBe(1);
    expect(stepNow().opacity).toBeLessThan(1);
  });

  it('shows its content from its first frame, so no empty one stands between two steps', async () => {
    await renderWelcome();

    expect(stepNow().opacity).toBeGreaterThan(0.2);
  });

  it('fades in where it is, with Reduce Motion', async () => {
    reduceMotion(true);
    await renderWelcome();
    await pass(150);

    expect(stepNow().aside).toBe(0);
    expect(stepNow().opacity).toBeGreaterThan(0);
    expect(stepNow().opacity).toBeLessThan(1);

    await pass(150);

    expect(stepNow()).toEqual({ aside: 0, opacity: 1 });
  });

  it('flies its shout word in from the left in 600 ms', async () => {
    await renderWelcome();
    await pass(50);

    expect(screen.getByText('WORD')).toBeTruthy();
    expect(shoutAside()).toBeLessThan(0);

    await pass(550);

    expect(shoutAside()).toBeCloseTo(0);
  });

  it("draws its shout word in the board's ink on the red in the dark Theme too", async () => {
    await render(
      <TokensProvider tokens={coreTokens} colorScheme="dark">
        <SafeAreaProvider initialMetrics={metrics}>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <OnboardingWelcome
              step={1}
              total={4}
              hero={undefined}
              statisticsLine={false}
              onStart={jest.fn()}
              onSkip={jest.fn()}
            />
          </EditionProvider>
        </SafeAreaProvider>
      </TokensProvider>,
    );

    expect(screen.getByText('WORD')).toHaveStyle({ color: coreTokens.colors.light.ink });
  });

  it('keeps its shout word in place, with Reduce Motion', async () => {
    reduceMotion(true);
    await renderWelcome();
    await pass(150);

    expect(shoutAside()).toBeCloseTo(0);
  });

  it('starts no fly-in before the system says whether Reduce Motion is on', async () => {
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockReturnValue(new Promise<boolean>(() => undefined));
    await renderWelcome();
    await pass(150);

    expect(shoutAside()).toBeCloseTo(0);
  });

  // Audit C15: the shout word was cut to one letter and «…».
  it('draws its whole shout word, smaller when it is wider than the top, at any text size', async () => {
    await renderWelcome();
    const word = screen.getByTestId('onboarding-shout-word');
    const line = word.parent;
    if (line === null) throw new Error('The shout word has no line around it');
    await fireEvent(line, 'layout', { nativeEvent: { layout: { width: 380 } } });
    // The word measured at full size: twice as wide as the top has room for, less a point.
    const measured = screen
      .getAllByText('WORD', { includeHiddenElements: true })
      .find((text) => text !== word);
    if (measured === undefined) throw new Error('The shout word is not measured');
    await fireEvent(measured, 'textLayout', { nativeEvent: { lines: [{ width: 758 }] } });

    expect(word).toHaveTextContent('WORD');
    expect(word.props['numberOfLines']).toBeUndefined();
    expect(word.props['maxFontSizeMultiplier']).toBe(1);
    expect(word).toHaveStyle({ fontSize: 168 / 2 });
    expect(word).not.toHaveStyle({ opacity: 0 });
  });

  it('keeps a shout of two words on one line, held by a no-break space', async () => {
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <OnboardingStep step={1} total={4} shout="ON SHOW!" onSkip={jest.fn()} footer={null}>
            <Text>Content</Text>
          </OnboardingStep>
        </EditionProvider>
      </SafeAreaProvider>,
    );

    expect(screen.getByTestId('onboarding-shout-word').props['children']).toBe('ON\u00A0SHOW!');
  });

  // Shot pass on #1512: under a notch the turned word rose into the skip button and covered it.
  it.each([
    ['under a notch', notched],
    ['on the smallest phone', small],
  ])('keeps its shout word under its skip button %s', async (_, on) => {
    await renderWelcome(on);
    const skipRowBottom = on.insets.top + 44;
    expect(shoutOnScreen().highest).toBeGreaterThanOrEqual(skipRowBottom);
  });

  // App pass 27.11 (B2): «ГРАЙ!» and «ДЗИНЬ!» ran into «Пропустити»: the marks over the capitals
  // rise above the word's line, which the room under the skip button left out.
  it.each([
    ['under a notch', notched],
    ['on the smallest phone', small],
  ])('keeps the marks over its shrunk shout word under its skip button %s', async (_, on) => {
    await renderWelcome(on);
    // The word shrunk to half its size to fit across the top.
    await fireEvent(screen.getByTestId('onboarding-shout'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 340, height: 151 / 2 } },
    });
    const room = capitalMarkRoom('stepShout', coreTokens, {
      fontSize: 168 / 2,
      lineHeight: 151 / 2,
    });
    const { scale, highest } = shoutOnScreen();
    expect(room).toBeGreaterThan(0);
    expect(highest - scale * room).toBeGreaterThan(on.insets.top + 44 - 0.01);
  });

  it("draws its red top as the board on the board's phone", async () => {
    await renderWelcome(notched);
    expect(styleOf('onboarding-hero')['height']).toBe(440);
    expect(shoutOnScreen().scale).toBe(1);
  });

  // Owner test pass B-002: the main button sat the home indicator's height above the board's place.
  it("puts its buttons as far from the screen's bottom edge as the board", async () => {
    await renderWelcome(notched);
    expect(styleOf('onboarding')['paddingBottom'] ?? 0).toBe(0);
    expect(styleOf('onboarding-footer')['paddingBottom']).toBe(40);
  });

  it('keeps its buttons above the home indicator when it is taller than the board leaves', async () => {
    await renderWelcome({ ...notched, insets: { ...notched.insets, bottom: 48 } });
    expect(styleOf('onboarding-footer')['paddingBottom']).toBe(48);
  });

  // Owner test pass B-001: the shout word ran into the screen's left edge and was cut.
  it("insets its shout word from the screen's left edge", async () => {
    await renderWelcome(notched);
    expect(Number(styleOf('onboarding-shout')['left'])).toBeGreaterThan(0);
  });

  // Shot pass on #1512: on iPhone SE the full red top left room for the title alone.
  it("leaves the content the board's room on the smallest phone, its red top drawn smaller", async () => {
    await renderWelcome(small);
    const hero = Number(styleOf('onboarding-hero')['height']);
    // The board leaves 844 − 34 − 440 points under its red top for the content and buttons.
    expect(small.frame.height - small.insets.bottom - hero).toBeGreaterThanOrEqual(370);
    expect(shoutOnScreen().scale).toBeCloseTo(hero / 440);
  });

  // App pass 06.12: on iPhone SE the last answer of the level step was cut at the bottom.
  it('packs its buttons closer, with less room under them, on the smallest phone', async () => {
    await renderWelcome(small);
    expect(styleOf('onboarding-footer')['gap']).toBe(8);
    expect(styleOf('onboarding-footer')['paddingBottom']).toBe(24);
  });

  it("keeps the board's room between and under its buttons on the board's phone", async () => {
    await renderWelcome(notched);
    expect(styleOf('onboarding-footer')['gap']).toBe(12);
  });

  it('lets its red top get shorter on the smallest phone, so a step of five answers shows whole', async () => {
    await renderWelcome(small);
    // A step of five answers: its dots and question, then five answers and the later button scrolled under them.
    await fireEvent(screen.getByTestId('onboarding-footer'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 353 } },
    });
    await fireEvent(screen.getByTestId('onboarding-content'), 'contentSizeChange', 375, 86 + 353);
    await pass(16);
    const hero = Number(styleOf('onboarding-hero')['height']);
    expect(hero).toBeLessThan(260);
    expect(hero + 86 + 353).toBeLessThanOrEqual(small.frame.height);
  });

  // Visual audit t8 (#1532): the first Word's card ran under «Далі», its quote out of sight.
  describe('with content taller than the room under its red top', () => {
    /** Lays out the step's buttons and content at the given heights. */
    async function layOut({ footer, content }: { footer: number; content: number }) {
      await fireEvent(screen.getByTestId('onboarding-footer'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: footer } },
      });
      await fireEvent(screen.getByTestId('onboarding-content'), 'contentSizeChange', 390, content);
      // The red top stands at its height from the next frame.
      await pass(16);
    }
    const room = notched.frame.height - notched.insets.bottom;

    it('draws its red top shorter, so the whole content shows above the buttons', async () => {
      await renderWelcome(notched);
      await layOut({ footer: 108, content: 400 });
      const hero = Number(styleOf('onboarding-hero')['height']);
      expect(hero + 400 + 108).toBe(room);
      expect(shoutOnScreen().scale).toBeCloseTo(hero / 440);
    });

    it('keeps a red top that holds its art, and lets the rest of the content scroll', async () => {
      await renderWelcome(notched);
      await layOut({ footer: 108, content: 1000 });
      expect(styleOf('onboarding-hero')['height']).toBe(260);
    });

    it("keeps the board's red top when the content fits under it", async () => {
      await renderWelcome(notched);
      await layOut({ footer: 108, content: 200 });
      expect(styleOf('onboarding-hero')['height']).toBe(440);
    });
  });

  // Owner check 30.11: on iPhone SE at the largest text size the «Рівень» buttons took all the
  // room under the red top, and the dots and the question had none.
  describe('with buttons that leave the content no room under the red top', () => {
    async function layOutButtons(height: number) {
      await fireEvent(screen.getByTestId('onboarding-footer'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 375, height } },
      });
    }

    it('scrolls its buttons after the content, the dots and the question first', async () => {
      await renderWelcome(small);
      await layOutButtons(420);
      const content = within(screen.getByTestId('onboarding-content'));
      expect(content.getByTestId('onboarding-progress')).toBeTruthy();
      expect(content.getByTestId('onboarding-footer')).toBeTruthy();
    });

    it('keeps its buttons pinned under the content when they leave it room', async () => {
      await renderWelcome(small);
      await layOutButtons(108);
      const content = within(screen.getByTestId('onboarding-content'));
      expect(content.queryByTestId('onboarding-footer')).toBeNull();
      expect(screen.getByTestId('onboarding-footer')).toBeTruthy();
    });
  });
});

// Owner's video on iPhone SE, 26.12: while the red top grew, the shout word broke in two lines
// («ГОЛО / С», «РІВЕНЬ / ?»), as the art's width shrank under a word fitted to another width.
describe('An onboarding step whose red top goes from the step before’s height to its own', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    reduceMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function stepOf(step: number) {
    return (
      <SafeAreaProvider initialMetrics={small}>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <OnboardingSteps>
            <OnboardingStep
              key={step}
              step={step}
              total={4}
              shout="WORD"
              onSkip={jest.fn()}
              footer={null}
            >
              <Text>Content</Text>
            </OnboardingStep>
          </OnboardingSteps>
        </EditionProvider>
      </SafeAreaProvider>
    );
  }

  /** Lays out the step's buttons and content, and lets its red top start. */
  async function layOut(content: number) {
    await fireEvent(screen.getByTestId('onboarding-footer'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 108 } },
    });
    await fireEvent(screen.getByTestId('onboarding-content'), 'contentSizeChange', 375, content);
    await pass(16);
  }

  /** The width the art, and the shout word's line in it, is laid out at now. */
  function laidWidth(): number {
    return Number(styleOf('onboarding-art')['width']);
  }

  it.each([
    ['grows', 400, 100],
    ['shrinks', 100, 400],
  ])(
    'lays its shout word out once at its own width while its red top %s',
    async (_, before, own) => {
      const view = await render(stepOf(1));
      await layOut(before);
      await pass(500);
      await view.rerender(stepOf(2));
      await layOut(own);
      const heights: number[] = [];
      const widths: number[] = [];
      for (let frame = 0; frame < 5; frame += 1) {
        heights.push(Number(styleOf('onboarding-hero')['height']));
        widths.push(laidWidth());
        await pass(100);
      }
      await pass(100);
      const end = laidWidth();

      // The red top moves, and the art's laid-out width stands at its end from the first frame.
      expect(new Set(heights).size).toBeGreaterThan(2);
      expect(widths.every((width) => width === end)).toBe(true);
      expect(end).toBeCloseTo((375 * 440) / Number(styleOf('onboarding-hero')['height']));
    },
  );
});

describe('The first Word’s step, which opens at once under a red band', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    reduceMotion(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  async function renderIntro(on: Metrics = small) {
    await render(
      <SafeAreaProvider initialMetrics={on}>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <OnboardingStep
            step={2}
            total={4}
            shout="HOLD!"
            onSkip={jest.fn()}
            footer={<Text>Take</Text>}
            intro
            testID="onboarding"
          >
            <Text>Card</Text>
          </OnboardingStep>
        </EditionProvider>
      </SafeAreaProvider>,
    );
  }

  // On iPhone SE: «Пропустити»'s row under the status bar, and the wedge's cut.
  const band = small.insets.top + 44 + 24;

  it('shows its band, its content and its buttons from its first frame, nothing moving', async () => {
    await renderIntro();

    expect(stepNow()).toEqual({ aside: 0, opacity: 1 });
    expect(styleOf('onboarding-hero')['height']).toBe(band);
    expect(screen.getByText('Card', { includeHiddenElements: false })).toBeTruthy();
    expect(screen.getByText('Take', { includeHiddenElements: false })).toBeTruthy();
    expect(screen.getByTestId('onboarding-skip')).toBeTruthy();
    await pass(600);
    expect(stepNow()).toEqual({ aside: 0, opacity: 1 });
  });

  it('shouts no word and shows no Mascot on its band', async () => {
    await renderIntro();

    expect(screen.queryByText('HOLD!', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId('onboarding-art', { includeHiddenElements: true })).toBeNull();
  });
});
