import type { ReportableRound } from '@slovo/core';
import { MistakeReportSheet, useUndoToast } from '@slovo/ui';
import { useRef, useState, type ReactNode } from 'react';

import { editionStrings } from '../edition/edition';
import { useEditionInEffect } from '../edition/remote-switches';
import { keep } from '../keep';
import { useShell } from '../shell-value';

/**
 * «Погане питання?» of an answered pick Round (ticket #2697), there only
 * while Mistake Reports are on in effect: `onReportRound` opens the sheet
 * «Що не так із варіантами?» about the Round and holds it, so it waits for the
 * sheet to close before it moves on; `reporting` is on while the sheet is
 * open, for a timed Game's clock to stop meanwhile. «Надіслати» closes the
 * sheet, thanks the reader at once, as a report from a card does, and hands
 * the report to the Core's queue, which sends it now or later. Needs an
 * `UndoToastProvider` above it.
 */
export function useRoundReport(waitFor: (done: Promise<unknown>) => void): {
  readonly onReportRound: ((round: ReportableRound) => void) | undefined;
  readonly reporting: boolean;
  readonly sheet: ReactNode;
} {
  const [about, setAbout] = useState<ReportableRound | undefined>(undefined);
  /** Lets the Round move on once the sheet closes. */
  const release = useRef<(() => void) | undefined>(undefined);
  const showToast = useUndoToast();
  const { mistakeReports } = useShell();
  const shown = useEditionInEffect().isFeatureEnabled('mistakeReports');
  const close = () => {
    release.current?.();
    release.current = undefined;
    setAbout(undefined);
  };
  return {
    onReportRound: shown
      ? (round) => {
          waitFor(
            new Promise<void>((resolve) => {
              release.current = resolve;
            }),
          );
          setAbout(round);
        }
      : undefined,
    reporting: about !== undefined,
    sheet: (
      <MistakeReportSheet
        about="options"
        testID="round-report"
        visible={about !== undefined}
        onClose={close}
        onSend={({ comment }) => {
          if (about === undefined) return;
          const toasts = editionStrings.mistakeReport;
          close();
          showToast({ message: toasts.sent });
          // One that could not be kept answers nothing, and the toast says it failed.
          void keep(
            'the Mistake Report of a Round',
            mistakeReports
              .opened()
              .then((reports) =>
                reports.report({
                  entryId: about.entryId,
                  type: 'options',
                  round: about.round,
                  comment,
                }),
              ),
          ).then((answer) => {
            if (answer === 'too-many-requests') showToast({ message: toasts.tooMany });
            else if (answer !== 'thanked') showToast({ message: toasts.failed });
          });
        }}
      />
    ),
  };
}
