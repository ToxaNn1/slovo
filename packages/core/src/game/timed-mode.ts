import type { GameMode } from './game-mode';
import { definitionPicksAsk, guessWord } from './guess-word';

/** How long a Game of «На час» lasts, in milliseconds of play (ADR 0197). */
const TIMED_GAME_LENGTH = 60_000;

/** The play time a wrong answer takes in «На час», in milliseconds (owner, 25.12). */
const TIMED_MISTAKE_COST = 3_000;

/** The countdown 3-2-1 before every Game of «На час», in milliseconds (owner, 25.12). */
const TIMED_COUNTDOWN = 3_000;

/**
 * «На час», the Core's mode against the clock: 60 seconds of play
 * and no Lives, after a countdown of 3 seconds; a mistake takes 3 seconds of
 * play and moves on, with no answer sheet. Its
 * Rounds are «Вгадай слово» Definition picks of Words at every Round, with no
 * stages, and its result is the right answers.
 */
export const timedMode: GameMode = {
  id: 'timed',
  group: 'speed',
  presentation: { questionFace: 'text' },
  entryKind: 'word',
  lives: 'none',
  roundLimit: 'none',
  timeLimit: TIMED_GAME_LENGTH,
  mistakeCost: TIMED_MISTAKE_COST,
  countdown: TIMED_COUNTDOWN,
  movesOn: true,
  isOn: (edition) => edition.isFeatureEnabled('gameTimed'),
  asks: definitionPicksAsk,
  buildRound: (input) => guessWord.buildRound({ ...input, round: 1 }),
};
