import type { ReportableRound } from '@slovo/core';
import { MistakeReportSheet } from '@slovo/ui';
import { useRef, useState, type ReactNode } from 'react';

import { useSendMistakeReport } from '../mistake-report-send';

/**
 * «Погане питання?» of an answered pick Round (ticket #2697), there only
 * while Mistake Reports are on in effect: `onReportRound` opens the sheet
 * «Що не так із варіантами?» about the Round and holds it, so it waits for the
 * sheet to close before it moves on; `reporting` is on while the sheet is
 * open, for a timed Game's clock to stop meanwhile. «Надіслати» closes the
 * sheet and sends the report as a report from a card does
 * (`useSendMistakeReport`). Needs an `UndoToastProvider` above it.
 */
export function useRoundReport(waitFor: (done: Promise<unknown>) => void): {
  readonly onReportRound: ((round: ReportableRound) => void) | undefined;
  readonly reporting: boolean;
  readonly sheet: ReactNode;
} {
  const [about, setAbout] = useState<ReportableRound | undefined>(undefined);
  /** Lets the Round move on once the sheet closes. */
  const release = useRef<(() => void) | undefined>(undefined);
  const send = useSendMistakeReport();
  const close = () => {
    release.current?.();
    release.current = undefined;
    setAbout(undefined);
  };
  return {
    onReportRound: send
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
          close();
          send?.({ entryId: about.entryId, type: 'options', round: about.round, comment });
        }}
      />
    ),
  };
}
