import type { FeedbackDraft } from '@slovo/core';
import { useUndoToast } from '@slovo/ui';

import { editionStrings } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';
import { keep } from '../keep';
import { useShell } from '../shell-value';

/**
 * The one send of Feedback «Побажання» (ADR 0245): `undefined` while
 * `feedback` is off in effect, so «Допомога» offers no «Написати нам». A send
 * thanks the reader at once («Дякуємо! Ми все прочитаємо.», offline too) and
 * hands the Feedback to the Core's Send queue, which sends it now or later; if
 * the Core then says the daily limit is spent, or keeps nothing (one that
 * could not be kept answers nothing), a toast in its place says so. The caller
 * closes its sheet first. Needs an `UndoToastProvider` above it.
 */
export function useSendFeedback(): ((draft: FeedbackDraft) => void) | undefined {
  const showToast = useUndoToast();
  const { feedback } = useShell();
  const shown = useEditionInEffect().isFeatureEnabled('feedback');
  if (!shown) return undefined;
  return (draft) => {
    const toasts = editionStrings.feedback;
    showToast({ message: toasts.sent });
    void keep(
      'the Feedback',
      feedback.opened().then((module) => module.send(draft)),
    ).then((answer) => {
      if (answer === 'too-many-requests') showToast({ message: toasts.tooMany });
      else if (answer !== 'thanked') showToast({ message: toasts.failed });
    });
  };
}
