import type { MascotMoment } from '@slovo/contracts';
import type { BadgeState } from '@slovo/core';

/** A Daily Goal met told, `told` telling one apart from the one before. */
export interface Moment {
  readonly state: MascotMoment;
  readonly told: number;
}

/** A new Level reached; `toasted` once its toast has shown in a Game. */
export interface Reached {
  readonly level: number;
  readonly name: string;
  readonly toasted: boolean;
}

/**
 * A Badge just earned: `inGame` on a Game's route, toasted while the Game is
 * in play and stamped once it is not, so no toast covers the «ФІНІШ» poster
 * (owner decision 08.12); toasted on the Daily Crossword, or stamped bare
 * there with the `crosswordBadgeStamp` switch on (board 08.2); stamped
 * elsewhere.
 */
export interface Earned {
  readonly kind: 'inGame' | 'toast' | 'stamp' | 'crosswordStamp';
  readonly badge: BadgeState;
}

/** What is met and not shown yet, and what is on the screen now. */
export interface ScreenFacts {
  /** Off while the reader hides the counters («Без лічильників», ADR 0066). */
  readonly celebrations: boolean;
  /** Whether a Game is in play. */
  readonly playing: boolean;
  /** Whether a Game's «ФІНІШ» poster has had its beat alone; true with no Game too. */
  readonly posterSeen: boolean;
  /** Whether Settings › Перерва is on screen, where the Mascot never shows (owner check 23.11). */
  readonly onStreakBreak: boolean;
  readonly reached: Reached | undefined;
  /** The first of the Badges earned. */
  readonly earned: Earned | undefined;
  readonly moment: Moment | undefined;
}

/**
 * The celebration whose turn it is. One with a `turn` is a Modal, which opens
 * only on a clear screen; `turn` tells it apart from the Modal before it.
 */
export type NextCelebration =
  | { readonly kind: 'nothing' }
  | { readonly kind: 'levelToast'; readonly reached: Reached }
  | { readonly kind: 'levelScreen'; readonly reached: Reached; readonly turn: string }
  | { readonly kind: 'badgeToast'; readonly badge: BadgeState }
  /** The poster stands alone for its beat; the clear screen's wait runs at once, so the stamp comes no later. */
  | { readonly kind: 'stampSoon'; readonly turn: string }
  | {
      readonly kind: 'badgeStamp' | 'crosswordStamp';
      readonly badge: BadgeState;
      readonly turn: string;
    }
  | { readonly kind: 'moment'; readonly moment: Moment };

/**
 * The order of the celebrations: a new Level, then the Badges, then the Daily
 * Goal. A new Level met in play toasts, so the Game and its timer go on; its
 * screen waits for the «ФІНІШ» (app pass 07.12, A-23) and holds nothing back
 * till then.
 */
export function nextCelebration(facts: ScreenFacts): NextCelebration {
  const { playing, reached, earned, moment } = facts;
  if (!facts.celebrations) return { kind: 'nothing' };
  if (reached && !playing)
    return { kind: 'levelScreen', reached, turn: `level-${String(reached.level)}` };
  if (reached && !reached.toasted) return { kind: 'levelToast', reached };
  if (earned) {
    const { kind, badge } = earned;
    if (kind === 'toast' || (kind === 'inGame' && playing)) return { kind: 'badgeToast', badge };
    if (kind === 'inGame' && !facts.posterSeen) return { kind: 'stampSoon', turn: badge.id };
    return {
      kind: kind === 'crosswordStamp' ? 'crosswordStamp' : 'badgeStamp',
      badge,
      turn: badge.id,
    };
  }
  if (moment && !facts.onStreakBreak) return { kind: 'moment', moment };
  return { kind: 'nothing' };
}
