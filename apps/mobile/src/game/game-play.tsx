import type { CurrentGame } from '@slovo/core';
import { GameEndPoster, GameRound } from '@slovo/ui';
import { useState } from 'react';

import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useGameActions, useHoldGame, usePauseInBackground, useTimeLeft } from '@/game/game';
import { gameModeStrings } from '@/game/game-modes';
import { useRoundReport } from '@/game/round-report';
import { MascotAs } from '@/mascot/mascot';

const { game: strings } = editionStrings;

/**
 * A Game that is on, from the Games hub or a List Game: a Round with its
 * answer sheet, or the end poster with its Game Review. A timed Game's timer
 * ticks, and stops while the app is in the background, and so does its countdown. A Round's question
 * stands on the ground and the Mascot beside it while their switches are on.
 * Needs an `UndoToastProvider` above it, for the toasts of «Погане питання?».
 */
export function GamePlay({
  game,
  bestResult,
  onAgain,
  onLeave,
}: {
  game: CurrentGame;
  /** The mode's Best result; none for a List Game, which keeps none. */
  bestResult: number | undefined;
  onAgain: () => void;
  /** Leaves the Game, midway or from its end. */
  onLeave: () => void;
}) {
  const actions = useGameActions();
  const inEffect = useEditionInEffect();
  // «Вийти з гри?» holds the Game while it asks: a timed Game's clock stops (QA 10.12).
  const [exitAsked, setExitAsked] = useState(false);
  // «Погане питання?» holds it too while its sheet is open, so its Round waits for it to close.
  const report = useRoundReport(actions.hold);
  usePauseInBackground();
  useHoldGame(exitAsked);
  const timeLeft = useTimeLeft(game.time);
  const countdownLeft = useTimeLeft(game.status === 'playing' ? game.countdown : undefined);
  const { end } = game;
  const mode = gameModeStrings(strings.modes, game.modeId);
  return (
    <>
      {end !== undefined ? (
        <GameEndPoster
          game={game}
          end={end}
          bestResult={bestResult}
          onAgain={onAgain}
          onToGames={onLeave}
          review={inEffect.isFeatureEnabled('gameReview')}
          onReportRound={report.onReportRound}
          mascot={
            // The board's Mascot: glad for «ВЛУЧНО!», sad for «НЕ ЗДАВАЙСЯ!» and «Розминка!».
            <MascotAs state={end.kind !== 'lives-over' && end.onTarget ? 'happy' : 'sad'} onRed />
          }
        />
      ) : (
        <GameRound
          game={game}
          timeLeft={timeLeft}
          countdownLeft={countdownLeft}
          title={mode.title}
          label={mode.roundLabel}
          onAnswer={actions.answer}
          onNext={actions.next}
          onLeave={onLeave}
          onExitAsked={setExitAsked}
          onOpenLetter={actions.openLetter}
          mascot={
            inEffect.isFeatureEnabled('gameRoundMascot')
              ? ({ state, width }) => <MascotAs state={state} width={width} />
              : undefined
          }
          onWaitFor={actions.waitFor}
          onReportRound={report.onReportRound}
        />
      )}
      {report.sheet}
    </>
  );
}
