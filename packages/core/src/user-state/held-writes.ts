import { createInTurn, createSubscribers } from '../in-turn';
import type { UserStateChanges } from '../ports';
import type { UserState } from './user-state';
import type { UserStateRecords } from './user-state-record';

/** The changes a user state could not take, held in memory for the app run. */
interface Held {
  readonly changes: Map<string, string | undefined>;
  /** The turn of the writes made while something is held, and how many are in it. */
  readonly inTurn: ReturnType<typeof createInTurn>;
  waiting: number;
  readonly subscribers: ReturnType<typeof createSubscribers<ReadonlySet<string>>>;
}

const heldOf = new WeakMap<UserState, Held>();

/** What is held for the user state: one per app run, so a composition reopened over it reads the same. */
function heldFor(userState: UserState): Held {
  const known = heldOf.get(userState);
  if (known !== undefined) return known;
  const held: Held = {
    changes: new Map(),
    inTurn: createInTurn(),
    waiting: 0,
    subscribers: createSubscribers<ReadonlySet<string>>(),
  };
  // A record written since, whoever wrote it, is newer than the change held for it.
  userState.watch((written) => {
    for (const key of written) held.changes.delete(key);
  });
  heldOf.set(userState, held);
  return held;
}

/** The user state of a composition that opens also when the device takes no write, such as with a full disk. */
export interface OpeningUserState {
  /**
   * Until `opened`, a write the device refuses is reported and held in memory
   * in place of the kept records, so the modules open over it as over one
   * written; after that it rejects as any write does. A read of the
   * device that fails always rejects. What is held is tried again ahead of each later write,
   * and a record someone else wrote meanwhile is left as they wrote it.
   */
  readonly userState: UserState;
  /**
   * The same records for a writer that goes on past its own failure and must
   * know of it: a refused write is reported while opening, but never held.
   */
  readonly neverHeld: UserState;
  /** The composition is open: a write refused from now on rejects. */
  opened(): void;
}

export function holdWritesWhileOpening(
  userState: UserState,
  reportError: (error: unknown) => void,
): OpeningUserState {
  const holding = heldFor(userState);
  const { changes: held, inTurn, subscribers } = holding;
  let opening = true;

  /** Writes what is held, if the device takes it by now; its failure was reported as it was held. */
  async function keepHeld(): Promise<void> {
    try {
      // The map itself, not a copy: the user state reads it once the write's turn comes, when a
      // record written ahead of it, such as by Sync, is no longer among the changes held.
      await userState.write(held);
    } catch {
      return;
    }
    // What is left stands higher in the user state already.
    held.clear();
  }

  function hold(changes: UserStateChanges): void {
    for (const [key, value] of changes) held.set(key, value);
    subscribers.tell(new Set(changes.keys()));
  }

  /** Writes what is held, then `write`, in turn: a write asked for later never lands before it. */
  async function afterHeld(write: () => Promise<void>): Promise<void> {
    holding.waiting += 1;
    try {
      await inTurn(async () => {
        await keepHeld();
        await write();
      });
    } finally {
      holding.waiting -= 1;
    }
  }

  const over = (refused: (error: unknown, changes: UserStateChanges) => void): UserState => ({
    read: (record) =>
      held.has(record.key)
        ? Promise.resolve(record.decode(held.get(record.key)))
        : userState.read(record),
    async list<T>(records: UserStateRecords<T>) {
      // As held when asked: one written while the list is read may be missing from both.
      const heldNow = [...held];
      const values = new Map(await userState.list(records));
      for (const [key, text] of heldNow) {
        if (!key.startsWith(records.prefix)) continue;
        const id = key.slice(records.prefix.length);
        const value = records.record(id).decode(text);
        if (value === undefined) values.delete(id);
        else values.set(id, value);
      }
      return values;
    },
    write(changes) {
      const nothingHeld = held.size === 0 && holding.waiting === 0;
      if (nothingHeld && !opening) return userState.write(changes);
      const write = () =>
        userState.write(changes).catch((error: unknown) => {
          refused(error, changes);
        });
      return nothingHeld ? write() : afterHeld(write);
    },
    watch(listener) {
      const stops = [userState.watch(listener), subscribers.subscribe(listener)];
      return () => {
        for (const stop of stops) stop();
      };
    },
  });

  return {
    userState: over((error, changes) => {
      if (!opening) throw error;
      reportError(error);
      hold(changes);
    }),
    neverHeld: over((error) => {
      if (opening) reportError(error);
      throw error;
    }),
    opened() {
      opening = false;
    },
  };
}
