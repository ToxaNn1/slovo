import { answerBanner, type GameState, type GameTime, type GivenAnswer } from '@slovo/core';
import { useEffect, useState } from 'react';

import { useComposition } from '../composition';
import { deviceClock } from '../device/device-clock';
import { useInForeground } from '../foreground/in-foreground';
import { keep } from '../keep';
import { useSubscribed } from '../opening';

/** The Game as it stands, kept up to date. */
export function useGameState(): GameState {
  return useSubscribed(useComposition().game, ({ state }) => state);
}

/**
 * Whether a Game of the Games hub is on, kept up to date; a List Game is on over
 * its list in Saved, so it is none. It changes only when a Game starts or
 * ends, so what reads it alone, such as the tabs, never draws again on an answer
 * while its feedback starts.
 */
export function useGameOn(): boolean {
  return useSubscribed(useComposition().game, ({ state }) => {
    return state.current !== undefined && state.current.list === undefined;
  });
}

/**
 * Whether a Game is in play: a Round asked or answered, before its «ФІНІШ».
 * It changes only when play starts or ends, so a new Level met mid-Game waits
 * for the finish without drawing again on every answer.
 */
export function useGameInPlay(): boolean {
  return useSubscribed(useComposition().game, ({ state }) => {
    const status = state.current?.status;
    return status === 'playing' || status === 'answered';
  });
}

/** Whether the banner of a wrong answer shows now, kept up to date; a right one shows none (owner 26.12). */
export function useAnswerBannerShown(): boolean {
  return useSubscribed(useComposition().game, ({ state }) => {
    const game = state.current;
    return (
      game?.status === 'answered' &&
      game.answered.kind === 'wrong' &&
      answerBanner(game).at === 'shown'
    );
  });
}

/**
 * What the Game screens do: start a Game, answer, «Відкрити літеру», «Далі», hold an answered
 * Round for what its banner waits for, hold the Game under a sheet, and leave. A start
 * or a «Далі» that fails is logged and leaves the Game as it was. A «Не знаю»
 * mark of a wrong answer that fails to write is logged too, and the Game goes on.
 */
export function useGameActions() {
  const { game } = useComposition();
  return {
    /** Starts a Game of the mode, and says whether one started: a mode short of Entries starts none. */
    start: async (modeId: string): Promise<boolean> => {
      await keep('the Game start', game.start(modeId));
      return game.state.current !== undefined;
    },
    /** Starts a List Game of the list's Entries, and says whether one started. */
    startList: async (modeId: string, list: readonly string[]): Promise<boolean> => {
      await keep('the List Game start', game.startList(modeId, list));
      return game.state.current?.list !== undefined;
    },
    answer: (given: GivenAnswer) => {
      void keep('the Knowledge Mark', game.answer(given));
    },
    openLetter: () => {
      game.openLetter();
    },
    next: () => {
      void keep('the next Round', game.next());
    },
    waitFor: (done: Promise<unknown>) => {
      game.waitFor(done);
    },
    /** Holds the Game until the call it returns: see `Game.hold`. */
    hold: () => game.hold(),
    leave: () => {
      game.leave();
    },
    /** Leaves the List Game, if it is the Game on. */
    leaveList: () => {
      if (game.state.current?.list !== undefined) game.leave();
    },
  };
}

/**
 * The play time a timed Game has left now, in milliseconds, read from the
 * clock while it runs and kept as the Core gave it while it is paused; none
 * in another Game. It reads the clock as each whole second of the time left
 * turns, and only then, so the screen draws again once a second (the bar
 * empties on its own between).
 */
export function useTimeLeft(time: GameTime | undefined): number | undefined {
  const endsAt = time?.endsAt?.getTime();
  const [now, setNow] = useState(() => deviceClock.now().getTime());
  useEffect(() => {
    if (endsAt === undefined) return undefined;
    let next: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const at = deviceClock.now().getTime();
      setNow(at);
      const left = endsAt - at;
      if (left > 0) next = setTimeout(tick, left % 1000 || 1000);
    };
    tick();
    return () => {
      clearTimeout(next);
    };
  }, [endsAt]);
  if (time === undefined) return undefined;
  // Never more than the Core gave, before the first tick of a clock run again.
  return endsAt === undefined ? time.left : Math.max(0, Math.min(time.left, endsAt - now));
}

/**
 * Pauses the clock of a timed Game while the app is in the background and
 * runs it again as it comes back, so that time never counts. A pause or a
 * resume that fails is logged.
 */
export function usePauseInBackground(): void {
  const { game } = useComposition();
  const inForeground = useInForeground();
  useEffect(() => {
    void keep('the Game pause or resume', inForeground ? game.resume() : game.pause());
  }, [game, inForeground]);
}

/**
 * Holds the Game while `held`, such as while «Вийти з гри?» asks or the sheet
 * of «Погане питання?» is open: a timed Game's clock stops and an answered
 * Round waits to move on, and both go on once it is no longer held.
 */
export function useHoldGame(held: boolean): void {
  const { game } = useComposition();
  useEffect(() => (held ? game.hold() : undefined), [game, held]);
}
