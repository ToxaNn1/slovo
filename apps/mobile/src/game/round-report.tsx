import type { ReportableRound } from '@slovo/core';
import { MistakeReportSheet } from '@slovo/ui';
import { useState, type ReactNode } from 'react';

import { useSendMistakeReport } from '../mistake-report-send';

/**
 * «Погане питання?» of a pick Round in the Game Review (ticket #2697), there only
 * while Mistake Reports are on in effect: `onReportRound` opens the sheet
 * «Що не так із варіантами?» about the Round. «Надіслати» closes the
 * sheet and sends the report as a report from a card does
 * (`useSendMistakeReport`). Needs an `UndoToastProvider` above it.
 */
export function useRoundReport(): {
  readonly onReportRound: ((round: ReportableRound) => void) | undefined;
  readonly sheet: ReactNode;
} {
  const [about, setAbout] = useState<ReportableRound | undefined>(undefined);
  const send = useSendMistakeReport();
  const close = () => {
    setAbout(undefined);
  };
  return {
    onReportRound: send ? setAbout : undefined,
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
