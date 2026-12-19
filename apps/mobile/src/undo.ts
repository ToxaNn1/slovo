import type { Composition } from '@slovo/core';
import { useUndoToast } from '@slovo/ui';
import { useCallback } from 'react';

import { keep } from './keep';
import { useShell } from './shell-value';

/** An undo a toast offers, as the Core gives it: run in the composition it is handed. */
export type Undo = (open: Composition) => Promise<void>;

/**
 * The one way an undo toast takes a change back: on the tap it opens the
 * latest composition, which a reopen in the toast's seconds may have
 * replaced since the change, waiting for a reopen in flight, whose new
 * composition read the user state before the tap (#2795), and runs the undo
 * in it, through `keep`.
 */
export function useUndo(): (subject: string, undo: Undo) => void {
  const compositionOpening = useShell().composition;
  return useCallback(
    (subject, undo) => {
      void keep(subject, compositionOpening.latest().then(undo));
    },
    [compositionOpening],
  );
}

/**
 * A change an undo toast takes back, such as a hide or a «Показати»: keeps
 * the change, then shows the toast with the message for what it did and its
 * undo, run as `useUndo` runs it. A change that could not be kept is logged
 * and shows nothing; so does one with no message, as an Entry hidden already.
 * Needs an `UndoToastProvider` above it.
 */
export function useUndoableChange(): <T extends { readonly undo: Undo }>(change: {
  readonly subject: string;
  readonly made: Promise<T | undefined>;
  readonly message: (result: T) => string | undefined;
  readonly undoLabel: string;
}) => void {
  const undo = useUndo();
  const showToast = useUndoToast();
  return useCallback(
    ({ subject, made, message, undoLabel }) => {
      void keep(subject, made).then((result) => {
        if (result === undefined) return;
        const text = message(result);
        if (text === undefined) return;
        showToast({
          message: text,
          undoLabel,
          onUndo() {
            undo(`the undo of ${subject}`, result.undo);
          },
        });
      });
    },
    [undo, showToast],
  );
}
