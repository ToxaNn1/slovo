import { EditionProvider, RouteProvider } from '@slovo/ui';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { AccessibilityInfo, BackHandler } from 'react-native';
import { getAnimatedStyle } from 'react-native-reanimated';

import { testStrings } from '../test-strings';
import { AnswerSheet } from './AnswerSheet';

const HEIGHT = 207;
const hidden = { includeHiddenElements: true };
const strings = testStrings({
  game: {
    round: {
      answerCard: { right: 'Spot on!', wrong: 'Missed!', wrongNote: 'Now you know.', next: 'Next' },
      banner: { answer: 'Right: {answer}' },
    },
  },
});
const wrong = {
  right: false,
  sheet: { answer: { text: 'candid', stressedVowels: [] }, example: undefined },
};

const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
beforeEach(() => {
  announce.mockClear();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

/** A screen whose answered Round «Далі →» takes away. */
function Answered({ backCloses }: { backCloses: boolean }) {
  const [answer, setAnswer] = useState<typeof wrong | undefined>(wrong);
  const close = () => {
    setAnswer(undefined);
  };
  return (
    <AnswerSheet
      answer={answer}
      line="Open and honest."
      onNext={close}
      onBack={backCloses ? close : undefined}
    />
  );
}

const pass = (ms: number) =>
  act(async () => {
    await new Promise((done) => setTimeout(done, ms));
  });

/** Where the slab is: 0 in its place, its height once out of sight. */
const slab = () => getAnimatedStyle(screen.getByTestId('game-sheet-slab', hidden));
const at = (translateY: number) => ({ transform: [{ translateY }] });

/** Shows the panel and waits until it has risen; gives the way to another route. */
async function risen({ backCloses = false } = {}) {
  const app = (route: string) => (
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <RouteProvider route={route}>
        <Answered backCloses={backCloses} />
      </RouteProvider>
    </EditionProvider>
  );
  const { rerender } = await render(app('/feed'));
  await fireEvent(screen.getByTestId('game-sheet'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 375, height: HEIGHT } },
  });
  await pass(500);
  expect(slab()).toMatchObject(at(0));
  return (route: string) => rerender(app(route));
}

it('sinks on «Next», holds its place over the tab bar while it does, read no more, then goes', async () => {
  await risen();
  await fireEvent.press(screen.getByTestId('game-next'));
  expect(screen.queryByTestId('game-sheet')).toBeNull();
  expect(screen.getByTestId('game-sheet', hidden)).not.toHaveProp('pointerEvents', 'none');

  await pass(400);
  expect(screen.queryByTestId('game-sheet', hidden)).toBeNull();
});

it('leaves while another route is on screen, and stands there again after it, said and risen once', async () => {
  const go = await risen();
  await go('/settings');
  expect(screen.queryByTestId('game-sheet')).toBeNull();
  expect(screen.getByTestId('game-sheet', hidden)).toHaveProp('pointerEvents', 'none');
  await pass(400);
  expect(slab()).toMatchObject(at(HEIGHT));

  await go('/feed');
  await pass(20);
  expect(slab()).toMatchObject(at(0));
  expect(screen.getByTestId('game-sheet')).toBeOnTheScreen();
  expect(announce).toHaveBeenCalledTimes(1);
});

it('takes the system’s back gesture while it stands, and lets it go after', async () => {
  const remove = jest.fn();
  const listen = jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({ remove });
  await risen();
  const handler = listen.mock.calls.at(-1)?.[1] as (() => boolean) | undefined;
  expect(handler?.()).toBe(true);
  expect(remove).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByTestId('game-next'));
  expect(remove).toHaveBeenCalledTimes(1);
  listen.mockRestore();
});

it('closes on the system’s back gesture when its screen says so, and still keeps the gesture', async () => {
  const listen = jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({ remove: jest.fn() });
  await risen({ backCloses: true });
  const handler = listen.mock.calls.at(-1)?.[1] as (() => boolean) | undefined;
  let kept: boolean | undefined;
  await act(() => {
    kept = handler?.();
  });
  expect(kept).toBe(true);
  expect(screen.queryByTestId('game-sheet')).toBeNull();
  listen.mockRestore();
});
