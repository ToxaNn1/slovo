import type { KnowledgeMark } from '@slovo/core';
import type { WordFeedCard } from '@slovo/core/testing';
import {
  EditionProvider,
  EntryCard,
  EntryDetails,
  FeedGround,
  HapticsProvider,
  UndoToastProvider,
  useOverCardFrameRef,
  useUndoToast,
  WordChipBack,
  type EntryCardSlots,
  type WordChip,
  type WordChipsSlot,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ComponentRef } from 'react';
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';

import { FeedPage, type PagePhase } from '../primitives/FeedPage';
import { layOutRoom, measureLines } from '../primitives/text-fit.testing';
import { widthScale } from '../primitives/TextFit';
import { OverCardToasts, useToastFloorRef } from '../primitives/UndoToast';
import { testStrings } from '../test-strings';
import { minTouchTarget, roleSize, space } from '../tokens';

const strings = testStrings({
  wordCard: {
    tabs: { essence: 'Essence', example: 'Example', links: 'Links', history: 'History' },
    tabMore: 'More',
    tabLess: 'Less',
    partsOfSpeech: { noun: { short: 'n.', full: 'noun' } },
    genders: {},
    partOfSpeechWithGender: '{partOfSpeech}, {gender}',
    registers: {
      dialectal: { short: 'dial.', full: 'dialectal' },
      bookish: { short: 'book.', full: 'bookish' },
    },
    registerWithRegion: '{register}, {region}',
    category: 'Category: {category}',
    linkLabels: {
      synonyms: { one: 'Synonym', many: 'Synonyms' },
      antonyms: { one: 'Antonym', many: 'Antonyms' },
    },
    example: '{text}',
    stress: 'stress on {vowels}',
    stressOr: 'or',
    chips: { hint: 'Turns the card', back: 'Back to {word}' },
  },
  knowledge: {
    swipe: {
      edges: { known: 'KNOW', unknown: "DON'T KNOW" },
      stamps: { known: '✓ KNOW', unknown: '✗ NEW' },
      toasts: { known: 'Marked: known', unknown: 'Marked: unknown' },
      undo: 'Undo',
    },
  },
});

const word: WordFeedCard = {
  kind: 'word',
  entryId: 'w1',
  model: {
    kind: 'word',
    wordId: 'w1',
    lemma: 'ray',
    stressedVowels: [],
    partOfSpeech: 'noun',
    gender: undefined,
    primaryDefinition: 'A flat fish.',
    example: undefined,
    synonyms: [
      { text: 'skate', wordId: 'w2' },
      { text: 'flatfish', wordId: undefined },
    ],
    antonyms: ['shark'],
    registers: ['dialectal'],
    region: undefined,
    history: undefined,
    categoryId: 'sea',
    categoryName: 'Sea',
    details: undefined,
    linkedCorrections: [],
    synonymRow: undefined,
    sourceNames: [],
  },
};

const lastHopped: WordChipsSlot['hop']['last'] = { current: undefined };
const onOpened = jest.fn();
const onMark = jest.fn<(mark: KnowledgeMark) => void>();
const onOpenWord = jest.fn<(wordId: string) => void>();
const focused = jest.fn<(testID: unknown) => void>();

const titleOf = (chip: WordChip) => (chip.kind === 'synonym' ? chip.text : chip.kind);

interface Shown {
  readonly phase?: PagePhase;
  readonly held?: boolean;
  readonly opened?: number | undefined;
  readonly roll?: () => number;
  readonly ownWords?: boolean;
  /** The switch `wordChips`. */
  readonly on?: boolean;
  readonly look?: 'card' | 'details';
  readonly card?: typeof word;
  readonly mark?: KnowledgeMark;
  /** Over a Feed Background, where the chips are one quiet line. */
  readonly onPhoto?: boolean;
}

function slotsOf({ held = false, roll = () => 0.9, ownWords = true, on = true, ...shown }: Shown) {
  const opened = 'opened' in shown ? shown.opened : 0;
  const slots: EntryCardSlots = {
    corner: undefined,
    swipe: { mark: shown.mark, onMark, onUndo: jest.fn() },
    chips: on
      ? {
          renderBack: (chip, calls) => (
            <WordChipBack
              word="ray"
              kind="Kind"
              title={`About ${titleOf(chip)}`}
              texts={[]}
              onBack={calls.onBack}
              buttons={[
                {
                  label: 'Open',
                  testID: 'open-word',
                  onPress: () => calls.onOpenWord?.('w2'),
                },
              ]}
            />
          ),
          onOpened,
          ownWords,
          hop: { opened, held, last: lastHopped, roll },
        }
      : undefined,
  };
  return slots;
}

const haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

function Shown(shown: Shown) {
  const { phase = 'current', look = 'card', card = word, onPhoto = false } = shown;
  const slots = slotsOf(shown);
  return (
    <GestureHandlerRootView>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <HapticsProvider haptics={haptics}>
          <UndoToastProvider>
            <FeedGround photo={onPhoto ? { source: 7, brightest: 0.85 } : undefined}>
              <FeedPage page={{ phase }}>
                {look === 'card' ? (
                  <EntryCard card={card} slots={slots} onOpenWord={onOpenWord} />
                ) : (
                  <EntryDetails
                    card={card}
                    slots={slots}
                    onOpenWord={onOpenWord}
                    back="Back"
                    onBack={jest.fn()}
                    topInset={0}
                    bottomInset={0}
                  />
                )}
              </FeedPage>
            </FeedGround>
          </UndoToastProvider>
        </HapticsProvider>
      </EditionProvider>
    </GestureHandlerRootView>
  );
}

const hidden = { includeHiddenElements: true };

/** Lets time pass in short steps, so what one timer renders starts its motion before the next. */
async function pass(ms: number) {
  for (let left = ms; left >= 0; left -= STEP)
    await act(async () => {
      await jest.advanceTimersByTimeAsync(Math.min(left, STEP));
    });
}
const STEP = 50;

async function show(shown: Shown = {}) {
  await render(<Shown {...shown} />);
  await pass(0);
  await fireEvent(screen.getByTestId('swipe-card', hidden), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 600 } },
  });
  return {
    become: async (next: Shown) => {
      await screen.rerender(<Shown {...shown} {...next} />);
    },
  };
}

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));

/** Turns the card with a chip and waits for the turn to end. */
async function turn(testID: string) {
  await press(testID);
  await pass(400);
}

async function swipeRight() {
  await act(() => {
    fireGestureHandler(getByGestureTestId('entry-card-side-swipe'), [
      { state: State.BEGAN, translationX: 0, velocityX: 0 },
      { state: State.ACTIVE, translationX: 8, velocityX: 0 },
      { state: State.ACTIVE, translationX: 160, velocityX: 0 },
      { state: State.END, translationX: 160, velocityX: 0 },
    ]);
  });
  await pass(500);
}

const lemmaActions = () =>
  (
    (screen.getByTestId('word-lemma', hidden).props['accessibilityActions'] ?? []) as {
      name: string;
    }[]
  ).map(({ name }) => name);

/** How far the chip stands off its place and how lit up it is. */
function signalOf(testID: string) {
  const chip = screen.getByTestId(testID, hidden);
  // Over a Feed Background the text moves inside its touch target, else the whole tile does.
  const [inside] = chip.children;
  let around =
    inside !== undefined && typeof inside !== 'string' && y(inside) !== undefined
      ? inside
      : chip.parent;
  while (around !== null && y(around) === undefined) around = around.parent;
  if (around === null) throw new Error(`No moving tile around ${testID}`);
  const glow = around.children.at(-1);
  if (glow === undefined || typeof glow === 'string') throw new Error(`No glow in ${testID}`);
  const { opacity } = getAnimatedStyle(glow) as { opacity?: number };
  return { y: y(around), light: opacity };
}

function y(element: ReturnType<typeof screen.getByTestId>): number | undefined {
  const { transform } = getAnimatedStyle(element) as { transform?: { translateY?: number }[] };
  return Array.isArray(transform)
    ? transform.find((step) => step.translateY !== undefined)?.translateY
    : undefined;
}

const AT_REST = { y: 0, light: 0 };
const CHIPS = ['word-register-dialectal', 'word-category', 'word-part-of-speech'];
/** The chips that move or shine now. */
const signalled = () =>
  CHIPS.filter((testID) => {
    const signal = signalOf(testID);
    return signal.y !== 0 || signal.light !== 0;
  });

let reduceMotion: boolean;

beforeEach(() => {
  jest.useFakeTimers();
  reduceMotion = false;
  lastHopped.current = undefined;
  jest.clearAllMocks();
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockImplementation(() => Promise.resolve(reduceMotion));
  jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation((element, event) => {
    if (event !== 'focus' || typeof element !== 'object') return;
    const { props } = element as { props?: { accessibilityLabel?: unknown } };
    focused(props?.accessibilityLabel);
  });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("the turn of a Word's card", () => {
  it.each([
    ['word-category', 'About category'],
    ['word-part-of-speech', 'About partOfSpeech'],
    ['word-register-dialectal', 'About register'],
  ])('turns to the back of %s and counts it', async (chip, title) => {
    await show();
    expect(screen.queryByTestId('card-back', hidden)).toBeNull();

    await turn(chip);

    expect(screen.getByRole('header', { name: title })).toBeTruthy();
    expect(onOpened).toHaveBeenCalledTimes(1);
    // The front is out of reach under the back.
    expect(screen.queryByTestId('word-lemma')).toBeNull();
    expect(screen.getByTestId('word-lemma', hidden)).toBeTruthy();
  });

  it('turns in place about its upright axis, one side shown at a time', async () => {
    await show();
    await press('word-category');
    await pass(48);
    const early = getAnimatedStyle(screen.getByTestId('card-front', hidden));
    await pass(400);

    expect(early).toMatchObject({ opacity: 1 });
    expect(getAnimatedStyle(screen.getByTestId('card-front', hidden))).toMatchObject({
      opacity: 0,
    });
    expect(getAnimatedStyle(screen.getByTestId('card-back'))).toMatchObject({
      opacity: 1,
      transform: [expect.anything(), { rotateY: '0deg' }],
    });
  });

  it('comes back to the tab it left, the back gone 350 ms later and VoiceOver on the chip', async () => {
    await show();
    await press('word-tab-links');
    const chip = { props: { accessibilityLabel: 'the chip' } };
    await fireEvent.press(screen.getByTestId('word-synonyms-skate'), { currentTarget: chip });
    await pass(400);
    expect(screen.getByRole('header', { name: 'About skate' })).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Back to Ray' }));
    await pass(300);
    expect(screen.queryByTestId('card-back')).toBeNull();
    expect(screen.getByTestId('card-back', hidden)).toBeTruthy();
    await pass(60);

    expect(screen.queryByTestId('card-back', hidden)).toBeNull();
    expect(screen.getByRole('tab', { selected: true })).toHaveProp('accessibilityLabel', 'Links');
    expect(focused).toHaveBeenLastCalledWith('the chip');
  });

  it("moves VoiceOver to the back's heading once the card is turned", async () => {
    await show();
    await press('word-category');
    await pass(300);
    expect(focused).not.toHaveBeenCalled();
    await pass(60);

    expect(focused.mock.calls).toEqual([['About category']]);
  });

  it('takes no Knowledge Mark on the back and takes it again on the front', async () => {
    await show();
    expect(lemmaActions()).toEqual(['known', 'unknown']);
    await turn('word-category');

    await swipeRight();
    expect(onMark).not.toHaveBeenCalled();
    expect(
      screen.getByRole('header', { name: 'About category' }).props['accessibilityActions'] ?? [],
    ).toEqual([]);

    await turn('word-chip-back-front');
    expect(lemmaActions()).toEqual(['known', 'unknown']);
    await swipeRight();
    expect(onMark.mock.calls).toEqual([['known']]);
  });

  it('shows its stamp only once it is front up again', async () => {
    await show({ mark: 'known' });
    expect(screen.getByTestId('swipe-stamp', hidden)).toBeTruthy();
    await turn('word-category');
    expect(screen.queryByTestId('swipe-stamp', hidden)).toBeNull();

    await press('word-chip-back-front');
    await pass(300);
    expect(screen.queryByTestId('swipe-stamp', hidden)).toBeNull();
    await pass(100);
    expect(screen.getByTestId('swipe-stamp', hidden)).toBeTruthy();
  });

  it('is front up again after its page left the screen', async () => {
    const { become } = await show();
    await turn('word-category');

    await become({ phase: 'leaving' });
    expect(screen.getByTestId('card-back')).toBeTruthy();
    await become({ phase: 'waiting' });
    await become({ phase: 'current' });

    expect(screen.queryByTestId('card-back', hidden)).toBeNull();
    expect(screen.getByTestId('word-lemma')).toBeTruthy();
    expect(getAnimatedStyle(screen.getByTestId('card-front'))).toMatchObject({ opacity: 1 });
  });

  it("opens a Word from the back as the card's links do", async () => {
    await show();
    await turn('word-category');
    await press('open-word');

    expect(onOpenWord.mock.calls).toEqual([['w2']]);
  });

  it('fades the sides under Reduce Motion, nothing turned', async () => {
    reduceMotion = true;
    await show();
    await turn('word-category');

    expect(getAnimatedStyle(screen.getByTestId('card-back'))).toMatchObject({
      opacity: 1,
      transform: [],
    });
    expect(getAnimatedStyle(screen.getByTestId('card-front', hidden))).toMatchObject({
      opacity: 0,
      transform: [],
    });
  });

  it('turns the card of the Entry screen too', async () => {
    await show({ look: 'details' });
    await pass(100);
    await turn('word-category');
    expect(screen.getByRole('header', { name: 'About category' })).toBeTruthy();
    await swipeRight();
    expect(onMark).not.toHaveBeenCalled();

    await turn('word-chip-back-front');
    expect(screen.queryByTestId('card-back', hidden)).toBeNull();
    expect(screen.getByTestId('word-lemma')).toBeTruthy();
  });
});

describe('which labels are Word Chips', () => {
  it.each([true, false])(
    'draws a Synonym SLOVO has no Word for as a chip only with Own Words (%s)',
    async (ownWords) => {
      await show({ ownWords });
      await press('word-tab-links');

      expect(screen.getByRole('button', { name: 'skate' })).toBeTruthy();
      const absent = screen.queryByRole('button', { name: 'flatfish' });
      if (ownWords) {
        expect(absent).not.toBeNull();
        await turn('word-synonyms-flatfish');
        expect(screen.getByRole('header', { name: 'About flatfish' })).toBeTruthy();
      } else {
        expect(absent).toBeNull();
        expect(screen.getByText('flatfish')).toBeTruthy();
      }
    },
  );

  it('leaves the antonyms plain', async () => {
    await show();
    await press('word-tab-links');

    expect(screen.getByText('shark')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'shark' })).toBeNull();
  });

  it('keeps the card as it was without the chips', async () => {
    await show({ on: false });

    for (const chip of CHIPS) await press(chip);
    await pass(5000);
    expect(screen.queryByRole('button', { name: 'Category: Sea' })).toBeNull();
    expect(screen.queryByTestId('card-turn', hidden)).toBeNull();
    await press('word-tab-links');
    await fireEvent.press(screen.getByRole('button', { name: 'skate' }));

    expect(onOpenWord.mock.calls).toEqual([['w2']]);
    expect(onOpened).not.toHaveBeenCalled();
    expect(lastHopped.current).toBeUndefined();
  });
});

describe('the Chip hop', () => {
  const card = () => screen.getByTestId('card-turn', hidden);
  /** A touch event with so many fingers left on the screen. */
  const touches = (left: number) => ({ nativeEvent: { touches: Array(left).fill({}) } });

  it('hops one chip after a second of rest, once a visit', async () => {
    const { become } = await show();
    await pass(950);
    expect(signalled()).toEqual([]);
    await pass(150);
    expect(signalled()).toEqual(['word-register-dialectal']);
    expect(signalOf('word-register-dialectal').y).toBeLessThan(0);
    expect(signalOf('word-register-dialectal').light).toBe(0);

    await pass(3000);
    expect(signalled()).toEqual([]);
    await fireEvent(card(), 'touchStart', touches(1));
    await fireEvent(card(), 'touchEnd', touches(0));
    await pass(1100);
    expect(signalled()).toEqual([]);

    // The next visit hops another kind.
    await become({ phase: 'waiting' });
    await become({ phase: 'current' });
    await pass(1100);
    expect(signalled()).toEqual(['word-category']);
  });

  it('waits for its second of rest while a touch lasts', async () => {
    await show();
    await pass(500);
    await fireEvent(card(), 'touchStart', touches(1));
    // One finger of two is lifted.
    await fireEvent(card(), 'touchEnd', touches(1));
    await pass(3000);
    expect(signalled()).toEqual([]);

    await fireEvent(card(), 'touchEnd', touches(0));
    await pass(900);
    expect(signalled()).toEqual([]);
    await pass(200);
    expect(signalled()).toEqual(['word-register-dialectal']);
  });

  it('waits while a Recording plays', async () => {
    const { become } = await show({ held: true });
    await pass(3000);
    expect(signalled()).toEqual([]);

    await become({ held: false });
    await pass(1100);
    expect(signalled()).toEqual(['word-register-dialectal']);
  });

  it('waits while the text of the card scrolls', async () => {
    await show();
    const layout = (testID: string, height: number) =>
      fireEvent(screen.getByTestId(testID, hidden), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 358, height } },
      });
    // Too tall at every size, the tab is clamped; opened, it scrolls.
    await layout('word-tab-panel', 200);
    for (let size = 0; size < 4 && screen.queryByTestId('word-tab-more') === null; size++)
      await layout('word-tab-content', 2000);
    await layout('word-tab-content', 2000);
    await press('word-tab-more');
    const scroll = screen.getByTestId('word-tab-scroll');
    await fireEvent(scroll, 'scrollBeginDrag', { nativeEvent: {} });
    await pass(3000);
    expect(signalled()).toEqual([]);

    await fireEvent(scroll, 'scrollEndDrag', {
      nativeEvent: { contentOffset: { y: 0 }, layoutMeasurement: { height: 200 } },
    });
    await pass(1100);
    expect(signalled()).toEqual(['word-register-dialectal']);
  });

  it('rests again once a text that was scrolling is gone', async () => {
    await show();
    await turn('word-category');
    await fireEvent(screen.getByTestId('word-chip-back-scroll'), 'momentumScrollBegin', {
      nativeEvent: {},
    });
    await turn('word-chip-back-front');
    await pass(1100);

    expect(signalled()).toEqual(['word-register-dialectal']);
  });

  it('stops at a touch and does not come again in the visit', async () => {
    await show();
    await pass(1100);
    expect(signalled()).toEqual(['word-register-dialectal']);

    await fireEvent(card(), 'touchStart', touches(1));
    await pass(120);
    expect(signalOf('word-register-dialectal')).toEqual(AT_REST);
    await fireEvent(card(), 'touchEnd', touches(0));
    await pass(1100);
    expect(signalled()).toEqual([]);
  });

  it('lights the same chip up under Reduce Motion, nothing moved', async () => {
    reduceMotion = true;
    await show();
    await pass(1300);

    expect(signalled()).toEqual(['word-register-dialectal']);
    expect(signalOf('word-register-dialectal').y).toBe(0);
    expect(signalOf('word-register-dialectal').light).toBeGreaterThan(0.3);
    await pass(1500);
    expect(signalled()).toEqual([]);
  });

  it('never comes on the back', async () => {
    await show();
    await turn('word-category');
    await pass(3000);

    expect(lastHopped.current).toBeUndefined();
  });

  it.each([
    [0.1, 'dialectal'],
    [0.5, undefined],
  ])('comes on about one card in five after 3 opened chips (roll %s)', async (roll, kind) => {
    await show({ opened: 3, roll: () => roll });
    await pass(3000);

    expect(lastHopped.current).toBe(kind);
  });

  it('waits until the count of opened chips is read', async () => {
    const { become } = await show({ opened: undefined });
    await pass(3000);
    expect(lastHopped.current).toBeUndefined();

    await become({ opened: 0 });
    await pass(1100);
    expect(signalled()).toEqual(['word-register-dialectal']);
  });
});

describe('the buttons of a Card back', () => {
  /** The size a button's label is drawn at in a room 100 wide, the widest of its measured labels 125. */
  async function sizeOf(testID: string) {
    const label = screen.getByTestId(`${testID}-label`);
    const room = label.parent;
    if (room === null) throw new Error('The label has no room around it');
    const measure = screen.getByTestId(`${testID}-label-words`, hidden);
    expect(measure).toHaveTextContent('Words of the Category\nIn\nPartly');
    await layOutRoom(room, 100);
    await measureLines(measure, [125, 20, 60]);
    return StyleSheet.flatten(label.props['style'] as StyleProp<TextStyle>)?.fontSize;
  }

  it('draws neighbours at one size, set by the widest label either may take', async () => {
    const press = jest.fn();
    await render(
      <GestureHandlerRootView>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <WordChipBack
            word="ray"
            kind="Category"
            title="Sea"
            texts={[]}
            onBack={jest.fn()}
            buttons={[
              { label: 'Words of the Category', testID: 'words', onPress: press },
              { label: 'In', labels: ['In', 'Partly'], testID: 'mix', onPress: press },
            ]}
          />
        </EditionProvider>
      </GestureHandlerRootView>,
    );

    const size = roleSize('buttonLabel').fontSize * widthScale(100, 125);
    expect(await sizeOf('words')).toBeCloseTo(size);
    expect(await sizeOf('mix')).toBeCloseTo(size);
  });

  it.each([
    ["on a pager's page", true],
    ['on the Entry screen', false],
  ])('keep clear of the toast a tap on one raises, %s', async (_, paged) => {
    // Jest measures no view: the buttons start 500 down a screen 700 high, the tab bar 640 down.
    jest
      .spyOn(Text.prototype as ComponentRef<typeof Text>, 'measureLayout')
      .mockImplementation(function (this: { props?: { testID?: string } }, _host, done) {
        const testID = this.props?.testID;
        if (testID === 'word-chip-back-buttons') done(20, 500, 320, 44);
        else if (testID === 'tab-bar') done(0, 640, 360, 60);
        else done(12, 100, 336, 540);
      });
    function Raiser() {
      const show = useUndoToast();
      return (
        <WordChipBack
          word="ray"
          kind="Category"
          title="Sea"
          texts={[]}
          onBack={jest.fn()}
          buttons={[
            {
              label: 'In',
              testID: 'mix',
              onPress: () => {
                show({ message: 'Out', brief: true });
              },
            },
          ]}
        />
      );
    }
    function TabBar() {
      return <View ref={useToastFloorRef()} testID="tab-bar" />;
    }
    function CardFrame() {
      return <View ref={useOverCardFrameRef()} testID="card-frame" />;
    }
    const screenOf = () => {
      const card = (
        <>
          <CardFrame />
          <TabBar />
          <Raiser />
        </>
      );
      return (
        <GestureHandlerRootView>
          <EditionProvider edition={{ locale: 'en' }} strings={strings}>
            <UndoToastProvider>
              {paged ? (
                <FeedPage page={{ phase: 'current' }}>
                  <OverCardToasts>{card}</OverCardToasts>
                </FeedPage>
              ) : (
                card
              )}
            </UndoToastProvider>
          </EditionProvider>
        </GestureHandlerRootView>
      );
    };
    await render(screenOf());
    await fireEvent(screen.getByTestId('undo-toast-screen'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 700 } },
    });

    await press('mix');

    expect(screen.getByTestId('undo-toast')).toHaveStyle({ bottom: 700 - 500 + space[2] });
  });
});

describe('the Word Chips over a Feed Background', () => {
  /** Lays the word of a chip out at `y` of its line. */
  const layOut = (testID: string, y: number) =>
    fireEvent(screen.getByTestId(`${testID}-word`, hidden), 'layout', {
      nativeEvent: { layout: { x: 0, y, width: 80, height: minTouchTarget } },
    });
  const dotAfter = (testID: string) =>
    StyleSheet.flatten(screen.getByTestId(`${testID}-dot`, hidden).props['style'] as object);

  it('are words with no plate, each a button of a full touch target that says what it did before', async () => {
    await show({ onPhoto: true });
    for (const [testID, name] of [
      ['word-part-of-speech', 'noun'],
      ['word-register-dialectal', 'dialectal'],
      ['word-category', 'Category: Sea'],
    ] as const) {
      const chip = screen.getByRole('button', { name });
      expect(chip).toHaveProp('testID', testID);
      expect(chip).toHaveProp('accessibilityHint', 'Turns the card');
      expect(chip).toHaveStyle({ minHeight: minTouchTarget, minWidth: minTouchTarget });
      expect(screen.queryByTestId(`${testID}-face`)).toBeNull();
    }
  });

  it.each([
    ['word-category', 'About category'],
    ['word-part-of-speech', 'About partOfSpeech'],
    ['word-register-dialectal', 'About register'],
  ])('turn the card from %s', async (chip, title) => {
    await show({ onPhoto: true });
    await turn(chip);
    expect(screen.getByRole('header', { name: title })).toBeTruthy();
    expect(onOpened).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('word-chip-back-rule', hidden)).toBeNull();
  });

  it('part with a dot on one line, and end a line with none', async () => {
    await show({ onPhoto: true });
    await layOut('word-part-of-speech', 0);
    await layOut('word-register-dialectal', 0);
    await layOut('word-category', minTouchTarget);

    expect(dotAfter('word-part-of-speech')).toMatchObject({ opacity: 1 });
    expect(dotAfter('word-register-dialectal')).toMatchObject({ opacity: 0 });
    expect(screen.queryByTestId('word-category-dot', hidden)).toBeNull();
  });

  it('turn the card from a Synonym too, the antonyms plain words beside them', async () => {
    await show({ onPhoto: true });
    await press('word-tab-links');
    expect(screen.queryByRole('button', { name: 'shark' })).toBeNull();
    expect(screen.getByLabelText('shark')).toBeTruthy();
    expect(screen.queryByTestId('word-synonyms-skate-face')).toBeNull();

    await turn('word-synonyms-skate');
    expect(screen.getByRole('header', { name: 'About skate' })).toBeTruthy();
  });

  it.each([
    ['hops', false, { light: 0 }],
    ['lights up under Reduce Motion', true, { y: 0 }],
  ])('one still %s after a second of rest', async (_, reduced, still) => {
    reduceMotion = reduced;
    await show({ onPhoto: true });
    await pass(1100);

    expect(signalled()).toEqual(['word-register-dialectal']);
    expect(signalOf('word-register-dialectal')).toMatchObject(still);
  });
});
