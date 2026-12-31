import { type IdiomFeedCard } from '@slovo/core/testing';
import {
  buildShareCardContent,
  type AnyEntryCard,
  type EntryFeedCard,
  type IdiomCardModel,
  type ShareCardContent,
  type SynonymRowCardModel,
  type SynonymRowFeedCard,
  type TipCardModel,
  type TipFeedCard,
  type WeeklyRecapModel,
} from '@slovo/core';
import {
  EditionProvider,
  type PhotosSaveOutcome,
  ReduceMotionProvider,
  FeedGround,
  ShareSheet,
  type ShareSheetFormat,
  type ShareSheetOutcome,
  type ShareSheetPhotos,
} from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';
import type { ComponentProps } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';
import { coreTokens } from '../tokens';

/** A reader's clock, for the Share Cards: no card here is today's Word of the Day. */
const clock = { now: () => new Date('2026-10-11T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const strings = testStrings({
  splash: { wordmark: 'SLOVO' },
  wordCard: { stress: 'stress on {vowels}', stressOr: 'or' },
  share: {
    title: 'Share the card',
    format: 'Format',
    story: 'Story',
    square: 'Square',
    share: 'Share',
    captureFailed: 'Could not make the image.',
    photos: {
      save: 'Save to Photos',
      saveShort: 'Save',
      saving: 'Saving…',
      saved: 'Saved to Photos.',
      savedShort: 'Saved',
      denied: 'SLOVO may not use Photos.',
      openSettings: 'Open Settings',
      failed: 'Could not save.',
    },
    wallpaper: { format: 'Wallpaper', saved: 'Saved. Set it as the wallpaper in Photos.' },
    nonStandard: 'Often said',
    standard: 'Better',
    weeklyRecap: {
      title: 'My week in SLOVO',
      week: '{from}–{to} {month}',
    },
  },
  feedNotices: {
    weeklyRecap: {
      seen: 'seen',
      saved: 'saved',
      known: 'known',
      streak: 'streak',
      spoken: {
        seen: { one: '{count} entry seen', other: '{count} entries seen' },
        saved: { one: '{count} entry saved', other: '{count} entries saved' },
        known: { one: 'marked known: {count} entry', other: 'marked known: {count} entries' },
        streak: { one: 'streak: {count} day', other: 'streak: {count} days' },
      },
    },
  },
  dates: { months: ['', '', '', '', '', '', '', '', '', 'October'] },
  correctionCard: { correctionTypes: { calque: 'calque' } },
  idiomCard: { idiomTypes: { idiom: 'idiom', placeName: 'place name' }, etymology: 'Origin' },
  synonymRowCard: { chip: 'synonyms', heading: '{dominant}, synonym row: {members}' },
  tipCard: { chip: 'tip', heading: 'Tip: {title}' },
});

const card: EntryFeedCard = {
  kind: 'correction',
  entryId: 'c1',
  model: {
    kind: 'correction',
    correctionId: 'c1',
    nonStandardForm: 'take part',
    nonStandardStressedVowels: [],
    mainEquivalent: 'join in',
    mainEquivalentStressedVowels: [],
    otherEquivalents: [],
    correctionType: 'calque',
    categoryId: 'everyday',
    categoryName: 'Everyday speech',
    explanation: 'Why join in is better.',
    examplePair: {
      nonStandard: 'I take part.',
      standard: 'I join in.',
      standardSegments: [
        { kind: 'text', text: 'I ' },
        { kind: 'standardForm', text: 'join in' },
        { kind: 'text', text: '.' },
      ],
    },
    sourceNames: [],
    literaryUses: [],
  },
};

/** How long the toast stays, from the design. */
const TOAST_MS = 4000;

/**
 * Long enough for the card the image is drawn from to be on and settled: it
 * comes once the sheet has slid in, and Jest measures nothing, so it settles
 * at its time limit.
 */
const COPY_READY_MS = 2000;

/** Lets the given milliseconds pass on the faked timers, a frame at a time, so each step renders. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 16) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(Math.min(16, left));
    });
  }
}

async function renderSheet(
  outcome: ShareSheetOutcome,
  shown: AnyEntryCard = card,
  photo?: ComponentProps<typeof FeedGround>['photo'],
) {
  const onClose = jest.fn();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <FeedGround photo={photo}>
          <ShareSheet
            visible
            content={buildShareCardContent({ card: shown }, strings, 'en', clock)}
            watermark="SLOVO"
            initialFormat="story"
            onFormatChange={jest.fn()}
            onShare={() => Promise.resolve(outcome)}
            onClose={onClose}
          />
        </FeedGround>
      </EditionProvider>
    </SafeAreaProvider>,
  );
  return { onClose };
}

describe('ShareSheet', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('says so for 4 s when sharing fails, and stays open', async () => {
    const { onClose } = await renderSheet('failed');

    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    await pass(COPY_READY_MS);

    expect(screen.getByText('Could not make the image.')).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(TOAST_MS);
    });
    expect(screen.queryByText('Could not make the image.')).not.toBeOnTheScreen();
  });

  // QA 10.12: a swipe down on the preview did nothing; only the strip over it closed the sheet.
  it('gives its preview and its formats the room between the title and the buttons', async () => {
    await renderSheet('closed');
    const styles: (ViewStyle | null | undefined)[] = [];
    for (
      let view = screen.getByTestId('share-sheet-content').parent;
      view !== null && view.props['testID'] !== 'share-sheet-body';
      view = view.parent
    ) {
      styles.push(StyleSheet.flatten(view.props['style'] as StyleProp<ViewStyle>));
    }
    // `flex: 1` over the sheet scroll's own `flexGrow: 0` left them no height (screen check 27.12).
    const root = styles.find((style) => style?.flexShrink === 1);
    expect(root).toMatchObject({ flexGrow: 1 });
  });

  it('closes on a swipe down on its preview', async () => {
    const { onClose } = await renderSheet('closed');

    await act(async () => {
      fireGestureHandler(getByGestureTestId('share-sheet-content-pull'), [
        { state: State.BEGAN, translationY: 0, velocityY: 0 },
        { state: State.ACTIVE, translationY: 0, velocityY: 300 },
        { state: State.ACTIVE, translationY: 200, velocityY: 300 },
        { state: State.END, translationY: 200, velocityY: 300 },
      ]);
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes once the system share sheet closes', async () => {
    const { onClose } = await renderSheet('closed');

    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    await pass(COPY_READY_MS);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Could not make the image.')).not.toBeOnTheScreen();
  });
});

describe('ShareSheet as it draws and shares', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  /** A sheet whose share resolves when the test says. */
  async function renderSharing() {
    let finish: (outcome: ShareSheetOutcome) => void = () => undefined;
    const onShare = jest.fn(
      (_view: unknown, _format: string) =>
        new Promise<ShareSheetOutcome>((resolve) => {
          finish = resolve;
        }),
    );
    const onClose = jest.fn();
    const sheet = (visible: boolean) => (
      <SafeAreaProvider initialMetrics={metrics}>
        <EditionProvider edition={{ locale: 'en' }} strings={strings}>
          <ShareSheet
            visible={visible}
            content={buildShareCardContent({ card }, strings, 'en', clock)}
            watermark="SLOVO"
            initialFormat="story"
            onFormatChange={jest.fn()}
            onShare={onShare}
            onClose={onClose}
          />
        </EditionProvider>
      </SafeAreaProvider>
    );
    await render(sheet(true));
    return {
      onShare,
      onClose,
      show: (visible: boolean) => screen.rerender(sheet(visible)),
      finish: async (outcome: ShareSheetOutcome) => {
        await act(async () => {
          finish(outcome);
          await jest.advanceTimersByTimeAsync(0);
        });
      },
      sheet: sheet(true),
    };
  }

  const shareButton = () => screen.getByRole('button', { name: 'Share' });
  const shown = (format: 'story' | 'square') =>
    screen.getByTestId(`share-preview-${format}`, { includeHiddenElements: true });

  it('shows the card in its preview only once it has settled at its size', async () => {
    await renderSharing();

    expect(shown('story')).toHaveStyle({ opacity: 0 });

    await pass(COPY_READY_MS);

    expect(shown('story')).toHaveStyle({ opacity: 1 });
  });

  it('slides in only once its card is drawn, so its first frames show it whole', async () => {
    await renderSharing();
    const panel = screen.getByTestId('share-sheet-panel');
    const down = () =>
      (getAnimatedStyle(panel) as { transform: { translateY: number }[] }).transform[0]?.translateY;
    await fireEvent(panel, 'layout', {
      nativeEvent: { layout: { x: 0, y: 100, width: 390, height: 700 } },
    });
    await pass(100);

    expect(shown('story')).toHaveStyle({ opacity: 0 });
    expect(down()).toBe(700);

    await pass(COPY_READY_MS);

    expect(shown('story')).toHaveStyle({ opacity: 1 });
    expect(down()).toBe(0);
  });

  it('takes no tap while it waits for its card, so a double tap does not close it unseen', async () => {
    const { onClose } = await renderSharing();
    const scrim = screen.getByTestId('share-sheet-scrim', { includeHiddenElements: true });

    await fireEvent.press(scrim);
    expect(onClose).not.toHaveBeenCalled();

    await pass(COPY_READY_MS);
    await fireEvent.press(scrim);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('waits for its card again when it is opened again', async () => {
    const { show } = await renderSharing();
    const panel = () => screen.getByTestId('share-sheet-panel');
    const down = () =>
      (getAnimatedStyle(panel()) as { transform: { translateY: number }[] }).transform[0]
        ?.translateY;
    const layOut = () =>
      fireEvent(panel(), 'layout', {
        nativeEvent: { layout: { x: 0, y: 100, width: 390, height: 700 } },
      });
    await layOut();
    await pass(COPY_READY_MS);
    expect(down()).toBe(0);

    await show(false);
    await pass(COPY_READY_MS);
    expect(screen.queryByTestId('share-sheet-panel')).toBeNull();
    await show(true);
    await layOut();
    await pass(100);
    expect(down()).toBeGreaterThan(0);

    await pass(COPY_READY_MS);
    expect(down()).toBe(0);
  });

  it('keeps the Story in the preview until the Square has settled', async () => {
    await renderSharing();
    await pass(COPY_READY_MS);

    await fireEvent.press(screen.getByTestId('share-format-square'));

    expect(shown('story')).toHaveStyle({ opacity: 1 });
    expect(shown('square')).toHaveStyle({ opacity: 0 });

    await pass(COPY_READY_MS);

    expect(shown('square')).toHaveStyle({ opacity: 1 });
    expect(screen.queryByTestId('share-preview-story', { includeHiddenElements: true })).toBeNull();
  });

  it('draws the card for the image only once the sheet has slid in', async () => {
    await renderSharing();

    expect(screen.queryByTestId('share-capture', { includeHiddenElements: true })).toBeNull();

    await pass(COPY_READY_MS);

    expect(screen.getByTestId('share-capture', { includeHiddenElements: true })).toBeTruthy();
  });

  it('is busy from the tap until sharing is over, waits for the image card, and takes no second tap', async () => {
    const { onShare, finish } = await renderSharing();

    await fireEvent.press(shareButton());

    expect(shareButton()).toBeBusy();
    expect(onShare).not.toHaveBeenCalled();

    await pass(COPY_READY_MS);
    await fireEvent.press(shareButton());

    expect(onShare).toHaveBeenCalledTimes(1);
    expect(shareButton()).toBeBusy();

    await finish('closed');

    expect(shareButton()).not.toBeBusy();
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  /** The shape of the card the image is drawn from: its height over its width. */
  const captureShape = () => {
    const capture = screen.getByTestId('share-capture', { includeHiddenElements: true });
    const style = StyleSheet.flatten(
      within(capture).getByTestId('share-card', { includeHiddenElements: true }).props[
        'style'
      ] as StyleProp<ViewStyle>,
    );
    return Number(style?.height) / Number(style?.width);
  };

  it('waits for the Story to settle again once picked back before the Square has settled', async () => {
    const { onShare } = await renderSharing();
    await pass(COPY_READY_MS);

    await fireEvent.press(screen.getByTestId('share-format-square'));
    await pass(100);
    await fireEvent.press(screen.getByTestId('share-format-story'));
    await fireEvent.press(shareButton());
    await pass(300);

    expect(onShare).not.toHaveBeenCalled();
    expect(shareButton()).toBeBusy();

    await pass(COPY_READY_MS);

    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onShare).toHaveBeenLastCalledWith(expect.anything(), 'story');
  });

  it('shares the format picked after the tap once its card has settled, never the card before it', async () => {
    const { onShare } = await renderSharing();
    await pass(COPY_READY_MS);
    await fireEvent.press(screen.getByTestId('share-format-square'));

    await fireEvent.press(shareButton());
    await fireEvent.press(screen.getByTestId('share-format-story'));
    await pass(100);

    expect(onShare).not.toHaveBeenCalled();

    await pass(COPY_READY_MS);

    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onShare).toHaveBeenLastCalledWith(expect.anything(), 'story');
    expect(captureShape()).toBeGreaterThan(1.5);
  });

  it('keeps the card being captured at its format until the share is over, though the format changes', async () => {
    const { onShare, finish } = await renderSharing();
    await pass(COPY_READY_MS);

    await fireEvent.press(shareButton());
    expect(onShare).toHaveBeenLastCalledWith(expect.anything(), 'story');
    await fireEvent.press(screen.getByTestId('share-format-square'));
    await pass(COPY_READY_MS);

    expect(captureShape()).toBeGreaterThan(1.5);

    await finish('failed');
    await pass(COPY_READY_MS);

    expect(captureShape()).toBeCloseTo(1);
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('shares again after a failed share during which the format went away and back', async () => {
    const { onShare, finish } = await renderSharing();
    await pass(COPY_READY_MS);
    await fireEvent.press(shareButton());
    await fireEvent.press(screen.getByTestId('share-format-square'));
    await fireEvent.press(screen.getByTestId('share-format-story'));
    await finish('failed');

    await fireEvent.press(shareButton());
    await pass(COPY_READY_MS);

    expect(onShare).toHaveBeenCalledTimes(2);
    expect(onShare).toHaveBeenLastCalledWith(expect.anything(), 'story');
  });

  it('waits for the format picked during a share to settle before it shares that one', async () => {
    const { onShare, finish } = await renderSharing();
    await pass(COPY_READY_MS);
    await fireEvent.press(shareButton());
    await fireEvent.press(screen.getByTestId('share-format-square'));
    await pass(COPY_READY_MS);
    await finish('failed');

    await fireEvent.press(shareButton());
    await pass(100);

    expect(onShare).toHaveBeenCalledTimes(1);

    await pass(COPY_READY_MS);

    expect(onShare).toHaveBeenCalledTimes(2);
    expect(onShare).toHaveBeenLastCalledWith(expect.anything(), 'square');
    expect(captureShape()).toBeCloseTo(1);
  });

  it('is no longer busy once sharing fails, and shares again at the next tap', async () => {
    const { onShare, finish } = await renderSharing();
    await pass(COPY_READY_MS);

    await fireEvent.press(shareButton());
    await finish('failed');

    expect(shareButton()).not.toBeBusy();

    await fireEvent.press(shareButton());

    expect(onShare).toHaveBeenCalledTimes(2);
  });

  it("frames the picture in the picture's own ground over a photo, not the dark one", async () => {
    await renderSheet('closed', card, { source: 7, brightest: 0.85 });

    expect(screen.getByTestId('share-preview')).toHaveStyle({
      backgroundColor: coreTokens.colors.light.background,
    });
  });

  it('keeps its preview inside the room the buttons leave it, on a phone too short for the Story', async () => {
    await renderSharing();
    await fireEvent(screen.getByTestId('share-sheet-content'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 300 } },
    });
    await pass(32);

    // 640 tall at 360 wide, drawn to scale.
    expect(getAnimatedStyle(screen.getByTestId('share-preview'))).toMatchObject({
      height: 300,
      width: (300 * 360) / 640,
    });
  });

  it('marks the tile of the format on show, and hides the miniatures from VoiceOver', async () => {
    await renderSharing();
    await pass(COPY_READY_MS);

    expect(screen.getByRole('button', { name: 'Format: Story' })).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: 'Format: Square' }));

    expect(screen.getByRole('button', { name: 'Format: Square' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Format: Story' })).not.toBeSelected();
    expect(within(screen.getByTestId('share-format-story')).queryByTestId('share-card')).toBeNull();
  });

  it("takes the new format's shape over a moment, and at once under Reduce Motion", async () => {
    const heightSoonAfter = async (reduceMotion: boolean) => {
      const { sheet } = await renderSharing();
      await screen.rerender(
        <ReduceMotionProvider reduceMotion={reduceMotion}>{sheet}</ReduceMotionProvider>,
      );
      await pass(COPY_READY_MS);
      await fireEvent.press(screen.getByTestId('share-format-square'));
      // The Square settles at its time limit; its shape is then on its way.
      let height = 0;
      for (let waited = 0; waited < COPY_READY_MS; waited += 16) {
        await pass(16);
        if (screen.queryByTestId('share-preview-story', { includeHiddenElements: true }) === null) {
          await pass(48);
          height = Number(getAnimatedStyle(screen.getByTestId('share-preview')).height);
          break;
        }
      }
      await pass(COPY_READY_MS);
      const end = Number(getAnimatedStyle(screen.getByTestId('share-preview')).height);
      await screen.unmount();
      return { height, end };
    };

    const moving = await heightSoonAfter(false);
    expect(moving.height).toBeGreaterThan(moving.end + 1);
    const still = await heightSoonAfter(true);
    expect(still.height).toBeCloseTo(still.end);
  });
});

function idiomCard(overrides: Partial<IdiomCardModel> = {}): IdiomFeedCard {
  const model: IdiomCardModel = {
    kind: 'idiom',
    idiomId: 'i1',
    expression: 'to beat the bushes',
    idiomType: 'idiom',
    primaryDefinition: 'To idle about.',
    extraDefinitions: ['To waste time.'],
    examples: [{ text: 'He beat the bushes all day.' }],
    etymology: 'From the hunt.',
    sourceNames: ['A phrase dictionary'],
    ...overrides,
  };
  return { kind: 'idiom', entryId: model.idiomId, model };
}

/** The Share Card in the preview; the one drawn off screen for the image is the same. */
function previewCard() {
  return within(screen.getByTestId('share-preview')).getByTestId('share-card');
}

describe('The Share Card of an Idiom', () => {
  it("shows an idiom's chip, its expression and its primary Definition", async () => {
    await renderSheet('closed', idiomCard());

    const shown = previewCard();
    expect(within(shown).getByText('idiom')).toBeOnTheScreen();
    expect(within(shown).getByText('To beat the bushes')).toBeOnTheScreen();
    expect(within(shown).getByText('To idle about.')).toBeOnTheScreen();
    expect(within(shown).queryByText('To waste time.')).not.toBeOnTheScreen();
    expect(within(shown).queryByText('From the hunt.')).not.toBeOnTheScreen();
    expect(within(shown).queryByText('He beat the bushes all day.')).not.toBeOnTheScreen();
    expect(shown).toHaveAccessibleName('idiom. to beat the bushes. To idle about.');
  });

  it("adds a place name's etymology under «Origin»", async () => {
    await renderSheet(
      'closed',
      idiomCard({
        idiomId: 'i2',
        expression: 'Kyiv',
        idiomType: 'placeName',
        primaryDefinition: 'The capital on the Dnipro.',
        etymology: 'Named after Kyi',
      }),
    );

    const shown = previewCard();
    expect(within(shown).getByText('place name')).toBeOnTheScreen();
    expect(within(shown).getByText('Kyiv')).toBeOnTheScreen();
    expect(within(shown).getByText('The capital on the Dnipro.')).toBeOnTheScreen();
    expect(within(shown).getByText('Origin')).toBeOnTheScreen();
    expect(within(shown).getByText('Named after Kyi')).toBeOnTheScreen();
    expect(shown).toHaveAccessibleName(
      'place name. Kyiv. The capital on the Dnipro. Origin: Named after Kyi',
    );
  });
});

function synonymRowCard(members: readonly string[]): SynonymRowFeedCard {
  const model: SynonymRowCardModel = {
    kind: 'synonymRow',
    synonymRowId: 'r1',
    dominant: { text: 'wa\u0301lk', stressedVowels: ['a'], wordId: undefined },
    meaning: 'To move on foot.',
    members: members.map((text) => ({
      text,
      stressedVowels: [],
      wordId: undefined,
      shadeNote: 'a shade',
    })),
    example: { text: 'They walked to the river.' },
    sourceNames: ['A synonym dictionary'],
  };
  return { kind: 'synonymRow', entryId: model.synonymRowId, model };
}

describe('The Share Card of a Synonym Row', () => {
  it('shows its chip, the dominant, the meaning and the members', async () => {
    await renderSheet('closed', synonymRowCard(['stro\u0301ll', 'limp', 'tramp']));

    const shown = previewCard();
    expect(within(shown).getByText('synonyms')).toBeOnTheScreen();
    expect(within(shown).getByText('Wa\u0301lk')).toBeOnTheScreen();
    expect(within(shown).getByText('To move on foot.')).toBeOnTheScreen();
    expect(within(shown).getByText('stro\u0301ll, limp, tramp')).toBeOnTheScreen();
    expect(within(shown).queryByText('a shade')).not.toBeOnTheScreen();
    expect(within(shown).queryByText('They walked to the river.')).not.toBeOnTheScreen();
    expect(shown).toHaveAccessibleName('walk, synonym row: stroll, limp, tramp. To move on foot.');
  });

  it('ends a long row in «…» after its first 6 members', async () => {
    await renderSheet(
      'closed',
      synonymRowCard(['stroll', 'limp', 'tramp', 'pace', 'trudge', 'march', 'hike']),
    );

    const shown = previewCard();
    expect(within(shown).getByText('stroll, limp, tramp, pace, trudge, march…')).toBeOnTheScreen();
    expect(within(shown).queryByText(/hike/)).not.toBeOnTheScreen();
    expect(shown).toHaveAccessibleName(
      'walk, synonym row: stroll, limp, tramp, pace, trudge, march… To move on foot.',
    );
  });
});

function tipCard(overrides: Partial<TipCardModel> = {}): TipFeedCard {
  const model: TipCardModel = {
    kind: 'tip',
    tipId: 't1',
    title: 'Asking the time',
    nonStandardForm: 'How much time?',
    standardForm: 'What time is it?',
    explanation: 'Why the hour is asked so.',
    example: { text: 'What time is it, please?' },
    exceptions: undefined,
    sourceNames: ['A style guide'],
    ...overrides,
  };
  return { kind: 'tip', entryId: model.tipId, model };
}

describe('The Share Card of a Tip', () => {
  it('shows its chip, the title, the non-standard form and the standard form', async () => {
    await renderSheet('closed', tipCard());

    const shown = previewCard();
    expect(within(shown).getByText('tip')).toBeOnTheScreen();
    expect(within(shown).getByText('Asking the time')).toBeOnTheScreen();
    expect(within(shown).getByText('Often said')).toBeOnTheScreen();
    expect(within(shown).getByText('How much time?')).toBeOnTheScreen();
    expect(within(shown).getByText('Better')).toBeOnTheScreen();
    expect(within(shown).getByText('What time is it?')).toBeOnTheScreen();
    expect(within(shown).queryByText('Why the hour is asked so.')).not.toBeOnTheScreen();
    expect(within(shown).queryByText('What time is it, please?')).not.toBeOnTheScreen();
    expect(shown).toHaveAccessibleName(
      'Tip: Asking the time. Often said: How much time? Better: What time is it?',
    );
  });

  it('shows only the standard form of a Tip with no non-standard form', async () => {
    await renderSheet(
      'closed',
      tipCard({
        tipId: 't2',
        title: 'Greeting',
        nonStandardForm: undefined,
        standardForm: 'Good day!',
      }),
    );

    const shown = previewCard();
    expect(within(shown).getByText('Greeting')).toBeOnTheScreen();
    expect(within(shown).queryByText('Often said')).not.toBeOnTheScreen();
    expect(within(shown).getByText('Better')).toBeOnTheScreen();
    expect(within(shown).getByText('Good day!')).toBeOnTheScreen();
    expect(shown).toHaveAccessibleName('Tip: Greeting. Better: Good day!');
  });
});

/** The week of Monday 20 to Sunday 26 October 2025. */
const recap: WeeklyRecapModel = {
  firstDay: { year: 2025, month: 10, day: 20 },
  lastDay: { year: 2025, month: 10, day: 26 },
  seen: 34,
  saved: 5,
  known: 0,
  streak: 9,
};

async function renderRecapSheet(format: 'story' | 'square') {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <ShareSheet
          visible
          content={buildShareCardContent({ recap, hideStreak: false }, strings, 'en', clock)}
          watermark="SLOVO"
          initialFormat={format}
          onFormatChange={jest.fn()}
          onShare={() => Promise.resolve('closed')}
          onClose={jest.fn()}
        />
      </EditionProvider>
    </SafeAreaProvider>,
  );
}

describe('The Share Card of a Weekly Recap', () => {
  it.each(['story', 'square'] as const)(
    'shows the title, the dates and each number with its label in a %s',
    async (format) => {
      await renderRecapSheet(format);

      const shown = previewCard();
      expect(within(shown).getByText('My week in SLOVO')).toBeOnTheScreen();
      expect(within(shown).getByText('20–26 October')).toBeOnTheScreen();
      for (const [count, label] of [
        ['34', 'seen'],
        ['5', 'saved'],
        ['0', 'known'],
        ['9', 'streak'],
      ] as const) {
        expect(within(shown).getByText(count)).toBeOnTheScreen();
        expect(within(shown).getByText(label)).toBeOnTheScreen();
      }
      expect(within(shown).getByText('SLOVO')).toBeOnTheScreen();
    },
  );

  it('reads the dates, the title and the numbers to VoiceOver', async () => {
    await renderRecapSheet('story');

    expect(previewCard()).toHaveAccessibleName(
      '20–26 October. My week in SLOVO. 34 entries seen. 5 entries saved. marked known: 0 entries. streak: 9 days',
    );
  });
});

/** A Word's Share Card, as the Core builds it. */
const word: ShareCardContent = {
  shows: 'w1',
  overline: 'Everyday speech',
  label: 'Everyday speech. quiddity. noun. The essence of a thing.',
  body: {
    kind: 'word',
    lemma: 'quiddity',
    grammar: 'n.',
    definition: 'The essence of a thing.',
  },
};

const screenSize = {
  width: 390,
  height: 844,
  lockScreen: () => ({ date: 'Sunday, December 27', time: '20:30' }),
};

type Save = ShareSheetPhotos['onSave'];

async function renderPhotos({
  content = word,
  initialFormat = 'story',
  offered = true,
  wallpaper = screenSize,
  onSave = () => Promise.resolve('saved'),
  onShare = () => Promise.resolve('closed'),
}: {
  content?: ShareCardContent;
  initialFormat?: ShareSheetFormat;
  offered?: boolean;
  wallpaper?: typeof screenSize | null;
  onSave?: Save;
  onShare?: ComponentProps<typeof ShareSheet>['onShare'];
} = {}) {
  const save = jest.fn(onSave);
  const onOpenSettings = jest.fn();
  const onFormatChange = jest.fn();
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <ShareSheet
          visible
          content={content}
          watermark="SLOVO"
          initialFormat={initialFormat}
          onFormatChange={onFormatChange}
          onShare={onShare}
          onClose={jest.fn()}
          photos={
            offered
              ? { wallpaper: wallpaper ?? undefined, onSave: save, onOpenSettings }
              : undefined
          }
        />
      </EditionProvider>
    </SafeAreaProvider>,
  );
  return { save, onOpenSettings, onFormatChange };
}

describe('The wallpaper of a Word', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('is a third format beside the Story and the Square', async () => {
    const { onFormatChange } = await renderPhotos();

    await fireEvent.press(screen.getByText('Wallpaper'));

    expect(onFormatChange).toHaveBeenCalledWith('wallpaper');
    const preview = within(screen.getByTestId('share-preview'));
    expect(preview.getByTestId('wallpaper-card')).toHaveAccessibleName(word.label);
    expect(preview.getByText('The essence of a thing.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save to Photos' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Share' })).toBeOnTheScreen();
  });

  it('shows the lock screen over its preview alone, never in the picture', async () => {
    await renderPhotos({ initialFormat: 'wallpaper' });
    await pass(COPY_READY_MS);

    const hidden = { includeHiddenElements: true };
    const preview = within(screen.getByTestId('share-preview'));
    expect(preview.getByText('Sunday, December 27', hidden)).toBeTruthy();
    expect(preview.getByText('20:30', hidden)).toBeTruthy();
    const picture = within(screen.getByTestId('share-capture', hidden));
    expect(picture.getByTestId('wallpaper-card', hidden)).toBeTruthy();
    expect(picture.queryByTestId('share-lock-screen', hidden)).toBeNull();
    expect(
      within(screen.getByTestId('share-format-wallpaper')).queryByTestId(
        'share-lock-screen',
        hidden,
      ),
    ).toBeNull();
  });

  it('is shared like the cards', async () => {
    const onShare = jest.fn((_view: unknown, _format: ShareSheetFormat) =>
      Promise.resolve<ShareSheetOutcome>('closed'),
    );
    await renderPhotos({ initialFormat: 'wallpaper', onShare });

    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));
    await pass(COPY_READY_MS);

    expect(onShare).toHaveBeenCalledTimes(1);
    expect(onShare).toHaveBeenLastCalledWith(expect.anything(), 'wallpaper');
  });

  it('is not offered for a card that is not a Word, nor where the phone cannot save to Photos', async () => {
    await renderPhotos({
      content: buildShareCardContent({ card }, strings, 'en', clock),
    });
    expect(screen.queryByText('Wallpaper')).not.toBeOnTheScreen();

    await renderPhotos({ offered: false });
    expect(screen.queryByText('Wallpaper')).not.toBeOnTheScreen();
  });

  it('opens as the Story on a card that has no wallpaper', async () => {
    await renderPhotos({ offered: false, initialFormat: 'wallpaper' });

    expect(screen.queryByTestId('wallpaper-card')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Share' })).toBeOnTheScreen();
  });

  it('says how to set it once it is saved', async () => {
    const { save } = await renderPhotos({ initialFormat: 'wallpaper' });

    await fireEvent.press(screen.getByRole('button', { name: 'Save to Photos' }));
    await pass(COPY_READY_MS);

    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Saved. Set it as the wallpaper in Photos.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Open Settings' })).not.toBeOnTheScreen();
  });

  it('is not offered while only the cards may be saved', async () => {
    await renderPhotos({ wallpaper: null, initialFormat: 'wallpaper' });

    expect(screen.queryByText('Wallpaper')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('wallpaper-card')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save to Photos' })).toBeOnTheScreen();
  });
});

describe('Saving a Share Card to Photos', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('stands beside sharing for any card, and saves the format on show', async () => {
    const { save } = await renderPhotos({
      content: buildShareCardContent({ card }, strings, 'en', clock),
    });
    expect(screen.getByRole('button', { name: 'Share' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Save to Photos' }));
    await pass(COPY_READY_MS);
    expect(save).toHaveBeenLastCalledWith(expect.anything(), 'story');
    expect(screen.getByRole('button', { name: 'Saved to Photos.' })).toBeDisabled();

    await fireEvent.press(screen.getByText('Square'));
    await fireEvent.press(screen.getByRole('button', { name: 'Save to Photos' }));
    await pass(COPY_READY_MS);
    expect(save).toHaveBeenLastCalledWith(expect.anything(), 'square');
  });

  it('is not offered where the phone cannot save to Photos', async () => {
    await renderPhotos({ offered: false });

    expect(screen.queryByRole('button', { name: 'Save to Photos' })).not.toBeOnTheScreen();
  });

  it('says nothing of a save that ends after the format changed', async () => {
    let finish: (outcome: PhotosSaveOutcome) => void = () => undefined;
    const { save } = await renderPhotos({
      onSave: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Save to Photos' }));
    await pass(COPY_READY_MS);
    expect(save).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Wallpaper'));
    await pass(COPY_READY_MS);

    // The picture being saved keeps its card.
    const hidden = { includeHiddenElements: true };
    const picture = within(screen.getByTestId('share-capture', hidden));
    expect(picture.getByTestId('share-card', hidden)).toBeTruthy();
    expect(picture.queryByTestId('wallpaper-card', hidden)).toBeNull();

    await act(async () => {
      finish('saved');
      await jest.advanceTimersByTimeAsync(0);
    });

    expect(screen.queryByTestId('share-sheet-saved')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save to Photos' })).toBeEnabled();
  });

  it('saves once while saving, and says so on its button', async () => {
    let finish: (outcome: PhotosSaveOutcome) => void = () => undefined;
    const { save } = await renderPhotos({
      initialFormat: 'wallpaper',
      onSave: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Save to Photos' }));
    await pass(COPY_READY_MS);
    await fireEvent.press(screen.getByRole('button', { name: 'Saving…' }));
    await pass(COPY_READY_MS);

    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish('saved');
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByRole('button', { name: 'Saved to Photos.' })).toBeDisabled();
  });

  it('offers the system settings when Photos is denied', async () => {
    const { onOpenSettings } = await renderPhotos({
      onSave: () => Promise.resolve('denied'),
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Save to Photos' }));
    await pass(COPY_READY_MS);
    expect(screen.getByText('SLOVO may not use Photos.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Open Settings' }));

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('says so when saving fails or throws', async () => {
    await renderPhotos({
      onSave: () => Promise.reject(new Error('no file')),
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Save to Photos' }));
    await pass(COPY_READY_MS);

    expect(screen.getByText('Could not save.')).toBeOnTheScreen();
  });
});
