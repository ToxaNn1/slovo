import type { MistakeReports } from '@slovo/core';
import { useUndoToast } from '@slovo/ui';

import { editionStrings } from './edition/edition';
import { useEditionInEffect } from './edition/remote-switches';
import { keep } from './keep';
import { useShell } from './shell-value';

/** The report a sheet hands over: about an Entry's card, or the options of a pick Round. */
export type MistakeReportDraft = Parameters<MistakeReports['report']>[0];

/**
 * The one send of a Mistake Report, from an Entry's card or a pick Round:
 * `undefined` while Mistake Reports are off in effect, so the caller offers
 * nothing. A send thanks the reader at once («Дякуємо! Ми перевіримо.»,
 * offline too) and hands the report to the Core's queue, which sends it now
 * or later; if the Core then says the daily limit is spent, or keeps no
 * report (one that could not be kept answers nothing), a toast in its place
 * says so. The caller closes its sheet first. Needs an `UndoToastProvider`
 * above it.
 */
export function useSendMistakeReport(): ((draft: MistakeReportDraft) => void) | undefined {
  const showToast = useUndoToast();
  const { mistakeReports } = useShell();
  const shown = useEditionInEffect().isFeatureEnabled('mistakeReports');
  if (!shown) return undefined;
  return (draft) => {
    const toasts = editionStrings.mistakeReport;
    showToast({ message: toasts.sent });
    void keep(
      'the Mistake Report',
      mistakeReports.opened().then((reports) => reports.report(draft)),
    ).then((answer) => {
      if (answer === 'too-many-requests') showToast({ message: toasts.tooMany });
      else if (answer !== 'thanked') showToast({ message: toasts.failed });
    });
  };
}
