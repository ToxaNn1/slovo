import type { EntryRowModel, EntryRows } from './entry-row';
import { createSubscribers, newestFirst } from '../in-turn';
import type { Clock, UserStateChanges } from '../ports';
import type { UserState } from '../user-state/user-state';
import type { UserStateRecords } from '../user-state/user-state-record';
import type { ReadsAgain } from '../read-again';

/**
 * What Favorites and the Hidden Entries share: a list of Entries the user
 * keeps, one user-state record per Entry holding the instant it went in.
 * Internal: `index.ts` does not export it.
 */

/** An Entry in the list: its id and whatever else the list keeps of it. */
interface ListedEntry {
  readonly entryId: string;
}

/**
 * A list of Entries the user keeps, read from the user state once, when it
 * opens. A change is made in memory only once it is written. Its changes are
 * not queued: the caller runs them one at a time, in its own queue, so it can
 * put its own steps in the same turn.
 */
export interface EntryList<Listed extends ListedEntry> extends ReadsAgain {
  /**
   * The Entries, newest first, those that went in at the same instant in a
   * stable order. An id the Language Pack doesn't have is left out. A change
   * never edits this array: it makes a new one and tells the subscribers, so
   * the array stays the same until something changes.
   */
  readonly list: readonly Listed[];
  /** Whether the Entry is in the list. */
  readonly has: (entryId: string) => boolean;
  /**
   * Adds the Entry, as of now, or as of `at` when given. An Entry already in
   * keeps its time, and an id the Language Pack doesn't have is skipped.
   */
  add(entryId: string, at?: Date): Promise<void>;
  /** Takes the Entry out. Gives the time it went in, or nothing when it wasn't in. */
  remove(entryId: string): Promise<Date | undefined>;
  /**
   * Adds the Entries in one write, each as of its own time, as `add` does
   * each; the subscribers hear of it once.
   */
  addMany(added: readonly { readonly entryId: string; readonly at: Date }[]): Promise<void>;
  /**
   * Takes the Entries out in one write; the subscribers hear of it once.
   * Gives those that were in, as they were.
   */
  removeMany(entryIds: readonly string[]): Promise<readonly Listed[]>;
  /** Tells the subscribers of a change the list's owner made beside the list. */
  readonly tell: () => void;
  /** Calls `listener` after each change of the list. Returns the call that stops it. */
  readonly subscribe: (listener: () => void) => () => void;
}

/**
 * Opens the list over its records. `afterWrite`, when given, runs after each
 * change is written and made in memory, so what it reads finds the new list,
 * and before the subscribers hear of it, so a subscriber finds what it
 * changed done. The list follows
 * the written change even when `afterWrite` fails. `writeWith`, when given,
 * makes the write of the Entry going in or out, giving it the changes to
 * write together with it.
 */
export async function openEntryList<Listed extends ListedEntry>({
  records,
  listed,
  timeOf,
  rows,
  userState,
  clock,
  afterWrite,
  writeWith,
}: {
  records: UserStateRecords<string>;
  /** An Entry of the list: its id, what its row in a list shows, and the time it went in under the list's own name. */
  listed: (entryId: string, row: EntryRowModel, at: Date) => Listed;
  /** The time an Entry of the list went in. */
  timeOf: (entry: Listed) => Date;
  rows: EntryRows;
  userState: UserState;
  clock: Clock;
  afterWrite?: () => Promise<void>;
  writeWith?: (
    entryId: string,
    isIn: boolean,
    write: (changes: UserStateChanges) => Promise<void>,
  ) => Promise<void>;
}): Promise<EntryList<Listed>> {
  const newest = newestFirst(timeOf, (entry) => entry.entryId);

  async function read(): Promise<readonly Listed[]> {
    const stored = await userState.list(records);
    const rowOf = await rows.rows(stored.keys());
    return [...stored]
      .flatMap(([entryId, at]) => {
        const row = rowOf.get(entryId);
        return row === undefined ? [] : [listed(entryId, row, new Date(at))];
      })
      .sort(newest);
  }

  let list = await read();
  const subscribers = createSubscribers();

  async function changeList(changed: readonly Listed[]): Promise<void> {
    list = changed;
    try {
      await afterWrite?.();
    } finally {
      subscribers.tell();
    }
  }

  /** Writes the Entry's record, or deletes it for none, with the changes that go with it. */
  async function write(entryId: string, at: Date | undefined): Promise<void> {
    const writeIt = (withIt: UserStateChanges) =>
      userState.write(new Map([...records.record(entryId).change(at?.toISOString()), ...withIt]));
    await (writeWith === undefined
      ? writeIt(new Map())
      : writeWith(entryId, at !== undefined, writeIt));
  }

  /**
   * Writes the records of many Entries, each with the changes that go with
   * it, in one write: each change of `writeWith` is gathered, not written.
   */
  async function writeMany(changed: ReadonlyMap<string, Date | undefined>): Promise<void> {
    const changes = new Map<string, string | undefined>();
    for (const [entryId, at] of changed) {
      const gather = (withIt: UserStateChanges): Promise<void> => {
        for (const [key, value] of [
          ...records.record(entryId).change(at?.toISOString()),
          ...withIt,
        ])
          changes.set(key, value);
        return Promise.resolve();
      };
      await (writeWith === undefined
        ? gather(new Map())
        : writeWith(entryId, at !== undefined, gather));
    }
    await userState.write(changes);
  }

  const has = (entryId: string) => list.some((entry) => entry.entryId === entryId);

  return {
    get list() {
      return list;
    },
    has,
    async add(entryId, at = clock.now()) {
      if (has(entryId)) return;
      const row = await rows.row(entryId);
      if (row === undefined) return;
      await write(entryId, at);
      await changeList([...list, listed(entryId, row, at)].sort(newest));
    },
    async remove(entryId) {
      const removed = list.find((entry) => entry.entryId === entryId);
      if (removed === undefined) return undefined;
      await write(entryId, undefined);
      await changeList(list.filter((entry) => entry !== removed));
      return timeOf(removed);
    },
    async addMany(added) {
      const fresh = added.filter(({ entryId }) => !has(entryId));
      const rowOf = await rows.rows(fresh.map(({ entryId }) => entryId));
      const going = new Map<string, Listed>();
      for (const { entryId, at } of fresh) {
        const row = rowOf.get(entryId);
        if (row !== undefined && !going.has(entryId)) going.set(entryId, listed(entryId, row, at));
      }
      if (going.size === 0) return;
      await writeMany(new Map([...going].map(([entryId, entry]) => [entryId, timeOf(entry)])));
      await changeList([...list, ...going.values()].sort(newest));
    },
    async removeMany(entryIds) {
      const out = new Set(entryIds);
      const removed = list.filter((entry) => out.has(entry.entryId));
      if (removed.length === 0) return removed;
      await writeMany(new Map(removed.map(({ entryId }) => [entryId, undefined])));
      await changeList(list.filter((entry) => !out.has(entry.entryId)));
      return removed;
    },
    async readAgain() {
      const next = await read();
      const kept = (entry: Listed, index: number) => {
        const before = list[index];
        return (
          before?.entryId === entry.entryId && timeOf(before).getTime() === timeOf(entry).getTime()
        );
      };
      if (next.length === list.length && next.every(kept)) return false;
      await changeList(next);
      return true;
    },
    tell: () => {
      subscribers.tell();
    },
    subscribe: subscribers.subscribe,
  };
}
