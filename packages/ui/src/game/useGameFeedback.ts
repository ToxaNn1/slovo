import type { GameOutcome } from '@slovo/core';
import { useCallback, useEffect, useRef } from 'react';

import { useInterfaceSounds } from '../providers/InterfaceSoundsProvider';
import { useGameHaptics } from './useGameHaptics';

/**
 * The one adapter from an outcome the Core states to what the reader hears
 * and feels: the Interface sound of an answer that has one, the haptic of a
 * right or a wrong answer, the Life a wrong answer cost, and a win. The
 * views hand it the outcome and only draw.
 */
export function useGameFeedback(): (outcome: GameOutcome) => void {
  const gameHaptics = useGameHaptics();
  const sounds = useInterfaceSounds();
  return useCallback(
    (outcome) => {
      if (outcome.kind === 'won') {
        gameHaptics.win();
        return;
      }
      if (outcome.sound) sounds.play(outcome.kind);
      if (outcome.kind === 'right') gameHaptics.rightAnswer();
      else {
        gameHaptics.wrongAnswer();
        if (outcome.lifeLost) gameHaptics.lifeLost();
      }
    },
    [gameHaptics, sounds],
  );
}

/**
 * Plays the outcome the view draws, once: each new one as it comes. An
 * answer the view is first drawn with was judged, and played, on an earlier
 * visit, so it stays silent; a win plays as its poster arrives. The ref is
 * what a remount needs: what the outcome played last is the outcome of, so
 * new haptics or sounds, after a change in Settings, find it already played.
 */
export function useOutcomeFeedback(outcome: GameOutcome | undefined): void {
  const play = useGameFeedback();
  const played = useRef<object | undefined>(outcome?.kind === 'won' ? undefined : outcome?.of);
  useEffect(() => {
    if (outcome?.of === played.current) return;
    played.current = outcome?.of;
    if (outcome !== undefined) play(outcome);
  }, [outcome, play]);
}
