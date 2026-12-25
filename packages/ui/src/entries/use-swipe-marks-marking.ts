'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import type { KnowledgeMark } from '@slovo/core';
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { FeedPageState } from '../primitives/FeedPage';
import { useUndoToast } from '../primitives/UndoToast';
import { useEdition } from '../providers/EditionProvider';
import { useHaptics } from '../providers/HapticsProvider';
import { swipeMarkLayout } from '../tokens';
import type { SwipeMarksCard } from './use-swipe-marks-card';
import { BACK, markText } from './SwipeMarksMotion';

/** The side swipes of an Entry card. */
export interface EntrySwipe {
  /** The Knowledge Mark the card shows; none on an Entry with no mark. */
  readonly mark: KnowledgeMark | undefined;
  /** Sets the mark a swipe went to: right for Known, left for Unknown. */
  readonly onMark: (mark: KnowledgeMark) => void;
  /** Undoes the mark the last swipe set, from the undo toast; with none, a mark shows no toast. */
  readonly onUndo?: (() => void) | undefined;
}

/** What setting a mark needs from the card and its page. */
export interface SwipeMarksMarkingInput {
  /** The card's swipe and page turns as of its latest render, which the callbacks read when they run. */
  readonly latest: RefObject<SwipeMarksLatest>;
  readonly correction: boolean;
  readonly reduceMotion: boolean;
  readonly card: SwipeMarksCard;
}

/** The card's swipe and page turns as of its latest render. */
export interface SwipeMarksLatest extends EntrySwipe {
  readonly turnToNext: FeedPageState['turnToNext'];
  readonly turnBackHere: FeedPageState['turnBackHere'];
}

/** How the card sets a mark, shows its undo toast and puts the mark back. */
export interface SwipeMarksMarking {
  /**
   * Sets the mark a swipe or a VoiceOver action went to. When the pager turns
   * on after it, the toast waits for the next Entry, so the turn doesn't close it.
   */
  readonly setMark: (to: KnowledgeMark, turnsOn: boolean) => void;
  /**
   * A release set the mark; under Reduce Motion the pager turns on at once.
   * A card that flies off has turned the pager already, on the UI thread.
   */
  readonly release: (to: KnowledgeMark, flew: boolean) => void;
  /** Shows the toast that waited for the next Entry to come in. */
  readonly showToastAfterTurn: () => void;
}

/**
 * Sets the card's mark, shows the undo toast for it, and on an undo brings the
 * card back in from its side and puts the mark back once it is home.
 */
export function useSwipeMarksMarking({
  latest,
  correction,
  reduceMotion,
  card,
}: SwipeMarksMarkingInput): SwipeMarksMarking {
  const { strings } = useEdition();
  const texts = strings.knowledge.swipe;
  const haptics = useHaptics();
  const showToast = useUndoToast();
  const { offset, drag, flying } = card;

  /** The mark whose toast waits for the next Entry to come in. */
  const toastAfterTurn = useRef<KnowledgeMark | undefined>(undefined);

  /** An undo taken from the toast whose mark goes back once the card is home. */
  const undoPending = useRef(false);
  /** Puts the mark back, if an undo is waiting for the card to come home. */
  const settleUndo = useCallback(() => {
    if (!undoPending.current) return;
    undoPending.current = false;
    latest.current.onUndo?.();
  }, [latest]);
  // A card that leaves before it is home still puts its mark back.
  useEffect(() => settleUndo, [settleUndo]);

  const showMarkToast = useCallback(
    (to: KnowledgeMark) => {
      if (latest.current.onUndo === undefined) return;
      showToast({
        message: markText(texts.toasts, to, correction),
        undoLabel: texts.undo,
        onUndo: () => {
          latest.current.turnBackHere?.();
          flying.value = false;
          drag.value = 0;
          undoPending.current = true;
          if (reduceMotion) {
            offset.value = 0;
            settleUndo();
            return;
          }
          // The reverse of the fly: the card comes in from its side as the pager turns back.
          // The mark goes back once it is home, so the render the change sets off lands
          // on a card at rest rather than freezing it half way in.
          offset.value = withSequence(
            withTiming(to === 'known' ? swipeMarkLayout.offScreen : -swipeMarkLayout.offScreen, {
              duration: 0,
            }),
            withSpring(0, BACK, () => {
              'worklet';
              scheduleOnRN(settleUndo);
            }),
          );
        },
      });
    },
    [correction, drag, flying, latest, offset, reduceMotion, settleUndo, showToast, texts],
  );

  const setMark = useCallback(
    (to: KnowledgeMark, turnsOn: boolean) => {
      // An undo still on its way home goes first, so it never takes back this mark.
      settleUndo();
      const current = latest.current;
      if (current.mark === to) return;
      haptics.selection();
      current.onMark(to);
      if (turnsOn) toastAfterTurn.current = to;
      else showMarkToast(to);
    },
    [haptics, latest, settleUndo, showMarkToast],
  );

  const showToastAfterTurn = useCallback(() => {
    const to = toastAfterTurn.current;
    toastAfterTurn.current = undefined;
    if (to !== undefined) showMarkToast(to);
  }, [showMarkToast]);

  const release = useCallback(
    (to: KnowledgeMark, flew: boolean) => {
      const turnsOn = flew || (reduceMotion && latest.current.turnToNext !== undefined);
      setMark(to, turnsOn);
      if (turnsOn && !flew) {
        latest.current.turnToNext?.();
        showToastAfterTurn();
      }
    },
    [latest, reduceMotion, setMark, showToastAfterTurn],
  );

  return { setMark, release, showToastAfterTurn };
}
