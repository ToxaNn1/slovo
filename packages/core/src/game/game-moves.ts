import type { Knowledge } from '../knowledge/knowledge';
import type { OwnWords } from '../own-words/own-words';
import type { GivenAnswer } from './answer-forms';
import { markRound } from './answer-mark';
import type { GameAnalytics } from './game-analytics';
import type { GameAwards } from './game-awards';
import type { FinishGame } from './game-finish';
import type { PlayTime } from './game-play-time';
import type { GameSession, InTurn } from './game-session';
import { inPlay } from './game-state';
import { TIME_UP } from './game-time';
import type { MoveOn } from './move-on';
import {
  answerRound,
  plannedAt,
  nextRound,
  openRoundLetter,
  type GameTime,
  type PlayingGame,
  type RoundMove,
} from './round-machine';

/** The moves of the Game in play: an answer, «Далі», the time up, a letter opened, leaving. */
export interface GameMoves {
  /** Answers the current Round in its form; see `Game.answer`. */
  answer(given: GivenAnswer): Promise<void>;
  /** «Далі» after an answer; see `Game.next`. Call it in turn. */
  next(): Promise<void>;
  /**
   * Ends the Game in play once the clock that `ran` started has run out,
   * unless the Game paused or ended since. Call it in turn.
   */
  timeUp(ran: GameTime): Promise<void>;
  /**
   * Shows the first Round and runs the clock of the Game in play once the
   * countdown that `ran` started has ended, unless the Game paused or ended
   * since. Call it in turn.
   */
  countedDown(ran: GameTime): void;
  /**
   * The move on from an answered Round by itself, unless the Game moved on,
   * ended or was left since. A move on that fails to write takes the banner
   * down, so the sheet's «Далі» tries again. Call it in turn.
   */
  moveOn(shown: PlayingGame): Promise<void>;
  /** «Відкрити літеру»; see `Game.openLetter`. */
  openLetter(): void;
  /** Drops the Game in play or just over; see `Game.leave`. */
  leave(): void;
}

export function createGameMoves({
  knowledge,
  ownWords,
  awards,
  analytics,
  time,
  moveOn,
  finish,
  session,
  inTurn,
}: {
  knowledge: Pick<Knowledge, 'answer' | 'confirm'>;
  ownWords: Pick<OwnWords, 'mark'>;
  awards: Pick<GameAwards, 'round' | 'writeRound' | 'earned'>;
  analytics: Pick<GameAnalytics, 'abandoned' | 'countedDown' | 'pickAnswered'>;
  time: Pick<PlayTime, 'run' | 'stop' | 'isOut' | 'clocked' | 'lose'>;
  moveOn: Pick<MoveOn, 'later' | 'stop'>;
  finish: FinishGame;
  session: GameSession;
  inTurn: InTurn;
}): GameMoves {
  /** The Games an answer or the time up is ending, which stay in play until their awards are written. */
  const ending = new WeakSet<PlayingGame>();

  async function timeUp(ran: GameTime): Promise<void> {
    const game = session.state.current;
    if (game?.time !== ran || !inPlay(game)) return;
    time.stop();
    // A letter opened meanwhile is no move; after a failed write the Game ends on its next answer.
    ending.add(game);
    try {
      await finish(game, { ...game, time: TIME_UP, status: 'time-up' });
    } catch (error) {
      ending.delete(game);
      throw error;
    }
  }

  function countedDown(ran: GameTime): void {
    const game = session.state.current;
    if (game?.status !== 'playing' || game.countdown !== ran) return;
    const { countdown: _countdown, ...counted } = game;
    analytics.countedDown();
    session.changeCurrent(
      counted.time === undefined ? counted : { ...counted, time: time.run(counted.time.left) },
    );
  }

  /** The move of the Round machine kept: the Rounds planned after it; the Game it made is for the caller to show. */
  function moved(move: RoundMove | undefined): RoundMove['game'] | undefined {
    const { played } = session;
    if (played !== undefined && move !== undefined) session.played = { ...played, plan: move.plan };
    return move?.game;
  }

  async function answer(given: GivenAnswer): Promise<void> {
    const game = session.state.current;
    if (game === undefined || !inPlay(game) || ending.has(game)) return;
    // The Round shows only after the countdown; with the schedule late, its end comes first.
    const counting = game.countdown;
    if (counting !== undefined) {
      if (time.isOut(counting)) countedDown(counting);
      return;
    }
    const ran = game.time;
    if (ran !== undefined && time.isOut(ran)) {
      await inTurn(() => timeUp(ran));
      return;
    }
    const { played } = session;
    const answered = moved(played && answerRound(played.rules, played.plan, game, given));
    if (answered === undefined) return;
    const round = answered.played.at(-1);
    const planned = played && plannedAt(played.plan.rounds, game.round.number)?.planned;
    if (round?.answer.form === 'pick' && planned?.content.form === 'pick')
      analytics.pickAnswered({
        mode: game.modeId,
        entryId: planned.entry.id,
        keys: planned.content.keys,
        chosen: round.answer.chosen,
        right: round.answer.right,
      });
    const award = round && awards.round(game.modeId, round);
    if (inPlay(answered)) {
      const xpShown = award !== undefined && award.amount > 0 ? award.amount : undefined;
      // A mistake takes play time in a mode where it costs some, which its banner says.
      const cost = round?.right === false ? played?.rules.mode.mistakeCost : undefined;
      const lost = cost !== undefined && answered.time !== undefined ? cost : undefined;
      const verdict: PlayingGame =
        answered.status !== 'answered'
          ? answered
          : answered.answered.kind === 'right'
            ? { ...answered, answered: { kind: 'right', xp: xpShown } }
            : lost === undefined
              ? answered
              : { ...answered, answered: { ...answered.answered, timeLost: lost } };
      const clocked = time.clocked(verdict);
      const shown = lost === undefined ? clocked : time.lose(clocked, lost);
      session.changeCurrent(shown);
      moveOn.later(shown);
      try {
        if (award !== undefined) {
          if (award.piece.changes.size > 0) await inTurn(() => awards.writeRound(award));
          awards.earned(award);
        }
      } catch (error) {
        // The answer is given and its Life taken: its Knowledge Mark is written all the same.
        if (round !== undefined) await inTurn(() => markRound({ knowledge, ownWords }, round));
        throw error;
      }
    } else {
      // A second answer on its way meanwhile is no move; after a failed write the Round is answered again.
      ending.add(game);
      try {
        await inTurn(() => finish(game, answered, award));
      } catch (error) {
        ending.delete(game);
        throw error;
      }
    }
    if (round === undefined) return;
    // The Knowledge Mark of the answer, written in the background of the Game going on.
    await inTurn(() => markRound({ knowledge, ownWords }, round));
  }

  async function next(): Promise<void> {
    const game = session.state.current;
    if (game === undefined || !inPlay(game)) return;
    // A mistake took the last of the play time: the Game ends as its banner is done.
    if (game.status === 'answered' && game.time?.endsAt === undefined && game.time?.left === 0) {
      // The answered Round counts as passed, as a time up between Rounds counts it.
      const { answered: _answered, banner: _banner, ...over } = game;
      await finish(game, {
        ...over,
        roundsPassed: game.roundsPassed + 1,
        time: TIME_UP,
        status: 'time-up',
      });
      return;
    }
    const { played } = session;
    const after = moved(played && nextRound(played.rules, played.plan, game));
    if (after === undefined) return;
    if (inPlay(after)) session.changeCurrent(time.clocked(after));
    else await finish(game, after);
  }

  return {
    answer,
    next,
    timeUp,
    countedDown,
    async moveOn(shown) {
      const game = session.state.current;
      if (game?.status !== 'answered' || game.round !== shown.round) return;
      try {
        await next();
      } catch {
        // The write failed and the Round stays answered: «Далі» tries again,
        // unless the Game was left meanwhile.
        if (session.state.current === game) session.changeCurrent({ ...game, banner: false });
      }
    },
    openLetter() {
      const game = session.state.current;
      const { played } = session;
      const opened =
        played && game && inPlay(game) && game.countdown === undefined && !ending.has(game)
          ? openRoundLetter(played.plan, game)
          : undefined;
      if (opened !== undefined) session.changeCurrent(opened);
    },
    leave() {
      const game = session.state.current;
      // A Game an answer or the time up is ending sends its finish instead.
      if (game !== undefined && inPlay(game) && !ending.has(game)) analytics.abandoned(game);
      session.played = undefined;
      time.stop();
      moveOn.stop();
      if (session.state.current !== undefined) session.changeCurrent(undefined);
    },
  };
}
