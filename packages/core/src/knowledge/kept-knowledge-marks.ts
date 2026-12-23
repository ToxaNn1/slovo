import type { EntryRowModel, EntryRows } from '../entries/entry-row';
import { todayKey } from '../local-date';
import type { Clock, UserStateChanges } from '../ports';
import { staged, writeStaged, type StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import type { KnowledgeRecord } from './knowledge-record';
import type { KnowledgeStateSource } from './knowledge-state';

/** What Knowledge needs of the XP log (ADR 0066): the XP of a Review answer. */
export interface ReviewXp {
  award(action: { readonly source: 'review-answer'; readonly entryId: string }): StagedPiece;
}

/** What a kept change of a Knowledge Mark does beside the mark itself. */
export interface KeptMarkChange {
  /** The Entry's next record, or none to delete it. */
  readonly record: KnowledgeRecord | undefined;
  /** Whether the change adds the Entry's confirmation, removes it or leaves it. */
  readonly confirming: 'add' | 'remove' | 'none';
  /** Whether the change is a Review answer, which earns its XP and keeps its local day. */
  readonly review: boolean;
  /** The changes kept in the same write. */
  readonly also?: UserStateChanges;
}

/**
 * The Knowledge Marks, the confirmed Entries and the Review answers' days as
 * kept in the user state, with the rows the Language Pack has of them. A
 * change is made in memory only once it is written.
 */
export interface KeptKnowledgeMarks extends KnowledgeStateSource {
  /** Reads the Entry's row, once. */
  readRow(entryId: string): Promise<void>;
  /** Whether the Entry's Review answer is its first on today's local day, after a restart too. */
  firstReviewToday(entryId: string): boolean;
  /**
   * Keeps the Entry's next record, or deletes it for nothing, with the
   * Community Counters' changes `counted`, the confirmation the change adds
   * or removes and, for a Review answer, its XP and its local day.
   */
  write(entryId: string, change: KeptMarkChange, counted: UserStateChanges): Promise<void>;
  /** Keeps the Entry confirmed now; it is not confirmed yet. */
  confirm(entryId: string): Promise<void>;
  /** Reads the records again, with the rows of the Entries new among them; the caller runs it in its queue. */
  readAgain(): Promise<void>;
}

/** Reads the kept Knowledge Marks from the user state, once. */
export async function openKeptKnowledgeMarks({
  rows,
  userState,
  clock,
  xp,
}: {
  rows: EntryRows;
  userState: UserState;
  clock: Clock;
  xp: ReviewXp;
}): Promise<KeptKnowledgeMarks> {
  const { knowledge, confirmed: confirmedRecords, reviewAnswered: reviewDays } = userStateRecords;
  let records: ReadonlyMap<string, KnowledgeRecord> = await userState.list(knowledge);
  /** The confirmed Entries' ids, each with the instant it was confirmed, which the Badges count after a Progress reset. */
  let confirmed: ReadonlyMap<string, string> = await userState.list(confirmedRecords);
  /** The local day (`YYYY-MM-DD`) of each Entry's last Review answer, as kept. */
  let reviewedOn: ReadonlyMap<string, string> = await userState.list(reviewDays);
  /** The row of each marked or confirmed Entry the Language Pack has, so the state needs no read. */
  const rowOf = new Map<string, EntryRowModel>(
    await rows.rows([...records.keys(), ...confirmed.keys()]),
  );
  /** The marked Entries that are Retired: none of them is ever due for Review (ADR 0214). */
  const retired = new Set(await rows.retired(records.keys()));

  /** Reads the rows and the Retired mark of the Entries the rows don't have yet. */
  async function readRows(entryIds: Iterable<string>): Promise<void> {
    const unread = [...entryIds].filter((entryId) => !rowOf.has(entryId));
    if (unread.length === 0) return;
    for (const [entryId, row] of await rows.rows(unread)) rowOf.set(entryId, row);
    for (const entryId of await rows.retired(unread)) retired.add(entryId);
  }

  /** The change that confirms the Entry at the instant `at`, or none when it is confirmed already. */
  const confirmation = (entryId: string, at: string): UserStateChanges =>
    confirmed.has(entryId) ? new Map() : confirmedRecords.record(entryId).change(at);

  return {
    get records() {
      return records;
    },
    get confirmed() {
      return confirmed;
    },
    rowOf,
    retired,
    async readRow(entryId) {
      if (rowOf.has(entryId)) return;
      const row = await rows.row(entryId);
      if (row === undefined) return;
      rowOf.set(entryId, row);
      if ((await rows.retired([entryId])).has(entryId)) retired.add(entryId);
    },
    firstReviewToday: (entryId) => reviewedOn.get(entryId) !== todayKey(clock),
    async write(entryId, { record, confirming, review, also }, counted) {
      const today = todayKey(clock);
      const confirmedAt = clock.now().toISOString();
      const reviewXp = review ? xp.award({ source: 'review-answer', entryId }) : undefined;
      const confirmationChange =
        confirming === 'add'
          ? confirmation(entryId, confirmedAt)
          : confirming === 'remove'
            ? confirmedRecords.record(entryId).change(undefined)
            : new Map();
      await writeStaged(userState, [
        staged(knowledge.record(entryId).change(record)),
        staged(counted),
        staged(confirmationChange),
        reviewXp,
        review ? staged(reviewDays.record(entryId).change(today)) : undefined,
        also === undefined ? undefined : staged(also),
      ]);
      if (review) reviewedOn = new Map([...reviewedOn, [entryId, today]]);
      const changed = new Map(records);
      if (record === undefined) changed.delete(entryId);
      else changed.set(entryId, record);
      records = changed;
      if (confirming === 'add') confirmed = new Map([...confirmed, [entryId, confirmedAt]]);
      if (confirming === 'remove')
        confirmed = new Map([...confirmed].filter(([id]) => id !== entryId));
    },
    async readAgain() {
      const [nextRecords, nextConfirmed, nextReviewedOn] = await Promise.all([
        userState.list(knowledge),
        userState.list(confirmedRecords),
        userState.list(reviewDays),
      ]);
      await readRows([...nextRecords.keys(), ...nextConfirmed.keys()]);
      records = nextRecords;
      confirmed = nextConfirmed;
      reviewedOn = nextReviewedOn;
    },
    async confirm(entryId) {
      const confirmedAt = clock.now().toISOString();
      await userState.write(confirmation(entryId, confirmedAt));
      confirmed = new Map([...confirmed, [entryId, confirmedAt]]);
    },
  };
}
