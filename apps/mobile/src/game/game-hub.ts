import { FLASHCARDS_ROW, type GameHubPlay } from '@slovo/core';
import { useUndoToast, type GameRule } from '@slovo/ui';
import { useCallback, useRef, useState } from 'react';

import { useComposition } from '../composition';
import { editionStrings } from '../edition/edition';
import { keep } from '../keep';
import { useSubscribed } from '../opening';
import { useShown } from '../shown-in-effect';
import { useOpenScreen } from '../use-open-screen';
import {
  gameHubGroups,
  gameHubToast,
  gameRules,
  hasGameRules,
  type GameHubGroupRows,
} from './game-modes';

const { game: strings } = editionStrings;

/** The sheet of a mode's rules: before its first Game, or from its card's «i». */
interface GameRulesShown {
  readonly visible: boolean;
  /** Kept while the sheet slides away, so it leaves with its lines. */
  readonly rules: readonly GameRule[];
  /** «Почати»: the rules are read, and the Game starts once the sheet is off the screen. */
  readonly onStart: () => void;
  readonly onClose: () => void;
  readonly onDismissed: () => void;
}

/** What the mode screen draws and does. Its callbacks stay the same from render to render, for the memoised rows. */
export interface GameHubOnScreen {
  readonly groups: readonly GameHubGroupRows[];
  /** The row chosen, whose card is open. */
  readonly chosen: string | undefined;
  /** Whether a tap here chose it, so its card scrolls into sight. */
  readonly picked: boolean;
  /** Whether Flashcards can start, as far as it is known. */
  readonly flashcardsCanStart: boolean;
  readonly choose: (row: string) => void;
  /** «Грати» on the row: a Game, Flashcards on their screen, the mode's rules, or a toast why not. */
  readonly play: (row: string) => void;
  /** Opens the mode's rules. */
  readonly openRules: (modeId: string) => void;
  readonly rules: GameRulesShown;
}

/** The mode screen over the Core's Game hub, in the Edition's words. */
export function useGameHub(): GameHubOnScreen {
  const { game, gameHub } = useComposition();
  const { chosen, picked, flashcards } = useSubscribed(gameHub, ({ state }) => state);
  // The modes alone: an answer of a List Game over this screen changes none, and draws none of it.
  const modes = useSubscribed(game, ({ state }) => state.modes);
  const { mixPlace } = useShown();
  const openScreen = useOpenScreen();
  const showToast = useUndoToast();
  const [rulesOf, setRulesOf] = useState<string | undefined>(undefined);
  const [rulesOpen, setRulesOpen] = useState(false);
  /** The mode «Почати» starts once the sheet is gone, since the sheet goes with this screen. */
  const starting = useRef<string | undefined>(undefined);

  const openRules = useCallback((modeId: string) => {
    setRulesOf(modeId);
    setRulesOpen(true);
  }, []);
  const choose = useCallback(
    (row: string) => {
      void keep('the row chosen on the Game hub', gameHub.choose(row));
    },
    [gameHub],
  );
  const play = useCallback(
    (row: string) => {
      const follow = (done: GameHubPlay | undefined) => {
        if (done?.kind === 'rules') openRules(row);
        else if (done?.kind === 'started' && row === FLASHCARDS_ROW) openScreen('/game/flashcards');
        else if (done?.kind === 'refused' && done.toast !== undefined) {
          showToast({ message: gameHubToast(done.toast, strings, mixPlace), brief: true });
        }
      };
      const rules = row !== FLASHCARDS_ROW && hasGameRules(row, strings);
      void keep('the Game start', gameHub.play(row, { rules })).then(follow);
    },
    [gameHub, mixPlace, openRules, openScreen, showToast],
  );

  return {
    groups: gameHubGroups(modes, strings, { flashcards: flashcards !== undefined }),
    chosen,
    picked,
    flashcardsCanStart: flashcards?.canStart ?? false,
    choose,
    play,
    openRules,
    rules: {
      visible: rulesOpen,
      rules: (rulesOf === undefined ? undefined : gameRules(rulesOf, strings)) ?? [],
      onStart: () => {
        if (rulesOf === undefined) return;
        void keep('the rules read', gameHub.seeRules(rulesOf));
        starting.current = rulesOf;
        setRulesOpen(false);
      },
      onClose: () => {
        setRulesOpen(false);
      },
      onDismissed: () => {
        const modeId = starting.current;
        starting.current = undefined;
        if (modeId !== undefined) play(modeId);
      },
    },
  };
}
