import type { UserStateChanges } from '../ports';
import type { StagedPiece } from '../user-state/staged-write';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import type { XpRecord } from './records';
import type { XpLogChange } from './xp-log-state';
import type { XpLogRecords } from './xp-log-records';

const { xpLog: xpRecords } = userStateRecords;

/** How records reach the user state and the log in memory. */
export interface XpLogWrites {
  /** The user-state changes that write the records. */
  readonly changesOf: (added: ReadonlyMap<string, XpRecord>) => UserStateChanges;
  /** The append of several records at once: one write, one change told, and none for no record. */
  readonly stage: (added: ReadonlyMap<string, XpRecord>) => StagedPiece;
  /** Writes the records now, keeps them and tells the change with its `cause`. */
  readonly write: (added: ReadonlyMap<string, XpRecord>, cause?: XpLogChange) => Promise<void>;
}

export function xpLogWrites({
  userState,
  log,
  change,
}: {
  userState: Pick<UserState, 'write'>;
  log: Pick<XpLogRecords, 'keep'>;
  /** Derives the log anew and tells what changed. */
  change: (cause?: XpLogChange) => void;
}): XpLogWrites {
  const changesOf = (added: ReadonlyMap<string, XpRecord>) =>
    new Map([...added].flatMap(([id, record]) => [...xpRecords.record(id).change(record)]));
  return {
    changesOf,
    stage(added) {
      return {
        changes: changesOf(added),
        commit() {
          if (added.size === 0) return;
          for (const [id, record] of added) log.keep(id, record);
          change();
        },
      };
    },
    async write(added, cause = 'other') {
      await userState.write(changesOf(added));
      for (const [id, record] of added) log.keep(id, record);
      change(cause);
    },
  };
}
