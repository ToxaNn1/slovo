import type { EntryRowModel, EntryRows } from '../entries/entry-row';
import { createInTurn, createSubscribers, newestFirst } from '../in-turn';
import { isOwnWordId, type OwnWord, type OwnWords } from '../own-words/own-words';
import type { Clock, Random, UserStateChanges } from '../ports';
import type { TextComparison } from '../text/text-comparison';
import type { ReadsAgain } from '../read-again';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';

/** A Collection, as the sheet and the Collections screens draw it. */
export interface Collection {
  readonly id: string;
  /** The name the user gave it, trimmed. */
  readonly name: string;
  /** When the user created it. */
  readonly createdAt: Date;
  /** How many Entries and Own Words are in it. */
  readonly count: number;
  /** How many of them are Entries: what a Collection Link of it can carry. */
  readonly entryCount: number;
  /**
   * What the rows of its newest Entries and Own Words lead with, newest first:
   * the Lemma of a Word, for a Correction the standard equivalent and for an
   * Own Word its text. For the reader's own screens alone.
   */
  readonly newestLemmas: readonly string[];
  /** The id of the Curated Collection it is a copy of; absent for any other. */
  readonly source?: string;
}

/**
 * How long a delete can be undone, in milliseconds: well past the toast that
 * offers it, which shows only once a Collection's screen has slid away and
 * keeps its undo live 3.9 s, so a late tap on it is never lost. The toast
 * alone offers the undo, so nothing can take it later.
 */
export const COLLECTION_UNDO_MS = 10_000;

/**
 * The undo of one delete of a Collection, which `Collections.restore` takes.
 * It holds no composition of its own, so the undo runs in the composition
 * open when it is tapped, also when an outside change reopened it since the
 * delete.
 */
export interface DeletedCollection {
  /** The id of the Collection deleted. */
  readonly collectionId: string;
}

/** What a delete took away, for `restore` to write back. */
interface Deletion {
  readonly name: string;
  readonly createdAt: Date;
  readonly source: string | undefined;
  /** The records of its Entries as they were, also of an Entry the Language Pack no longer has. */
  readonly entryRecords: readonly (readonly [key: string, added: string])[];
  readonly deletedAt: number;
  restored: boolean;
}

/** The deletes still known, by their undo; outside every composition, as the undo outlives a reopen. */
const deletions = new WeakMap<DeletedCollection, Deletion>();

/** The longest name a Collection may have, in characters. */
export const COLLECTION_NAME_MAX_LENGTH = 40;

/** How long a name is as the name rules count it: its characters once trimmed, not its UTF-16 code units. */
export function collectionNameLength(name: string): number {
  return Array.from(name.trim()).length;
}

/** Why a name is refused, for the UI to say in the Edition's words. */
export type CollectionNameRefusal =
  /** Nothing is left of the name once it is trimmed. */
  | 'empty'
  /** More than 40 characters are left. */
  | 'too-long'
  /** Another Collection already has the name, in any letter case. */
  | 'duplicate'
  /** A Saved list the app keeps itself (Favorites) wears the name, in any letter case. */
  | 'reserved';

export type CollectionResult =
  | { readonly ok: true; readonly collection: Collection }
  | { readonly ok: false; readonly reason: CollectionNameRefusal };

/** A rename: kept, `renamed` false when the name was already the Collection's own, or refused with a reason. */
export type RenameResult =
  | { readonly ok: true; readonly collection: Collection; readonly renamed: boolean }
  | { readonly ok: false; readonly reason: CollectionNameRefusal };

/** An Entry in a Collection, as the Collection's screen draws it. */
export interface CollectionEntry {
  readonly entryId: string;
  /** When the user added it to the Collection. */
  readonly addedAt: Date;
  /** What its row in a list shows. */
  readonly row: EntryRowModel;
}

/** What a Collection's screen lists: an Entry or an Own Word. */
export type CollectionItem =
  | (CollectionEntry & { readonly kind: 'entry' })
  | { readonly kind: 'ownWord'; readonly addedAt: Date; readonly word: OwnWord };

/**
 * Collections: the groups of Entries and Own Words the user created and named,
 * with each in as many as the user likes. `of`, `has`, `create`, `add`,
 * `addMany` and `remove` take the id of either. An Own Word that is deleted
 * reads as absent and its record stays, so its undo brings it back here too.
 * They keep any Entry the Language Pack has,
 * Retired or not, and are read from the user state once, when they open, like
 * Favorites, so open one per app session (the Core composition does). A change
 * is made in memory only once it is written.
 */
export interface Collections {
  /**
   * The Collections, newest first. A change never edits this array: it makes a
   * new one and tells the subscribers, so the array stays the same until
   * something changes. A Collection that a change did not touch keeps its
   * object.
   */
  readonly list: readonly Collection[];
  /** The Collections the Entry is in, newest first; the same array until a change. */
  of(entryId: string): readonly Collection[];
  /**
   * The Entries in the Collection, newest first, Retired ones too; nothing for
   * a Collection that doesn't exist. The same array until that Collection
   * changes. Never an Own Word, so whatever leaves the device or shows outside
   * the app reads this list.
   */
  entries(collectionId: string): readonly CollectionEntry[];
  /** The Entries and the Own Words in the Collection, newest first, as `entries` otherwise. */
  items(collectionId: string): readonly CollectionItem[];
  /** Whether the Entry is in the Collection. */
  has(collectionId: string, entryId: string): boolean;
  /**
   * Creates a Collection, as of now, with the Entry already in it when one is
   * given (skipped when the Language Pack doesn't have it). The name is refused with a reason when it breaks the name rules,
   * and nothing is kept.
   */
  create(name: string, entryId?: string): Promise<CollectionResult>;
  /**
   * Creates a Collection, as of now, of the Entries in the order given, the
   * first listed first, skipping those the Language Pack doesn't have, in one
   * write: the copy of a Collection Link. It takes the name, cut to
   * the longest a name may be, or, when another Collection has it in any
   * letter case, the first free of «{name} (2)», «{name} (3)»…, cut so the
   * number fits. A copy of a Curated Collection records its `source`, the
   * Curated Collection's id.
   */
  createCopy(name: string, entryIds: readonly string[], source?: string): Promise<Collection>;
  /**
   * Gives the Collection a new name, by the same rules as `create`; its own
   * name, in any letter case, is not a duplicate. The time it was created, its
   * Entries and its place in the list stay; `renamed` is false when the name
   * is already its own. Nothing for a Collection that doesn't exist.
   */
  rename(collectionId: string, name: string): Promise<RenameResult | undefined>;
  /**
   * Deletes the Collection, its record and the records of its Entries in one
   * write, and resolves to its undo. The Entries stay wherever else they are
   * kept (Favorites, History, other Collections). A Collection that doesn't
   * exist is skipped and resolves to nothing.
   */
  delete(collectionId: string): Promise<DeletedCollection | undefined>;
  /**
   * Brings a deleted Collection back as it was: writes again, in one write,
   * the very records the delete removed (same id, name, time, source and
   * Entry records), so sync and Collection Links see the same Collection. It
   * runs in this composition, whichever composition made the delete.
   * Resolves to it, or to nothing once `COLLECTION_UNDO_MS` have passed since
   * the delete, after it was brought back once, or when a Collection of that
   * id or name is there meanwhile.
   */
  restore(deleted: DeletedCollection): Promise<Collection | undefined>;
  /**
   * Adds the Entry to the Collection, as of now. An Entry already in it keeps
   * the time it was added; an Entry the Language Pack doesn't have, and a
   * Collection that doesn't exist, are skipped.
   */
  add(collectionId: string, entryId: string): Promise<void>;
  /**
   * Adds the Entries to the Collection in one change, as of now, as `add`
   * does each, and resolves to how many went in.
   */
  addMany(collectionId: string, entryIds: readonly string[]): Promise<number>;
  /** Takes the Entry out of the Collection. */
  remove(collectionId: string, entryId: string): Promise<void>;
  /** Calls `listener` after each change of the list. Returns the call that stops it. */
  subscribe(listener: () => void): () => void;
}

const { collections: collectionRecords, collectionEntries: collectionEntryRecords } =
  userStateRecords;

/** How many Lemmas a Collection shows of its newest Entries. */
const NEWEST_LEMMAS = 3;
const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const ID_LENGTH = 8;
const ID_ATTEMPTS = 5;

/** An Entry in a Collection. */
interface Filed {
  readonly addedAt: Date;
  readonly row: EntryRowModel;
}

interface Stored {
  readonly id: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly filed: ReadonlyMap<string, Filed>;
  /** When each Own Word was added, by its id, also of one that is absent now. */
  readonly own: ReadonlyMap<string, Date>;
  readonly source?: string;
}

const NONE: readonly Collection[] = [];
const NO_ENTRIES: readonly CollectionEntry[] = [];
const NO_ITEMS: readonly CollectionItem[] = [];

const newestCollection = newestFirst<Collection>(
  (collection) => collection.createdAt,
  (collection) => collection.id,
);

const idOf = (item: CollectionItem) => (item.kind === 'entry' ? item.entryId : item.word.ownWordId);
const newestItem = newestFirst<CollectionItem>((item) => item.addedAt, idOf);

function viewOf(
  { id, name, createdAt, source }: Stored,
  items: readonly CollectionItem[],
): Collection {
  return {
    id,
    name,
    createdAt,
    count: items.length,
    entryCount: items.filter(({ kind }) => kind === 'entry').length,
    newestLemmas: items
      .slice(0, NEWEST_LEMMAS)
      .map((item) => (item.kind === 'entry' ? item.row.title : item.word.text)),
    ...(source === undefined ? {} : { source }),
  };
}

/** The record of an Entry or an Own Word in a Collection: its id is the Collection id, a `.` and that id. */
const entryRecord = (collectionId: string, entryId: string) =>
  collectionEntryRecords.record(`${collectionId}.${entryId}`);

/** Opens Collections over the user state, for the Core composition. */
export async function openCollections({
  rows,
  ownWords,
  userState,
  clock,
  random,
  comparison,
  reservedNames,
}: {
  rows: EntryRows;
  ownWords: Pick<OwnWords, 'get' | 'subscribe'>;
  userState: UserState;
  clock: Clock;
  random: Random;
  /** How the Edition compares text: two names are one when their Comparison Keys are, as a typed answer's. */
  comparison: TextComparison;
  /** The names of the Saved lists the app keeps itself, in the Edition's words, which no Collection takes. */
  reservedNames: readonly string[];
}): Promise<Collections & ReadsAgain> {
  const nameKey = (name: string) => comparison.key(name, 'typedAnswer');
  const reservedKeys = new Set(reservedNames.map(nameKey));
  /** The Collections as kept, each with its Entries the Language Pack has and its Own Words. */
  async function readStored(): Promise<Map<string, Stored>> {
    const [storedCollections, storedEntries] = await Promise.all([
      userState.list(collectionRecords),
      userState.list(collectionEntryRecords),
    ]);
    const kept = [...storedEntries].flatMap(([id, added]) => {
      // Neither id holds a `.`, so the first one splits them.
      const dot = id.indexOf('.');
      const collectionId = id.slice(0, dot);
      // An Entry of a Collection whose record is absent (deleted on another
      // device, or still to come with a later page of a pull) reads as absent,
      // and its record is left as it is (ADR 0013).
      if (dot < 0 || !storedCollections.has(collectionId)) return [];
      return [{ collectionId, entryId: id.slice(dot + 1), added }];
    });
    const rowOf = await rows.rows(
      kept.map(({ entryId }) => entryId).filter((id) => !isOwnWordId(id)),
    );
    const filedByCollection = new Map<string, Map<string, Filed>>();
    const ownByCollection = new Map<string, Map<string, Date>>();
    for (const { collectionId, entryId, added } of kept) {
      if (isOwnWordId(entryId)) {
        const own = ownByCollection.get(collectionId) ?? new Map<string, Date>();
        ownByCollection.set(collectionId, own.set(entryId, new Date(added)));
        continue;
      }
      const row = rowOf.get(entryId);
      if (row === undefined) continue;
      const filed = filedByCollection.get(collectionId) ?? new Map<string, Filed>();
      filed.set(entryId, { addedAt: new Date(added), row });
      filedByCollection.set(collectionId, filed);
    }
    const read = new Map<string, Stored>();
    for (const [id, { name, createdAt, source }] of storedCollections) {
      read.set(id, {
        id,
        name,
        ...(source === undefined ? {} : { source }),
        createdAt: new Date(createdAt),
        filed: filedByCollection.get(id) ?? new Map<string, Filed>(),
        own: ownByCollection.get(id) ?? new Map<string, Date>(),
      });
    }
    return read;
  }

  const collections = await readStored();
  /** What each Collection lists, made when asked for and dropped when that Collection changes. */
  const itemsOf = new Map<string, readonly CollectionItem[]>();
  function items(collectionId: string): readonly CollectionItem[] {
    const collection = collections.get(collectionId);
    if (collection === undefined) return NO_ITEMS;
    let made = itemsOf.get(collectionId);
    if (made === undefined) {
      made = [
        ...[...collection.filed].map(([entryId, { addedAt, row }]) => ({
          kind: 'entry' as const,
          entryId,
          addedAt,
          row,
        })),
        ...[...collection.own].flatMap(([ownWordId, addedAt]) => {
          const word = ownWords.get(ownWordId);
          return word === undefined ? [] : [{ kind: 'ownWord' as const, addedAt, word }];
        }),
      ].sort(newestItem);
      itemsOf.set(collectionId, made);
    }
    return made;
  }

  const views = new Map<string, Collection>();
  for (const stored of collections.values()) {
    views.set(stored.id, viewOf(stored, items(stored.id)));
  }

  const write = (changes: UserStateChanges) => userState.write(changes);
  const inTurn = createInTurn();

  let list: readonly Collection[] = NONE;
  /** The Entries of each Collection, made when asked for and dropped when that Collection changes. */
  const entriesOf = new Map<string, readonly CollectionEntry[]>();
  let byEntry = new Map<string, readonly Collection[]>();
  const subscribers = createSubscribers();

  /** Makes the list and the Collections of each Entry again from the views, newest first. */
  function remake(): void {
    list = [...views.values()].sort(newestCollection);
    byEntry = new Map();
    for (const collection of list) {
      for (const item of items(collection.id)) {
        byEntry.set(idOf(item), [...(byEntry.get(idOf(item)) ?? NONE), collection]);
      }
    }
  }
  remake();

  /** Keeps the Collection in memory, what it lists made anew. Returns its new view. */
  function keep(stored: Stored): Collection {
    collections.set(stored.id, stored);
    itemsOf.delete(stored.id);
    entriesOf.delete(stored.id);
    const view = viewOf(stored, items(stored.id));
    views.set(stored.id, view);
    return view;
  }

  // An Own Word edited, deleted or brought back shows so in its Collections at once.
  ownWords.subscribe(() => {
    const holding = [...collections.values()].filter(({ own }) => own.size > 0);
    if (holding.length === 0) return;
    holding.forEach(keep);
    remake();
    subscribers.tell();
  });

  /** Keeps the changed Collection and tells the subscribers. Returns its new view. */
  function change(stored: Stored): Collection {
    const view = keep(stored);
    remake();
    subscribers.tell();
    return view;
  }

  function entries(collectionId: string): readonly CollectionEntry[] {
    if (!collections.has(collectionId)) return NO_ENTRIES;
    let made = entriesOf.get(collectionId);
    if (made === undefined) {
      made = items(collectionId).flatMap((item) =>
        item.kind === 'entry'
          ? [{ entryId: item.entryId, addedAt: item.addedAt, row: item.row }]
          : [],
      );
      entriesOf.set(collectionId, made);
    }
    return made;
  }

  /** Whether the Collection lists the Entry or the Own Word. */
  function has(collectionId: string, id: string): boolean {
    const collection = collections.get(collectionId);
    if (collection === undefined) return false;
    return collection.filed.has(id) || (collection.own.has(id) && ownWords.get(id) !== undefined);
  }

  /** Why the name is refused for the Collection (a new one, or the one of `ownId`), if it is. */
  function refusalOf(name: string, ownId?: string): CollectionNameRefusal | undefined {
    if (name === '') return 'empty';
    if (collectionNameLength(name) > COLLECTION_NAME_MAX_LENGTH) return 'too-long';
    const key = nameKey(name);
    if (reservedKeys.has(key)) return 'reserved';
    return list.some((collection) => collection.id !== ownId && nameKey(collection.name) === key)
      ? 'duplicate'
      : undefined;
  }

  function newId(): string {
    for (let attempt = 0; attempt < ID_ATTEMPTS; attempt += 1) {
      const id = `k_${Array.from(
        { length: ID_LENGTH },
        () => ID_ALPHABET[Math.floor(random.next() * ID_ALPHABET.length)],
      ).join('')}`;
      if (!collections.has(id)) return id;
    }
    throw new Error('The random port gave no free Collection id.');
  }

  /** The Collection with those of the Entries and Own Words it can take, and their records. */
  async function withAdded(
    collection: Stored,
    ids: readonly string[],
    addedAt: Date,
  ): Promise<{ next: Stored; records: ReadonlyMap<string, string | undefined>; added: number }> {
    const fresh = [...new Set(ids)].filter((id) => !has(collection.id, id));
    const rowOf = await rows.rows(fresh.filter((id) => !isOwnWordId(id)));
    const filed = new Map(collection.filed);
    const own = new Map(collection.own);
    const records = new Map<string, string | undefined>();
    let added = 0;
    for (const id of fresh) {
      const row = rowOf.get(id);
      if (row !== undefined) filed.set(id, { addedAt, row });
      else if (isOwnWordId(id) && ownWords.get(id) !== undefined) own.set(id, addedAt);
      else continue;
      added += 1;
      mergeInto(records, entryRecord(collection.id, id).change(addedAt.toISOString()));
    }
    return { next: { ...collection, filed, own }, records, added };
  }

  async function create(untrimmed: string, entryId?: string): Promise<CollectionResult> {
    const name = untrimmed.trim();
    const reason = refusalOf(name);
    if (reason !== undefined) return { ok: false, reason };
    const id = newId();
    const createdAt = clock.now();
    const changes = new Map<string, string | undefined>(
      collectionRecords.record(id).change({ name, createdAt: createdAt.toISOString() }),
    );
    const empty = { id, name, createdAt, filed: new Map(), own: new Map() };
    const { next, records } = await withAdded(
      empty,
      entryId === undefined ? [] : [entryId],
      createdAt,
    );
    mergeInto(changes, records);
    await write(changes);
    return { ok: true, collection: change(next) };
  }

  /** The name, or the first free of it numbered « (2)», « (3)»…, each cut to the longest a name may be. */
  function freeName(name: string): string {
    const taken = new Set(list.map((collection) => nameKey(collection.name)));
    for (let number = 1; ; number += 1) {
      const suffix = number === 1 ? '' : ` (${String(number)})`;
      // Count characters, not UTF-16 code units.
      const cut = Array.from(name)
        .slice(0, COLLECTION_NAME_MAX_LENGTH - suffix.length)
        .join('')
        .trimEnd();
      if (!taken.has(nameKey(`${cut}${suffix}`))) return `${cut}${suffix}`;
    }
  }

  async function createCopy(
    untrimmed: string,
    entryIds: readonly string[],
    source?: string,
  ): Promise<Collection> {
    const name = freeName(untrimmed.trim());
    const id = newId();
    const createdAt = clock.now();
    const rowOf = await rows.rows(entryIds);
    const changes = new Map<string, string | undefined>(
      collectionRecords.record(id).change({
        name,
        createdAt: createdAt.toISOString(),
        ...(source === undefined ? {} : { source }),
      }),
    );
    const filed = new Map<string, Filed>();
    for (const entryId of entryIds) {
      const row = rowOf.get(entryId);
      if (row === undefined || filed.has(entryId)) continue;
      // A millisecond apart, the first given the newest, so the copy lists them in the order given.
      const addedAt = new Date(createdAt.getTime() - filed.size);
      filed.set(entryId, { addedAt, row });
      mergeInto(changes, entryRecord(id, entryId).change(addedAt.toISOString()));
    }
    await write(changes);
    return change({
      id,
      name,
      createdAt,
      filed,
      own: new Map(),
      ...(source === undefined ? {} : { source }),
    });
  }

  async function rename(
    collectionId: string,
    untrimmed: string,
  ): Promise<RenameResult | undefined> {
    const collection = collections.get(collectionId);
    if (collection === undefined) return undefined;
    const name = untrimmed.trim();
    const reason = refusalOf(name, collectionId);
    if (reason !== undefined) return { ok: false, reason };
    // Keeping the name as it is changes nothing.
    const view = views.get(collectionId);
    if (name === collection.name && view !== undefined) {
      return { ok: true, collection: view, renamed: false };
    }
    await write(
      collectionRecords.record(collectionId).change({
        name,
        createdAt: collection.createdAt.toISOString(),
        ...(collection.source === undefined ? {} : { source: collection.source }),
      }),
    );
    return { ok: true, collection: change({ ...collection, name }), renamed: true };
  }

  async function deleteCollection(collectionId: string): Promise<DeletedCollection | undefined> {
    const collection = collections.get(collectionId);
    if (collection === undefined) return undefined;
    // Every record of its Entries, also one of an Entry the Language Pack no longer has.
    const prefix = `${collectionId}.`;
    const entryRecords = [...(await userState.list(collectionEntryRecords))].filter(([key]) =>
      key.startsWith(prefix),
    );
    const changes = new Map<string, string | undefined>(
      collectionRecords.record(collectionId).change(undefined),
    );
    for (const [key] of entryRecords) {
      mergeInto(changes, collectionEntryRecords.record(key).change(undefined));
    }
    await write(changes);
    collections.delete(collectionId);
    views.delete(collectionId);
    itemsOf.delete(collectionId);
    entriesOf.delete(collectionId);
    remake();
    subscribers.tell();
    const deleted: DeletedCollection = Object.freeze({ collectionId });
    deletions.set(deleted, {
      name: collection.name,
      createdAt: collection.createdAt,
      source: collection.source,
      entryRecords,
      deletedAt: clock.now().getTime(),
      restored: false,
    });
    return deleted;
  }

  async function restore(deleted: DeletedCollection): Promise<Collection | undefined> {
    const deletion = deletions.get(deleted);
    const { collectionId } = deleted;
    if (
      deletion === undefined ||
      deletion.restored ||
      clock.now().getTime() - deletion.deletedAt >= COLLECTION_UNDO_MS ||
      collections.has(collectionId) ||
      refusalOf(deletion.name) !== undefined
    ) {
      return undefined;
    }
    const { name, createdAt, source, entryRecords } = deletion;
    const prefix = `${collectionId}.`;
    const added = new Map(entryRecords.map(([key, at]) => [key.slice(prefix.length), at]));
    // The rows as this composition's Language Pack has them, as `openCollections` reads them.
    const rowOf = await rows.rows([...added.keys()].filter((id) => !isOwnWordId(id)));
    const back = new Map<string, string | undefined>(
      collectionRecords.record(collectionId).change({
        name,
        createdAt: createdAt.toISOString(),
        ...(source === undefined ? {} : { source }),
      }),
    );
    for (const [key, at] of entryRecords) {
      mergeInto(back, collectionEntryRecords.record(key).change(at));
    }
    await write(back);
    deletion.restored = true;
    const filed = new Map<string, Filed>();
    const own = new Map<string, Date>();
    for (const [entryId, at] of added) {
      if (isOwnWordId(entryId)) own.set(entryId, new Date(at));
      const row = rowOf.get(entryId);
      if (row !== undefined) filed.set(entryId, { addedAt: new Date(at), row });
    }
    return change({
      id: collectionId,
      name,
      createdAt,
      filed,
      own,
      ...(source === undefined ? {} : { source }),
    });
  }

  async function addMany(collectionId: string, ids: readonly string[]): Promise<number> {
    const collection = collections.get(collectionId);
    if (collection === undefined) return 0;
    const { next, records, added } = await withAdded(collection, ids, clock.now());
    if (added === 0) return 0;
    await write(records);
    change(next);
    return added;
  }

  async function add(collectionId: string, id: string): Promise<void> {
    await addMany(collectionId, [id]);
  }

  async function remove(collectionId: string, id: string): Promise<void> {
    const collection = collections.get(collectionId);
    if (collection === undefined || !has(collectionId, id)) return;
    await write(entryRecord(collectionId, id).change(undefined));
    const filed = new Map(collection.filed);
    const own = new Map(collection.own);
    filed.delete(id);
    own.delete(id);
    change({ ...collection, filed, own });
  }

  /** Reads the Collections again; one that reads as before keeps its view. */
  async function readAgain(): Promise<boolean> {
    const read = await readStored();
    const unchanged = (stored: Stored) => {
      const before = collections.get(stored.id);
      return before !== undefined && sameStored(before, stored);
    };
    if (read.size === collections.size && [...read.values()].every(unchanged)) return false;
    for (const id of collections.keys()) {
      if (read.has(id)) continue;
      collections.delete(id);
      views.delete(id);
      itemsOf.delete(id);
      entriesOf.delete(id);
    }
    for (const stored of read.values()) {
      if (!unchanged(stored)) keep(stored);
    }
    remake();
    subscribers.tell();
    return true;
  }

  return {
    get list() {
      return list;
    },
    of: (entryId) => byEntry.get(entryId) ?? NONE,
    entries,
    items,
    has,
    create: (name, entryId) => inTurn(() => create(name, entryId)),
    createCopy: (name, entryIds, source) => inTurn(() => createCopy(name, entryIds, source)),
    rename: (collectionId, name) => inTurn(() => rename(collectionId, name)),
    delete: (collectionId) => inTurn(() => deleteCollection(collectionId)),
    restore: (deleted) => inTurn(() => restore(deleted)),
    add: (collectionId, entryId) => inTurn(() => add(collectionId, entryId)),
    addMany: (collectionId, entryIds) => inTurn(() => addMany(collectionId, entryIds)),
    remove: (collectionId, entryId) => inTurn(() => remove(collectionId, entryId)),
    readAgain: () => inTurn(readAgain),
    subscribe: subscribers.subscribe,
  };
}

/** Whether a Collection reads as before: its name, source, time made and each Entry and Own Word with its time added. */
function sameStored(one: Stored, other: Stored): boolean {
  if (one.name !== other.name || one.source !== other.source) return false;
  if (
    one.createdAt.getTime() !== other.createdAt.getTime() ||
    one.filed.size !== other.filed.size ||
    one.own.size !== other.own.size
  ) {
    return false;
  }
  return (
    [...one.filed].every(
      ([id, { addedAt }]) => other.filed.get(id)?.addedAt.getTime() === addedAt.getTime(),
    ) && [...one.own].every(([id, addedAt]) => other.own.get(id)?.getTime() === addedAt.getTime())
  );
}

function mergeInto(target: Map<string, string | undefined>, changes: UserStateChanges): void {
  for (const [key, value] of changes) target.set(key, value);
}
