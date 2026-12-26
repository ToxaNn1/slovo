import { MistakeReportSchema, type EntryMistakeType, type ReportedRound } from '@slovo/contracts';

import type { Account } from '../account/account';
import type { Edition } from '../edition/edition';
import type { Backend, Clock, Random, Schedule } from '../ports';
import { openSendQueue, reportedVersionOf, type SendQueueFailure } from '../send-queue';
import type { UserState } from '../user-state/user-state';
import { MISTAKE_REPORT_QUEUE_SIZE } from './records';
import { userStateRecords } from '../user-state-schema';

/**
 * What the reader wrote: in the sheet of «Повідомити про помилку» of an
 * Entry's card, or in the sheet of «Погане питання?» of a pick Round, which
 * reports its options with the Round as the reader saw it (ticket #2697).
 */
export type MistakeReportDraft = {
  /** The id of the Entry of the card, of any of the five kinds, or of the Entry the Round asked about. */
  readonly entryId: string;
  /** The comment as typed; the report carries it trimmed. */
  readonly comment: string;
} & (
  | { readonly type: EntryMistakeType; readonly round?: never }
  | { readonly type: 'options'; readonly round: ReportedRound }
);

/**
 * What a report comes to, for the sheet: `thanked` when the backend took it
 * or it waits in the queue («Дякуємо! Ми перевіримо.»), `too-many-requests`
 * over the daily limit («Забагато повідомлень сьогодні. Спробуй завтра.»),
 * `switched-off` while `mistakeReports` is off, and `invalid` for a draft
 * that is no report, such as «Інше» with no comment. Only `thanked` keeps it.
 */
export type MistakeReportAnswer = 'thanked' | 'too-many-requests' | 'switched-off' | 'invalid';

/**
 * Mistake Reports: the reports a reader sends from an Entry's card or a pick Round,
 * through the one Send queue (`openSendQueue`), a `device-only` queue of at most `MISTAKE_REPORT_QUEUE_SIZE` unsent
 * reports, so a report written offline goes out later. The queue sends at
 * launch, on each return to the foreground and after a report the backend
 * took, oldest first, each by the one retry rule. A report leaves
 * the queue when the backend takes it or refuses it with a 4xx; a queued
 * report that meets too many requests waits for the answer's `Retry-After`,
 * and a new report while it holds is answered `too-many-requests` unsent.
 * Nothing goes out while `mistakeReports` is off in effect, read each time,
 * and the queued reports stay. Nothing it does rejects.
 */
export interface MistakeReports {
  /** Whether the card menu shows «Повідомити про помилку» and a pick Round «Погане питання?»: `mistakeReports` is on in effect. */
  available(): boolean;
  /**
   * Puts the report of the draft in the queue, a 21st unsent one pushing out
   * the oldest, and sends it at once. It answers once the backend took it,
   * refused it, or every try failed; it leaves the queue unless every try
   * failed in a way that may pass, and over the daily limit too, since the
   * reader is told to try tomorrow.
   */
  report(draft: MistakeReportDraft): Promise<MistakeReportAnswer>;
  /** The app is in the foreground, at launch or on a return: sends the queue. */
  foreground(): void;
}

const { mistakeReportQueue } = userStateRecords;

/**
 * A Mistake Report the backend didn't take, as any request may fail, or
 * because it serves no Mistake Reports for the Edition (404).
 */
export type ReportsApiFailure = SendQueueFailure;

/**
 * Opens Mistake Reports apart from the composition, like Sync: they need no
 * Language Pack but the content version of the open one, which every report
 * carries with the Edition and the app version.
 */
export function openMistakeReports({
  userState,
  backend,
  edition,
  appVersion,
  contentVersion,
  clock,
  schedule,
  random,
  account,
}: {
  userState: Pick<UserState, 'read' | 'write'>;
  backend: Pick<Backend, 'reports'>;
  /** The Edition as the app runs it, with each Feature Switch at its effective value. */
  edition: Pick<Edition, 'id' | 'isFeatureEnabled'>;
  /** The app version, the release it belongs to (ADR 0044). */
  appVersion: string;
  /** The content version the Language Pack holds now, read at each report: a Patch moves it on (ADR 0090). */
  contentVersion: () => number;
  clock: Clock;
  /** What the waits between tries wait by. */
  schedule: Schedule;
  /** What the waits between tries are jittered by. */
  random: Random;
  /**
   * The device's Account, whose Session a report goes out with while the
   * reader is signed in; none for an Edition without Accounts.
   */
  account?: Pick<Account, 'withSession'> | undefined;
}): MistakeReports {
  const reportedVersion = reportedVersionOf(appVersion);
  const available = () => edition.isFeatureEnabled('mistakeReports');
  const queue = openSendQueue({
    userState,
    record: mistakeReportQueue,
    size: MISTAKE_REPORT_QUEUE_SIZE,
    call: (report, options) => backend.reports.send(report, options),
    available,
    clock,
    schedule,
    random,
    account,
  });

  return {
    available,
    report(draft) {
      if (!available()) return Promise.resolve('switched-off');
      const parsed = MistakeReportSchema.safeParse({
        ...draft,
        editionId: edition.id,
        appVersion: reportedVersion,
        contentVersion: contentVersion(),
      });
      if (!parsed.success) return Promise.resolve('invalid');
      return queue.add(parsed.data);
    },
    foreground: () => {
      queue.foreground();
    },
  };
}
