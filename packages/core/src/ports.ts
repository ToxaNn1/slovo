import type {
  Category,
  CuratedCollection,
  Entry,
  EntryKind,
  IllustrationRow,
  PackMetadata,
  RecordingRow,
  Word,
} from '@slovo/contracts';
import type { ApiClient, Patch } from '@slovo/contracts/api';

import type { CategoryKind } from './entries/entry-kinds';

/**
 * Reads a compiled Language Pack. Each platform supplies an adapter (Node for
 * tests and tooling, expo-sqlite in the mobile shell); the Core only sees this.
 */
export interface ContentReadPort {
  /**
   * Every Category of the pack, with its display name, in the pack's order
   * (the order the Edition declares them in), also one whose Words are all Retired. The pack is the runtime source of
   * Categories, so a content update may add one.
   */
  listCategories(): Promise<readonly Category[]>;
  /**
   * Every Category of Corrections of the pack, a list apart from the Words',
   * with its display name, in the pack's order, also one whose
   * Corrections are all Retired.
   */
  listCorrectionCategories(): Promise<readonly Category[]>;
  /**
   * Every Subcategory that has a Word not retired, with its Category, each once
   * and in no set order (ADR 0239): cheap, as no Word is read for it.
   */
  listSubcategoriesWithWords(): Promise<
    readonly { readonly categoryId: string; readonly subcategoryId: string }[]
  >;
  /**
   * The ids of the Entries of the kind that are not retired, in a stable
   * order; of a kind with Categories, only those of the Category when one is
   * given, so the Mix costs one query per Category. A Retired Entry is left
   * out, so nothing new picks it. One method for every kind: the Entries
   * module's kind table says which kinds there are.
   */
  listIds(kind: EntryKind): Promise<readonly string[]>;
  listIds(kind: CategoryKind, categoryId: string): Promise<readonly string[]>;
  /**
   * Every Word that is not retired, in the order `listIds` gives the Words,
   * read at once, for a feature that needs them all, such as the Game's
   * Distractors.
   */
  listWords(): Promise<readonly Word[]>;
  /**
   * The id and the Lemma of every Word that is not retired, in the order
   * `listIds` gives the Words: all a link from a text to its Word needs, so
   * the Words themselves are not read for it.
   */
  listLemmas(): Promise<readonly Pick<Word, 'id' | 'lemma'>[]>;
  /**
   * The Entries of the ids, whatever their kind, read at once, in no set
   * order: a Retired Entry included, so kept Entries stay reachable, and an
   * id the pack has no Entry for left out. The pack records each id's kind of
   * Entry, so one call reads each kind once.
   */
  getEntries(ids: readonly string[]): Promise<readonly Entry[]>;
  /**
   * The ids of the Words that are not retired and are the standard form for
   * the Correction, in a stable order: a link followed, not a kind listed.
   */
  listLinkedWordIds(correctionId: string): Promise<readonly string[]>;
  /**
   * The ids of the Synonym Rows that are not retired and link the Word as a
   * member while the Word is not retired, in a stable order: a link followed,
   * not a kind listed. A row that names the Word only as its dominant, or
   * only as plain text, doesn't link it.
   */
  listLinkingSynonymRowIds(wordId: string): Promise<readonly string[]>;
  /** Every Curated Collection of the pack, in id order, whatever its publication date. */
  listCuratedCollections(): Promise<readonly CuratedCollection[]>;
  /**
   * Every Retired Word that names the Word replacing it, while the pack holds
   * that Word, in no set order (ADR 0214).
   */
  listReplacedWords(): Promise<readonly ReplacedWord[]>;
}

/** A Retired Word and the Word that replaces it, by id (ADR 0214). */
export interface ReplacedWord {
  readonly id: string;
  readonly replacedBy: string;
}

/**
 * Changes to the user state, by key: a value replaces the record, `undefined`
 * deletes it.
 */
export type UserStateChanges = ReadonlyMap<string, string | undefined>;

/**
 * Keeps the user's state on the device as text records by key, in a writable
 * store apart from the read-only Language Pack. Each platform supplies an
 * adapter (in memory for tests, expo-sqlite in the mobile shell); the Core
 * owns the keys, the values and the schema version.
 */
export interface UserStatePort {
  /** The record stored under the key, if any. */
  get(key: string): Promise<string | undefined>;
  /**
   * Every record whose key starts with the prefix, by key, in no set order.
   * The prefix is matched as it is: case counts, and no character is a
   * wildcard.
   */
  list(prefix: string): Promise<ReadonlyMap<string, string>>;
  /** Applies every change at once, or none of them. */
  write(changes: UserStateChanges): Promise<void>;
}

/**
 * Keeps the reader's picks in the Due Quiz that are not yet marked, as one
 * text, on this device only: apart from the user state, so they never sync.
 * Read and written at once, so a pick outlives an app killed right after it.
 * It never throws: what the device can't keep lasts the app run. One port for
 * the app run, which each composition opens over.
 */
export interface DueQuizPicksPort {
  /** The text set last, if any. */
  get(): string | undefined;
  set(picks: string): void;
}

/**
 * The source of the current time and the device's time zone, injected so
 * behaviour stays testable. Local calendar days follow the time zone.
 */
export interface Clock {
  now(): Date;
  /** The IANA name of the current time zone, such as `Europe/Kyiv`. */
  timeZone(): string;
}

/** A source of random numbers in [0, 1), injected so behaviour stays testable. */
export interface Random {
  next(): number;
}

/**
 * Runs something after a delay, in milliseconds, and returns the way to
 * cancel it. The shell gives the real clock; a test gives its own.
 */
export type Schedule = (run: () => void, delay: number) => () => void;

/**
 * The backend as the Core reaches it: the API contract's client, one function
 * per procedure, which the shell builds with `createApiClient` and a test
 * builds over the contract served in process (ADR 0064). The Core
 * calls it only through `answerOf`, which turns every answer into a value,
 * and `withRetries`, the one retry rule. A call that acts on an
 * Account names its Session as `context.token`.
 */
export type Backend = ApiClient;

/**
 * A request to the backend that failed as any request may: no answer
 * (`offline`), a server error (5xx), too many requests (429, with the seconds
 * of the answer's `Retry-After`, none when it has no such header), or an
 * answer the request never expects (`unexpected`), such as a request the
 * backend refuses (400) or an Edition it doesn't serve (404). The first two
 * may pass by themselves, and they alone are tried again.
 */
export type RequestFailure =
  | {
      readonly ok: false;
      /**
       * `offline`: the request found no backend; `no-answer`: it went, and no
       * answer came in time, so the backend may have done it (ADR 0227).
       */
      readonly reason: 'offline' | 'no-answer' | 'server-error' | 'unexpected';
    }
  | {
      readonly ok: false;
      readonly reason: 'too-many-requests';
      /** How long to wait before the next request, in seconds; none when the answer didn't say. */
      readonly retryAfter: number | undefined;
    };

/** Whether the device lets the app notify: the reader allowed it, denied it, or hasn't been asked yet. */
export type NotificationPermission = 'allowed' | 'denied' | 'not-asked';

/**
 * The sound a notification plays: the Edition's own, named by the file the
 * shell bundles, the system default when the Edition has none, or none at all
 * when the reader switched it off.
 */
export type PlannedSound = { readonly file: string } | 'system' | 'silent';

/**
 * The message of an evening notification: the Streak at risk, the day's Daily
 * Goal not met or, on a day with no Daily Goal, no Word Seen and no Active Day yet.
 */
export type EveningMessage = 'streakWarning' | 'goalNotMet' | 'noWordToday';

/**
 * One notification of the plan: a Word at a local date and time, floating.
 * It has no time zone: it comes at that wall-clock time in
 * whatever time zone the device is in when it is due.
 */
export type PlannedNotification = {
  /** The id of the Edition that planned it, the active Edition (ADR 0065), so a tap opens its target in that Edition. */
  readonly editionId: string;
  /** The local date, `YYYY-MM-DD`. */
  readonly date: string;
  /** The local time, `HH:MM` on a 24-hour clock. */
  readonly time: string;
  /**
   * It comes at once: the reader just picked its time, and its minute has
   * started or is about to. Every other one comes at its time.
   */
  readonly atOnce?: true;
  readonly sound: PlannedSound;
} & (
  | {
      /** A Word's notification, which a tap opens on its Word. */
      readonly kind: 'word';
      /** A title template filled with the Lemma and its Stress marks. */
      readonly title: string;
      /** The primary Definition, cut short at a word boundary. */
      readonly body: string;
      readonly wordId: string;
    }
  | {
      /** An Own Word's notification, which a tap opens on the Own Word. */
      readonly kind: 'ownWord';
      /** The Own Word as the reader wrote it: the title templates are written for Words. */
      readonly title: string;
      /** Its meaning, cut short at a word boundary. */
      readonly body: string;
      readonly ownWordId: string;
    }
  | {
      /** The evening notification of the 1.0 plan: no title and no Word; a tap opens the app. */
      readonly kind: 'evening';
      /** Which of the Edition's evening texts it carries. */
      readonly message: EveningMessage;
      /** The Edition's text of the message. */
      readonly body: string;
    }
  | {
      /** The farewell of the polite pause: no title, under which the device shows the app's name, and no Word. */
      readonly kind: 'farewell';
      /** The Edition's farewell. */
      readonly body: string;
    }
);

/** What a notification is: a Word's, an Own Word's, the evening one or the farewell; a tap reports it to Analytics. */
export type NotificationKind = PlannedNotification['kind'];

/**
 * Schedules the Core's notification plan on the device. The Core plans; the
 * shell implements this port on the platform's notifications.
 */
export interface NotificationSchedulerPort {
  /** Whether the device lets the app notify. */
  permission(): Promise<NotificationPermission>;
  /** Asks the reader for permission, when it isn't asked yet, and reports it. */
  askPermission(): Promise<NotificationPermission>;
  /**
   * Replaces every pending notification with the plan, so the device holds
   * exactly the Core's plan, and delivers now those that come at once. An
   * empty plan cancels them all.
   */
  replacePlan(plan: readonly PlannedNotification[]): Promise<void>;
}

/**
 * A provider's native sign-in sheet (Google's, Apple's), as the Core sees it
 * (ADR 0047). The sheet never rejects: the reader signs in, dismisses it, or
 * it fails.
 */
export interface SignInSheet<
  Proof extends { readonly idToken: string } = { readonly idToken: string },
> {
  /**
   * Shows the sheet and answers the identity token of the reader who signed
   * in, with what else the provider's proof holds, that the reader
   * cancelled, or that it found no network or failed otherwise.
   */
  signIn(): Promise<
    | ({ readonly ok: true } & Proof)
    | { readonly ok: false; readonly reason: 'cancelled' | 'offline' | 'unexpected' }
  >;
}

/**
 * Apple's sign-in sheet: the shell implements this port on Expo's Apple
 * authentication module, on iOS only. Each sign-in makes a fresh random
 * nonce, hands Apple its SHA-256 in hex, which Apple puts in the token, and
 * answers the raw nonce with the token, for the backend to check the two
 * against each other (#2736). Apple keeps nothing on the device for SLOVO to
 * forget when the Session ends.
 */
export interface AppleSignInSheet extends SignInSheet<{
  readonly idToken: string;
  readonly nonce: string;
}> {
  /**
   * Shows Apple's sheet again before an Account with Sign in with Apple is
   * deleted, and answers the fresh authorization code the backend revokes
   * SLOVO at Apple with (App Store Review Guideline 5.1.1(v)), that the
   * reader cancelled, that the device has no Apple sheet (Android, a build
   * without the module), or that it failed otherwise. It never rejects.
   */
  authorize(): Promise<
    | { readonly ok: true; readonly authorizationCode: string }
    | { readonly ok: false; readonly reason: 'cancelled' | 'unavailable' | 'unexpected' }
  >;
}

/** Google's sign-in sheet: the shell implements this port on Google's SDK. */
export interface GoogleSignInSheet extends SignInSheet {
  /**
   * Forgets the Google sign-in this device keeps, once its Session has ended,
   * and with `revoke` also takes back the reader's grant to the app, as when
   * the Account is deleted. The Account goes on whether or not it succeeds.
   */
  forget(options: { readonly revoke: boolean }): Promise<void>;
}

/** A JSON value, as the value of a record travels to the backend and back. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/**
 * One change of a record of the user state, as Sync pushes it and a pull
 * answers it (ADR 0041): the record's key, its value, or `null` for a
 * deletion (a tombstone), and when the Core wrote it, in milliseconds since
 * 1970-01-01 UTC by the device's clock; 0 is older than any change.
 */
export interface RecordChange {
  readonly key: string;
  readonly value: Json;
  readonly changedAt: number;
}

/** This device's Session as the device keeps it: its token and the email of its Account. */
export interface KeptSession {
  readonly token: string;
  readonly email: string;
}

/**
 * Keeps this device's Session, and the tokens of the Sessions signed out on
 * it that the server has not heard of yet: in the Keychain in the mobile
 * shell, in memory in tests and on a development client without the Keychain
 * module. Never in the user state or in a file.
 */
export interface SessionStore {
  /** Keeps the Session, in place of any kept before. */
  keep(session: KeptSession): Promise<void>;
  /** The Session kept, if any. */
  read(): Promise<KeptSession | undefined>;
  /** Forgets the Session kept, if any. */
  forget(): Promise<void>;
  /** The tokens of the sign-outs kept to tell the server, the oldest first. */
  untold(): Promise<readonly string[]>;
  /** Keeps the tokens of the sign-outs still to tell the server, in place of any kept before. */
  keepUntold(tokens: readonly string[]): Promise<void>;
}

export const systemClock: Clock = {
  now: () => new Date(),
  timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
};

export const systemRandom: Random = { next: () => Math.random() };

/**
 * Which Language Pack it is: its content version and its pack
 * format, as the pack's metadata records them.
 */
export type PackVersion = Readonly<Pick<PackMetadata, 'contentVersion' | 'packFormat'>>;

/**
 * The live media of one Word, as the pack holds it after the Patches applied
 * (ADR 0099): each row names a file in the Media Store by the Word id and the
 * hash. A retired row is no longer among them.
 */
export interface WordMedia {
  /** The URL root of the Edition's Media Store, as the pack holds it. */
  readonly mediaBase: string;
  /** The Word's text or stress changed and its Recordings no longer read it (ADR 0090). */
  readonly needsNewRecording: boolean;
  readonly recordings: readonly Omit<RecordingRow, 'retired'>[];
  readonly illustrations: readonly Omit<IllustrationRow, 'retired'>[];
}

/** A file the media cache holds: its path in the Media Store, its size and when it was last played or shown. */
export interface CachedMediaFile {
  readonly path: string;
  readonly size: number;
  readonly usedAt: Date;
}

/**
 * The device's media cache (ADR 0099): files keyed by their path in the Media
 * Store, each written whole or not at all.
 */
export interface MediaCache {
  /** The local URI of a cached file, or undefined. */
  get(path: string): Promise<string | undefined>;
  put(path: string, bytes: Uint8Array, usedAt: Date): Promise<void>;
  /** Marks a cached file played or shown at the time given. */
  touch(path: string, usedAt: Date): Promise<void>;
  evict(path: string): Promise<void>;
  /** Every cached file, with its size. */
  files(): Promise<readonly CachedMediaFile[]>;
}

/** Downloads a file of the Media Store whole; rejects when the download fails. */
export interface MediaFetcher {
  download(url: string): Promise<Uint8Array>;
}

/**
 * The device's writable Language Pack as the content update changes it: its
 * content version and the ETag of the Patch applied last, and the one way to
 * change it, a Patch applied in one transaction (ADR 0090).
 */
export interface ContentStore {
  /** The content version the pack holds now. */
  contentVersion(): number;
  /** The ETag of the Patch applied last, if one was. */
  etag(): string | undefined;
  /**
   * Applies the Patch and keeps its ETag, in one transaction: it rejects a
   * Patch of another Edition or from another content version, and a
   * rejection changes nothing.
   */
  apply(patch: Patch, etag: string): Promise<void>;
  /** The live Recording and Illustration rows of a Word, none for an id the pack has no media of. */
  mediaOf(wordId: string): Promise<WordMedia>;
}

/**
 * The Community Word the backend answers for the running Edition: the Entry
 * readers most added to Favorites in the last full ISO week, with its adds.
 */
export interface CommunityWordAnswer {
  readonly entryId: string;
  readonly adds: number;
}

/** The Community Counters of one Entry, as the backend answers them. */
export interface EntryCounters {
  readonly entryId: string;
  readonly known: number;
  readonly unknown: number;
  readonly saved: number;
}

/** A change of one Community Counter: one taken away, none or one added. */
export type CounterChange = -1 | 0 | 1;

/**
 * A use of an Entry the Community Counters count: its card seen in the Feed,
 * its Pronunciation listened to, its Share Card sent, an answer right or wrong
 * in a Game that names it.
 */
export type CounterUse = 'seen' | 'listened' | 'shared' | 'gameRight' | 'gameWrong';

/** How many times an Entry was used each way, a use never counted left out. */
export type CounterUses = Readonly<Partial<Record<CounterUse, number | undefined>>>;

/**
 * What one Entry's Community Counters change by: its known, unknown and saved
 * counts, and how many times it was used each way.
 */
export interface CounterDelta extends CounterUses {
  readonly known: CounterChange;
  readonly unknown: CounterChange;
  readonly saved: CounterChange;
}

/** One Entry's change of its Community Counters, as the device sends it. */
export interface CounterEvent extends CounterDelta {
  readonly entryId: string;
}
