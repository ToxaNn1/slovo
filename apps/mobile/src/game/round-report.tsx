import type { ReportableRound } from '@slovo/core';
import { MistakeReportSheet } from '@slovo/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useSendMistakeReport } from '../mistake-report-send';

/**
 * «Погане питання?» of an answered pick Round (ticket #2697), there only
 * while Mistake Reports are on in effect: `onReportRound` opens the sheet
 * «Що не так із варіантами?» about the Round and `hold`s the Game until it
 * closes: a timed Game's clock stops and the Round waits to move on.
 * «Надіслати» closes the
 * sheet and sends the report as a report from a card does
 * (`useSendMistakeReport`). Needs an `UndoToastProvider` above it.
 */
export function useRoundReport(hold: () => () => void): {
  readonly onReportRound: ((round: ReportableRound) => void) | undefined;
  readonly sheet: ReactNode;
} {
  const [about, setAbout] = useState<ReportableRound | undefined>(undefined);
  /** Releases the Game once the sheet closes. */
  const release = useRef<(() => void) | undefined>(undefined);
  const send = useSendMistakeReport();
  // A screen left with the sheet open leaves no Game held.
  useEffect(
    () => () => {
      release.current?.();
    },
    [],
  );
  const close = () => {
    release.current?.();
    release.current = undefined;
    setAbout(undefined);
  };
  return {
    onReportRound: send
      ? (round) => {
          release.current?.();
          release.current = hold();
          setAbout(round);
        }
      : undefined,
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
