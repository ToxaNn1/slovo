/**
 * The ports of the server Core: what its modules need from the world, which
 * the backend's adapters give. Modules take them in an object of dependencies,
 * so a test gives its own.
 */
import type {
  ActionKey,
  CollectionLink,
  CountedQuestion,
  CounterEvent,
  Feedback,
  MistakeReport,
  ForceUpdateMinimum,
  ForceUpdateMinimums,
  Platform,
  Rule,
} from '@slovo/contracts';
import type {
  EasBuild,
  Milestone,
  PullRequest,
  RecentCiRun,
  Release,
  CountedLimit,
  AnalyticsPlatform,
  AnalyticsReaders,
} from '@slovo/contracts/admin-api';

/** The current time, injected so the rules that read it stay testable. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** Randomness, injected so the rules that draw on it stay testable. */
export interface Random {
  /** A whole number from 0 up to, not including, `bound`. */
  int(bound: number): number;
}

/** An Account as the server Core sees it. */
export interface AccountRecord {
  readonly id: string;
  /** Trimmed and lower-cased. */
  readonly email: string;
  readonly createdAt: Date;
}

/** What checking a Sign-in code gives the Authenticator. */
export type CodeCheck =
  | ({ readonly ok: true } & SignedIn)
  /** The code is not the one last sent to the email; `triesLeft` more may be tried. */
  | { readonly ok: false; readonly reason: 'wrong-code'; readonly triesLeft: number }
  /** No code is waiting for the email: it ran out of time, or none was sent. */
  | { readonly ok: false; readonly reason: 'code-expired' }
  /** Every try of the code is spent. */
  | { readonly ok: false; readonly reason: 'too-many-tries' };

/** Who a Google identity token names, as Google verified it. */
export interface GoogleIdentity {
  /** Google's own id of the person, which never changes; the email may. */
  readonly subject: string;
  /** The email as the token carries it. */
  readonly email: string;
  /** Whether Google has verified that the person owns the email. */
  readonly emailVerified: boolean;
  /**
   * Whether Google hosts the email itself: a Gmail address, or one of a
   * Google Workspace. For any other, `emailVerified` tells of a check in the
   * past, and the address may be someone else's since.
   */
  readonly emailHosted: boolean;
}

/** What verifying a Google identity token gives. */
export type GoogleTokenCheck =
  | { readonly ok: true; readonly identity: GoogleIdentity }
  /** The backend has no Google client id, so no token can be for it. */
  | { readonly ok: false; readonly reason: 'not-configured' }
  /** The token is not a Google identity token, its signature doesn't check, or it has expired. */
  | { readonly ok: false; readonly reason: 'invalid-token' }
  /** The token was issued to an app that is not SLOVO: its audience is none of the client ids. */
  | { readonly ok: false; readonly reason: 'foreign-audience' };

/**
 * Verifies Google identity tokens (`jose` with Google's kept keys in the
 * backend): the signature against Google's keys, the issuer, the expiry and
 * the audience against SLOVO's client ids, which come from the environment.
 */
export interface GoogleVerifier {
  verify(idToken: string): Promise<GoogleTokenCheck>;
}

/** Who an Apple identity token names, as Apple signed it. */
export interface AppleIdentity {
  /** Apple's own id of the person for SLOVO's apps, which never changes; the email may. */
  readonly subject: string;
  /** The email as the token carries it: the reader's own, or a private relay address (ADR 0047). */
  readonly email: string;
  /**
   * Whether Apple hosts the email itself: an iCloud Mail address or a private
   * relay one. For any other, Apple's check of it was in the past, and the
   * address may be someone else's since.
   */
  readonly emailHosted: boolean;
}

/** What verifying an Apple identity token gives. */
export type AppleTokenCheck =
  | { readonly ok: true; readonly identity: AppleIdentity }
  /**
   * The token is not an Apple identity token, its signature doesn't check, it
   * has expired or is too old, its email is not verified, or its nonce is not
   * the hash of the one sent.
   */
  | { readonly ok: false; readonly reason: 'invalid-token' }
  /** The token was issued to an app that is not the Edition's: its audience is not the bundle id. */
  | { readonly ok: false; readonly reason: 'foreign-audience' };

/**
 * Verifies Apple identity tokens (`jose` with Apple's kept keys in the
 * backend): the signature against Apple's keys, the issuer, the expiry, its
 * age, the audience against the Edition's bundle id, SLOVO's client id at
 * Apple (ADR 0047), and that Apple verified the email. With the raw `nonce`
 * the app sent, the token's `nonce` claim must be its SHA-256 in hex.
 */
export interface AppleVerifier {
  verify(idToken: string, bundleId: string, nonce?: string): Promise<AppleTokenCheck>;
}

/** What revoking SLOVO at Apple with an authorization code gives. */
export type AppleRevocation =
  | { readonly ok: true }
  /** The backend has no Sign in with Apple key, so it can't ask Apple. */
  | { readonly ok: false; readonly reason: 'not-configured' }
  /**
   * Apple refused the code or the revocation, or could not be reached; the
   * error says which, with no code, token or other personal data.
   */
  | { readonly ok: false; readonly reason: 'failed'; readonly error: Error };

/**
 * Revokes SLOVO's authorization at Apple when an Account with Sign in with
 * Apple is deleted (App Store Review Guideline 5.1.1(v)): it exchanges the
 * app's fresh authorization code for a token at Apple's `/auth/token` and
 * revokes it at `/auth/revoke`, as the app of the bundle id, SLOVO's client
 * id at Apple. It keeps no Apple token.
 */
export interface AppleRevoker {
  revoke(authorizationCode: string, bundleId: string): Promise<AppleRevocation>;
}

/** What a sign-in that proved its identity gives: a new Session of the Account. */
export interface SignedIn {
  readonly token: string;
  readonly account: AccountRecord;
}

/**
 * Signs readers in: keeps the Sign-in codes and the Sessions of the Accounts
 * (better-auth in the backend). Emails reach it trimmed and lower-cased. The
 * rules of both are its own (spec #333): how long a code signs in, how many
 * tries it has and that a spent code stays spent, and how long a Session lasts.
 */
export interface Authenticator {
  /**
   * Makes a new Sign-in code for the email, in place of any code made for it
   * before, and gives it back to be sent. It keeps only the code's hash and
   * the Edition it was requested in.
   */
  createCode(email: string, editionId: string): Promise<string>;
  /**
   * The Edition the code waiting for the email was requested in; none when
   * no code waits, or the code was sent before its Edition was kept.
   */
  codeEdition(email: string): Promise<string | undefined>;
  /**
   * Checks the code against the one last made for the email. The first right
   * code for an email creates its Account; a right code starts a Session.
   */
  checkCode(email: string, code: string): Promise<CodeCheck>;
  /**
   * Signs in the Account of the identity's email, creating it when the email
   * has none, and records the Google identity as a Sign-in method of the
   * Account once. The email is verified and normalised already. None, and
   * nothing changes, when Google doesn't host the email and its Account
   * exists without this identity recorded.
   */
  signInWithGoogle(identity: GoogleIdentity): Promise<SignedIn | undefined>;
  /**
   * Signs in the Account of the identity's email, creating it when the email
   * has none, and records the Apple identity as a Sign-in method of the
   * Account once. The email is normalised already. None, and nothing changes,
   * when Apple doesn't host the email and its Account exists without this
   * identity recorded.
   */
  signInWithApple(identity: AppleIdentity): Promise<SignedIn | undefined>;
  /**
   * The Session the token carries, by its id, with its Account, if the
   * Session is on. Using a Session extends it.
   */
  sessionOf(
    token: string,
  ): Promise<{ readonly id: string; readonly account: AccountRecord } | undefined>;
  /** Ends the Session the token carries, if it is on. */
  revoke(token: string): Promise<void>;
  /** Ends every Session of the Account. */
  revokeAll(accountId: string): Promise<void>;
  /**
   * Deletes the Account with its Sessions, sign-in methods and the records
   * Sync keeps of it in every Edition, and the Sign-in codes waiting for its
   * email, and appends the Action of an owner admin's deletion to the Action
   * log (ADR 0088), all at once.
   */
  delete(account: AccountRecord, logged?: LoggedAction): Promise<void>;
  /**
   * The Account of the email, normalised already, with the Google and Apple
   * sign-in methods recorded for it; none when the email has no Account.
   */
  accountOf(email: string): Promise<ReaderAccount | undefined>;
  /** The Account of the id, with the Google and Apple sign-in methods recorded for it; none when no Account has it. */
  accountById(accountId: string): Promise<ReaderAccount | undefined>;
  /** When each Session of the Account began and was last used, newest first; none for an unknown id. */
  sessionTimesOf(accountId: string): Promise<readonly SessionTimes[]>;
  /**
   * One page of the Accounts whose email holds `search`, lower-cased already
   * (every Account without one), newest first, with the Google and Apple
   * sign-in methods recorded for each, and the count of every match.
   */
  accounts(query: {
    readonly search: string;
    readonly offset: number;
    readonly limit: number;
  }): Promise<AccountsPage>;
  /** How many Accounts there are, of every Edition (ADR 0163). */
  accountCount(): Promise<number>;
  /** When each Account made at or after `since` was made, of every Edition. */
  accountsMadeSince(since: Date): Promise<readonly Date[]>;
  /** How many Accounts have each Sign-in method recorded, of every Edition. */
  recordedSignInMethodCounts(): Promise<Readonly<Record<RecordedSignInMethod, number>>>;
}

/** A Sign-in method an Account keeps a record of; a Sign-in code reaches every Account. */
export type RecordedSignInMethod = 'google' | 'apple';

/** When a Session began and when it was last used, as an owner admin reads it. */
export interface SessionTimes {
  readonly startedAt: Date;
  readonly lastUsedAt: Date;
}

/** An Account as the owner admin lists it. */
export interface ReaderAccount {
  readonly account: AccountRecord;
  readonly signInMethods: readonly RecordedSignInMethod[];
}

/** A page of the owner admin's list of Accounts, with the count of every match. */
export interface AccountsPage {
  readonly accounts: readonly ReaderAccount[];
  readonly total: number;
}

/** An email to one reader, in plain text. */
export interface Mail {
  readonly to: string;
  /** The sender's name, which the reader sees beside the sender's address. */
  readonly senderName: string;
  /** One line. */
  readonly subject: string;
  readonly text: string;
}

/** Sends emails (ZeptoMail's HTTPS API in the backend). */
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** A period of days, both ends included, each as `YYYY-MM-DD` (Kyiv days). */
export interface AnalyticsPeriod {
  readonly from: string;
  readonly to: string;
}

/**
 * The events a read of Аналітика counts: of some Editions, over a period, and
 * of the readers chosen by the event's `signedIn` and of the platform chosen
 * by the event's `platform` (older events: `$os_name` or `$os`).
 */
export interface AnalyticsScope {
  readonly editionIds: readonly string[];
  readonly period: AnalyticsPeriod;
  readonly readers: AnalyticsReaders;
  readonly platform: AnalyticsPlatform;
}

/**
 * One aggregate read of the Analytics events of some Editions. Every read
 * answers counts per key only, never a person or an id, but
 * `anonymousReaders` and the reads of one reader by the Install id.
 */
export type AnalyticsQuery =
  | (AnalyticsScope & {
      /** People active on each day (key: the day). */
      readonly kind: 'activeByDay';
    })
  | (AnalyticsScope & {
      /** Відвідини started on each day (key: the day). */
      readonly kind: 'visitsByDay';
    })
  | (AnalyticsScope & {
      /** The median length of a Відвідини in seconds (one row, key `median`). */
      readonly kind: 'visitSeconds';
    })
  | (AnalyticsScope & {
      /** People active on each kind of device (key: `ios`, `android` …). */
      readonly kind: 'devices';
    })
  | (AnalyticsScope & {
      /** People active on each app version (key: the version). */
      readonly kind: 'appVersions';
    })
  | (AnalyticsScope & {
      /** The seconds of the Відвідини that ended on each day (key: the day). */
      readonly kind: 'secondsByDay';
    })
  | (AnalyticsScope & {
      /**
       * The Games of each Game Mode (key: the mode): started, finished, won,
       * the median and the total seconds of the finished ones, and the total
       * seconds of the abandoned ones.
       */
      readonly kind:
        | 'gamesStarted'
        | 'gamesFinished'
        | 'gamesWon'
        | 'gameMedianSeconds'
        | 'gameTotalSeconds'
        | 'gameAbandonedSeconds';
    })
  | (AnalyticsScope & {
      /** The most viewed screens (key: the screen), the most first, at most `limit`. */
      readonly kind: 'screens';
      readonly limit: number;
    })
  | (AnalyticsScope & {
      /** The most used Feature Switch screens (key: the feature), the most first, at most `limit`. */
      readonly kind: 'features';
      readonly limit: number;
    })
  | (AnalyticsScope & {
      /**
       * The taps of each named control on each screen, the most first, at most
       * `limit` (key: the screen's route and the control's id, one space between:
       * neither holds a space).
       */
      readonly kind: 'taps';
      readonly limit: number;
    })
  | (AnalyticsScope & {
      /**
       * «Аудиторія» (PostHog's people counted per key): the language
       * (`uk-UA`), the time zone (`Europe/Kyiv`), the system and its version
       * (`iOS 18.1`), the screen size in points (`393×852`), the Sign-ins by
       * Sign-in method; the people by their last answer to the notification
       * permission (`true`, `false`); and the opened notifications (events,
       * not people) by kind.
       */
      readonly kind:
        | 'languages'
        | 'timeZones'
        | 'osVersions'
        | 'screenSizes'
        | 'signIns'
        | 'notificationPermission'
        | 'notificationsOpened';
    })
  | (AnalyticsScope & {
      /**
       * The habits and the progress of «Звички й поступ», one kind per card.
       * By day (key: the day): the Daily Goals met, the Streaks broken, the
       * Streak freezes used, the Breaks started, the Daily Crosswords solved,
       * the Moods unpicked and skipped. Readers by PostHog's person: the Daily
       * Goal chosen (key: the goal, `none` for no goal), the Level reached (key:
       * the Level), the Badge earned (key: the Badge). Times: the Review answers
       * (key: the mark), the Quick Question answers (key: `true` when right,
       * `false`), the Moods chosen (key: the Mood).
       */
      readonly kind:
        | 'dailyGoalsChosen'
        | 'dailyGoalsMetByDay'
        | 'streaksBrokenByDay'
        | 'freezesUsedByDay'
        | 'breaksStartedByDay'
        | 'levelsReached'
        | 'badgesEarned'
        | 'dailyCrosswordsByDay'
        | 'reviewAnswers'
        | 'quickQuestionAnswers'
        | 'moodsChosen'
        | 'moodsUnpickedByDay'
        | 'moodsSkippedByDay';
    })
  | (AnalyticsScope & {
      /**
       * The people whose first Відвідини was on a day of the period, by the
       * Kyiv week of that day and the days after it they were active on (key:
       * the week's Monday and 0, 1, 7 or 30, one space between; 0 is everyone).
       */
      readonly kind: 'retention';
    })
  | (AnalyticsScope & {
      /**
       * The readers, by PostHog's person, who saw each onboarding step (key:
       * the step) and who finished the onboarding (key: `true` when they
       * skipped it, `false` past its last step).
       */
      readonly kind: 'onboardingSteps' | 'onboardingFinished';
    })
  | (AnalyticsScope & {
      /** The Entries seen on each day (key: the day). */
      readonly kind: 'seenByDay';
    })
  | (AnalyticsScope & {
      /**
       * The Known and Unknown marks of Entries (key: the mark, `known` or
       * `unknown`, one space, then the Entry's Rarity, Category id or Entry
       * kind; empty for an Entry without it).
       */
      readonly kind: 'marksByRarity' | 'marksByCategory' | 'marksByEntryKind';
    })
  | (AnalyticsScope & {
      /**
       * How many times each setting took each value, the most first, at most
       * `limit` (key: the setting and its value, one space between: a setting
       * holds no space).
       */
      readonly kind: 'settingChoices';
      readonly limit: number;
    })
  | (AnalyticsScope & {
      /** The pronunciation plays by the Narrator Voice that spoke (key: its id; empty for a play sent without it). */
      readonly kind: 'pronunciationsByNarratorVoice';
    })
  | (AnalyticsScope & {
      /**
       * The Solve time of the Daily Crosswords solved with one: how many
       * (key: `solves`), the median seconds (key: `median`) and the lower and
       * upper quartile (keys: `lower`, `upper`); no row while none was solved.
       */
      readonly kind: 'dailyCrosswordSeconds';
    })
  | (AnalyticsScope & {
      /**
       * The changes of a Notification time by its slot and hour (key: `word`
       * or `reminder`, one space, then the hour 0 to 23).
       */
      readonly kind: 'notificationHours';
    })
  | (AnalyticsScope & {
      /** The readers, by PostHog's person, who answered each NPS score (key: the score). */
      readonly kind: 'npsScores';
    })
  | (AnalyticsScope & {
      /**
       * The pronunciation plays, Word history opens, Favorites adds and
       * Favorites removes (key: the Entry kind), the Share Cards shared (key:
       * the card kind) and the searches with no result (key: the query length).
       */
      readonly kind:
        | 'pronunciationsByEntryKind'
        | 'historyOpensByEntryKind'
        | 'favoritesAddedByEntryKind'
        | 'favoritesRemovedByEntryKind'
        | 'sharesByCard'
        | 'searchesWithoutResultByLength';
    })
  | (AnalyticsScope & {
      /**
       * The readers, by PostHog's person, by each number of their newest weekly
       * snapshot in the period (key: the number): the Streak and the
       * Favorites, Collections and Known counts.
       */
      readonly kind:
        'snapshotStreak' | 'snapshotFavorites' | 'snapshotCollections' | 'snapshotKnown';
    })
  | (AnalyticsScope & {
      /** The openings of the app (events, not people) by entry point (key: `icon`, `widget` …). */
      readonly kind: 'appOpenings';
    })
  | (AnalyticsScope & {
      /**
       * The pick Rounds answered (`pickAnswered`), as `pickChoicesOf` reads
       * them. `pickOptionShows`: the shows of each option (key:
       * `pickOptionKey`); `pickChoices`: the picks of each option, right or
       * not (key: `pickChoiceKey`); each the most first, at most `limit`.
       */
      readonly kind: 'pickOptionShows' | 'pickChoices';
      readonly limit: number;
    })
  | (AnalyticsScope & {
      /** The pick Rounds answered of each mode, right or not (key: `pickModeKey`). */
      readonly kind: 'pickRounds';
    })
  | {
      /** People active in each Variant of an A/B Feature Switch (key: the Variant). */
      readonly kind: 'variants';
      readonly editionIds: readonly string[];
      readonly readers: AnalyticsReaders;
      readonly platform: AnalyticsPlatform;
      readonly feature: string;
    }
  | {
      /**
       * Every reader PostHog keeps, by the Install id, over all the time it
       * keeps: the one read that names a reader, for Безпека and never with an
       * Account. Its key is `anonymousReaderKey` of the reader, its count the
       * reader's events.
       */
      readonly kind: 'anonymousReaders';
      readonly editionIds: readonly string[];
    }
  | {
      /**
       * One reader by the Install id, a query value, over all the time
       * PostHog keeps, one kind per card of the reader's page in Безпека and
       * never with an Account. `readerSeen`: one row, its key
       * `anonymousReaderKey` of the reader, its count the reader's events;
       * none for an id with no event. `readerVisits`: each ended Відвідини,
       * newest first, at most `limit` (key: its end in Unix seconds and its
       * seconds, one space between). `readerScreens`: the screens opened (key:
       * the route), the most first. `readerTaps`: the taps (key: the screen's
       * route and the control's id, one space between). `readerGames`: the
       * Games started and finished (key: the Game Mode, the event's name and
       * the status, empty for a start, one space apart). `readerEventsByDay`:
       * the events (key: the Kyiv day and the event's name, one space
       * between). `readerDevice`: the facts of the newest event, a row each
       * (key: `device`, `os`, `app`, `language`, `timeZone` or `screen`, one
       * space, then the value, empty when the event lacked it).
       */
      readonly kind:
        | 'readerSeen'
        | 'readerVisits'
        | 'readerScreens'
        | 'readerTaps'
        | 'readerGames'
        | 'readerEventsByDay'
        | 'readerDevice';
      readonly editionIds: readonly string[];
      readonly installId: string;
      readonly limit: number;
    }
  | {
      /**
       * The Variant one reader, by the Install id, is in of each of these A/B
       * Feature Switches (key: the feature, one space, then the Variant of the
       * newest event that has one, empty for none).
       */
      readonly kind: 'readerVariants';
      readonly editionIds: readonly string[];
      readonly installId: string;
      readonly features: readonly string[];
    };

/** A count of one key of an aggregate read. */
export interface AnalyticsRow {
  readonly key: string;
  readonly count: number;
}

/** What PostHog answers a read: its rows, or that it can't answer now. */
export type AnalyticsAnswer =
  { readonly ok: true; readonly rows: readonly AnalyticsRow[] } | { readonly ok: false };

/** Reads the aggregates of the Analytics events (PostHog in the backend). */
export interface PostHogPort {
  query(query: AnalyticsQuery): Promise<AnalyticsAnswer>;
}

/** How many requests a window of time takes. */
export interface RequestLimit {
  readonly requests: number;
  readonly windowSeconds: number;
}

/**
 * Counts requests under a key in windows of time, one key at a time (Postgres
 * in the backend). A key's window opens with its first request after the
 * last window ended, and lasts as long as the limit asks.
 */
export interface RateLimits {
  /**
   * Takes a request under the key at `now` as `weight` requests, at most the
   * limit's, into its window when they fit in the limit, and answers whether
   * they did and when the window ends. A request that does not fit counts
   * nothing.
   */
  take(
    key: string,
    limit: RequestLimit,
    now: Date,
    weight: number,
  ): Promise<{ readonly taken: boolean; readonly windowEnds: Date }>;
  /** What the key's window holds at `now`; none when it has no window running. */
  peek(
    key: string,
    now: Date,
  ): Promise<{ readonly count: number; readonly windowEnds: Date } | undefined>;
  /** Takes `weight` requests back out of the key's window, none below nothing. */
  giveBack(key: string, weight: number): Promise<void>;
  /** Ends the key's window: what it held counts nothing any more. */
  clear(key: string): Promise<void>;
}

/** What the Sign-in counts count: a Sign-in code sent, or a request a sign-in limit refused. */
export type SignInEvent =
  { readonly kind: 'code-sent' } | { readonly kind: 'refused'; readonly limit: CountedLimit };

/** The count of one Sign-in event on one Kyiv day `YYYY-MM-DD`. */
export interface SignInDayCount {
  readonly date: string;
  readonly event: SignInEvent;
  readonly count: number;
}

/**
 * The Sign-in codes sent and the refusals of the sign-in limits, totals per
 * Kyiv day (Postgres in the backend): no email, address, key or Account is
 * kept. Counting is a side matter of a request, so `add` never throws: a
 * count that fails to be written is lost, never the request.
 */
export interface SignInCounts {
  /** Adds one to the event on the Kyiv day `YYYY-MM-DD`. */
  add(event: SignInEvent, day: string): Promise<void>;
  /** Every count from the Kyiv day `from` `YYYY-MM-DD` on, in no order. */
  since(from: string): Promise<readonly SignInDayCount[]>;
}

/**
 * The remote Feature Switch Rules and force-update minimums the owner sets,
 * per Edition (Postgres in the backend; ADR 0089). It keeps a feature by its
 * name and never reads it: the server Core checks the names.
 */
export interface SwitchRuleStore {
  /** The Rules of the Edition, by feature name and then order. */
  rules(editionId: string): Promise<readonly Rule[]>;
  /** Replaces the Rules of one feature of the Edition with these and appends the Action log row: both, or neither. */
  setRules(
    editionId: string,
    feature: string,
    rules: readonly Rule[],
    logged: LoggedAction,
  ): Promise<void>;
  /** The force-update minimums of the Edition, by platform. */
  minimums(editionId: string): Promise<ForceUpdateMinimums>;
  /** Sets the force-update minimums of one platform of the Edition and appends the Action log row: both, or neither. */
  setMinimum(
    editionId: string,
    platform: Platform,
    minimum: ForceUpdateMinimum,
    logged: LoggedAction,
  ): Promise<void>;
}

/**
 * A Mistake Report as the backend keeps it: the report, its time of arrival
 * and the Account of a signed-in reader, none for an anonymous one.
 */
export type KeptReport = MistakeReport & {
  readonly receivedAt: Date;
  readonly accountId: string | null;
};

/**
 * The Mistake Reports still to check, per Edition (Postgres in the backend).
 * It keeps no IP address and no device id; a deleted Account
 * leaves its reports anonymous.
 */
export interface MistakeReportStore {
  keep(report: KeptReport): Promise<void>;
}

/**
 * A Feedback as the backend keeps it (ADR 0245): what the reader sent, with
 * none for no reply email, its time of arrival and the Account of a
 * signed-in reader, none for an anonymous one.
 */
export type ReceivedFeedback = Omit<Feedback, 'replyEmail'> & {
  readonly replyEmail: string | null;
  readonly receivedAt: Date;
  readonly accountId: string | null;
};

/**
 * The Feedbacks for «Побажання» (Postgres in the backend). It keeps no IP
 * address, no device id and no Install id; a deleted Account deletes its
 * Feedbacks, which may carry its email.
 */
export interface FeedbackStore {
  keep(feedback: ReceivedFeedback): Promise<void>;
}

/**
 * A Collection Link as the backend keeps it: the Collection as it was shared
 * and the time it was made, nothing else.
 */
export interface KeptCollectionLink extends CollectionLink {
  readonly createdAt: Date;
}

/** A Collection Link as the admin lists it: no id of the link, an Entry or a reader. */
export interface CollectionLinkRow {
  readonly name: string;
  readonly entries: number;
  readonly createdAt: Date;
}

/**
 * The Collection Links of every Edition (Postgres in the backend), each under
 * its id. A link is never changed; it keeps no IP address, no device id and
 * no Account.
 */
export interface CollectionLinkStore {
  /** Keeps the link under the id, unless the id is taken: then it keeps nothing and answers false. */
  keep(id: string, link: KeptCollectionLink): Promise<boolean>;
  /** The link kept under the id, if any. */
  find(id: string): Promise<KeptCollectionLink | undefined>;
  /**
   * The Editions' links, newest first: `limit` of them after the first
   * `offset`, each by its name, its number of Entries and when it was kept,
   * with how many there are in all.
   */
  page(
    editionIds: readonly string[],
    offset: number,
    limit: number,
  ): Promise<{ readonly links: readonly CollectionLinkRow[]; readonly total: number }>;
}

/** A JSON value, as a record of the user state holds it. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** One change of a record of an Account's user state in an Edition, as Sync keeps it. */
export interface RecordChange {
  /** The record's key in the user state; the backend never reads it. */
  readonly key: string;
  /** The record's value, which the backend never reads; null for a tombstone. */
  readonly value: Json;
  /** When the device wrote the change. */
  readonly changedAt: Date;
}

/** The limits a push is merged under (Sync's `SYNC_LIMITS`). */
export interface SyncLimits {
  /** The most records an Account keeps in an Edition, a tombstone not one. */
  readonly recordsPerEdition: number;
  /** The most bytes of values an Account keeps in every Edition together. */
  readonly bytesPerAccount: number;
  /** The most bytes of keys an Account keeps in every Edition together, those of tombstones too. */
  readonly keyBytesPerAccount: number;
  /** The most tombstones an Account keeps in an Edition: the latest. */
  readonly tombstonesPerEdition: number;
}

/** What a push that would take the Account's records in the Edition over their limit gets. */
export interface TooManyRecords {
  readonly ok: false;
  readonly reason: 'too-many-records';
}

/**
 * What a push that would take the bytes of the Account's values or keys over
 * their limit gets. A push that takes none more is kept even over it, so a device
 * can always shrink or delete what it keeps.
 */
export interface TooManyBytes {
  readonly ok: false;
  readonly reason: 'too-many-bytes';
}

/** A record as Sync keeps it: its last change and the sequence number it took. */
export interface KeptRecord extends RecordChange {
  readonly sequence: number;
}

/**
 * The records of every Account's user state, per Edition (Postgres in the
 * backend). It keeps them without reading their keys or values (ADR 0041).
 */
export interface UserRecords {
  /**
   * Keeps each change whose change time is later than the one of the record
   * kept under its key, or that has no record yet, all in one transaction.
   * A kept change takes the next value of one sequence, so it comes after
   * every record already kept, and a pull that read up to a sequence number
   * never misses a record kept below it. Each key comes once. An Account
   * deleted meanwhile keeps nothing.
   *
   * The rule is Sync's merge (`mergePush`), given the records kept under
   * the pushed keys, the changes with the bytes of their values as Postgres
   * writes their JSON in UTF-8, the Account's records in the Edition, a
   * tombstone not one, and the bytes of its values and keys in every Edition. It
   * keeps nothing and answers the merge's refusal when it names one, and
   * otherwise writes the winners it answers and keeps the latest tombstones
   * by sequence it names, deleting the rest for good (ADR 0205). The counts
   * and the changes kept come in the same transaction, and no other push of
   * the Account comes between them.
   */
  push(
    accountId: string,
    editionId: string,
    changes: readonly RecordChange[],
    limits: SyncLimits,
  ): Promise<TooManyRecords | TooManyBytes | undefined>;
  /** At most `limit` records of the Account in the Edition kept after the sequence number, in sequence order. */
  after(
    accountId: string,
    editionId: string,
    sequence: number,
    limit: number,
  ): Promise<readonly KeptRecord[]>;
  /**
   * The records of the Account in every Edition, in sequence order, tombstones
   * left out: the first of them whose JSON holds at most `maxNodes` together,
   * a record and each `[`, `{` and `,` of its value counted one.
   */
  ofAccount(
    accountId: string,
    maxNodes: number,
  ): Promise<readonly (KeptRecord & { readonly editionId: string })[]>;
  /** How many Accounts keep a record other than a tombstone in any of the Editions. */
  accountsWithRecords(editionIds: readonly string[]): Promise<number>;
}

/**
 * The Community Counters of every Edition and Entry (Postgres in the
 * backend): known, unknown and saved, totals only, each never below zero, and
 * the Favorites adds of each ISO week. It keeps no per-reader rows, so nothing
 * links two changes to one reader.
 */
export interface CounterStore {
  /**
   * Adds the events' deltas to their Entries' counts, and the saved +1 of
   * each Entry `weekAdds` names to the Entry's adds of the week, all of them
   * or none. The week is its Monday (UTC) as `YYYY-MM-DD`. An event whose id is no live Entry of the Edition
   * (unknown, retired, or another Edition's) counts nothing. The deltas are
   * also added to the day's, `YYYY-MM-DD` in Kyiv: a day that fails to be
   * written is lost, and never fails the counts of all time.
   */
  add(
    editionId: string,
    events: readonly CounterEvent[],
    when: {
      readonly week: string;
      readonly day: string;
      /** The Entries whose saved +1 in this batch counts among the week's adds. */
      readonly weekAdds: readonly string[];
    },
  ): Promise<void>;
  /** The counts kept of those of the Entries ever counted, in any order. */
  read(editionId: string, entryIds: readonly string[]): Promise<readonly EntryCounts[]>;
  /**
   * The Entry with the most Favorites adds in the Edition's ISO week, by its
   * Monday as `YYYY-MM-DD`, the lower Entry id by code points winning a tie,
   * among the Entries live now; none when nobody added one that week.
   */
  mostAdded(editionId: string, week: string): Promise<CommunityWord | undefined>;
  /**
   * Adds one to the count of the answer to the Edition's counted question
   * (ADR 0068), and to its count of the day, `YYYY-MM-DD` in Kyiv: a day that
   * fails to be written is lost, and never fails the count of all time.
   */
  addAnswer(
    editionId: string,
    question: CountedQuestion,
    answer: string,
    day: string,
  ): Promise<void>;
  /** Adds one to the Edition's switch-offs of anonymous statistics on the day, `YYYY-MM-DD` in Kyiv (ADR 0163). */
  addStatisticsOff(editionId: string, day: string): Promise<void>;
  /** The Editions' switch-offs of anonymous statistics on the days of the period, summed (ADR 0163). */
  statisticsOffs(editionIds: readonly string[], period: AnalyticsPeriod): Promise<number>;
  /** Adds one to the Edition's count of the word Search found nothing for on the day, `YYYY-MM-DD` in Kyiv. */
  addSearchNotFound(editionId: string, word: string, day: string): Promise<void>;
  /**
   * The words Search found nothing for in the Editions on the Kyiv days of
   * the period, each with its count summed, the most first and the lower word
   * winning a tie, at most `limit`.
   */
  searchNotFound(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
    limit: number,
  ): Promise<WordNotFound[]>;
  /**
   * The sums of the deltas of the Editions' Entries on the Kyiv days of the
   * period, each Entry's never below zero.
   */
  totals(editionIds: readonly string[], period: AnalyticsPeriod): Promise<CounterTotals>;
  /** The count of each questionnaire answer of the Editions on the days of the period, summed over them, in any order. */
  answers(editionIds: readonly string[], period: AnalyticsPeriod): Promise<AnswerCount[]>;
  /**
   * The first Kyiv day the Editions' Community Counters deltas, or their
   * questionnaire answers, were counted by day; none before the first.
   */
  countedFrom(
    editionIds: readonly string[],
    counted: 'counters' | 'answers',
  ): Promise<string | undefined>;
  /**
   * The Editions' Words with the highest count of each mark, the most first,
   * at most `limit` of each, of the deltas on the Kyiv days of the period; a
   * Word with no count above zero for a mark is not among them.
   */
  topWords(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
    limit: number,
  ): Promise<TopWords>;
  /**
   * The Editions' Entries of any kind with the highest count of each use,
   * the most first, at most `limit` of each, of the Kyiv days of the period,
   * summed over the Editions; an Entry with no count of a use is not among
   * them.
   */
  topEntries(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
    limit: number,
  ): Promise<TopEntries>;
  /**
   * The Editions' Words with at least `minAnswers` Game answers on the Kyiv
   * days of the period, the lowest share right first, at most `limit`.
   */
  gameAnswers(
    editionIds: readonly string[],
    period: AnalyticsPeriod,
    minAnswers: number,
    limit: number,
  ): Promise<GameAnswers[]>;
  /**
   * The Editions' Words most added to Favorites in each ISO week whose
   * Monday `YYYY-MM-DD` is from `fromWeek` to `toWeek`, summed over the
   * Editions: the newest week first, at most `perWeek` Words of each, the most
   * added first; a week nobody added a Word in is not among them.
   */
  weeklyAdds(
    editionIds: readonly string[],
    fromWeek: string,
    toWeek: string,
    perWeek: number,
  ): Promise<WeekAdds[]>;
}

/** A Word among the most added to Favorites in a week. */
export interface AddedWord {
  readonly entryId: string;
  readonly lemma: string;
  readonly adds: number;
}

/** The Words most added to Favorites in an ISO week, by its Monday `YYYY-MM-DD`. */
export interface WeekAdds {
  readonly week: string;
  readonly words: AddedWord[];
}

/** A Word among the most counted of a mark. */
export interface TopWord {
  readonly entryId: string;
  readonly lemma: string;
  readonly count: number;
}

/** The Words most marked Known, Unknown and kept in Favorites. */
/** A word Search found nothing for, with how many times it was searched. */
export interface WordNotFound {
  readonly word: string;
  readonly count: number;
}

export interface TopWords {
  readonly known: TopWord[];
  readonly unknown: TopWord[];
  readonly saved: TopWord[];
}

/** An Entry of any kind among the most used one way, named by its text as the content database keeps it. */
export interface TopEntry {
  readonly entryId: string;
  readonly label: string;
  readonly count: number;
}

/** The Entries most seen, listened to and shared. */
export interface TopEntries {
  readonly seen: TopEntry[];
  readonly listened: TopEntry[];
  readonly shared: TopEntry[];
}

/** A Word's right and wrong Game answers. */
export interface GameAnswers {
  readonly entryId: string;
  readonly lemma: string;
  readonly right: number;
  readonly wrong: number;
}

/** The sums of the Community Counters of some Editions. */
export interface CounterTotals {
  readonly known: number;
  readonly unknown: number;
  readonly saved: number;
}

/** How many readers chose an answer of a counted question. */
export interface AnswerCount {
  readonly question: string;
  readonly answer: string;
  readonly count: number;
}

/** The Community Word of a week: the Entry most added to Favorites, with its adds. */
export interface CommunityWord {
  readonly entryId: string;
  readonly adds: number;
}

/** An Entry's Community Counters: the readers who know it, don't and saved it. */
export interface EntryCounts {
  readonly entryId: string;
  readonly known: number;
  readonly unknown: number;
  readonly saved: number;
}

/**
 * What a read of an outside service answers: its value, or that the service is
 * unavailable. An adapter never throws: a refusal, a timeout or an answer of
 * the wrong shape is `unavailable`.
 */
export type SourceRead<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly reason: 'unavailable' };

/** The repository on GitHub, read with a read-only token (Розробка). */
export interface GitHubSource {
  /** The open pull requests, newest change first. */
  pullRequests(): Promise<SourceRead<PullRequest[]>>;
  /** The recent CI runs on `main`, at most `limit`, newest first. */
  recentCi(limit: number): Promise<SourceRead<RecentCiRun[]>>;
  /** Every milestone, open and closed. */
  milestones(): Promise<SourceRead<Milestone[]>>;
  /** The published releases, newest first. */
  releases(): Promise<SourceRead<Release[]>>;
}

/** The app's builds on EAS, read with a read token (Розробка). */
export interface EasSource {
  /** The newest builds, at most `limit`, newest first. */
  latestBuilds(limit: number): Promise<SourceRead<EasBuild[]>>;
}

/** What Якість reads of Sentry (ADR 0048). */
export type SentryRead =
  'crashFree' | 'crashFreeUsers' | 'crashes' | 'errors' | 'newIssues' | 'backendP95' | 'appStart';

/** The window a Sentry read covers: one Edition's, or every Edition's when none is named. */
export interface SentryWindow {
  readonly editionId?: string | undefined;
  readonly from: Date;
  readonly to: Date;
}

/**
 * Sentry's answer to one read: the number, or `null` while Sentry keeps no
 * data for it; a count that stopped at the most pages the backend reads, so
 * Sentry has at least that many; or why there is none: Sentry is unreachable
 * or not set up, or it limits the reads until `retryAt`.
 */
export type SentryAnswer =
  | { readonly ok: true; readonly value: number | null }
  | { readonly ok: true; readonly atLeast: number }
  | { readonly ok: false; readonly reason: 'unavailable' }
  | { readonly ok: false; readonly reason: 'rate-limited'; readonly retryAt: Date };

/**
 * What the alert checks read of Sentry besides Якість's reads: the most
 * events of an issue first seen in the window, and the backend's share of
 * 5xx answers in percent.
 */
export type SentryAlertRead = 'newIssueEvents' | 'backendErrorRate';

/** Reads Sentry's numbers for Якість and the alert checks. */
export interface SentryReader {
  read(read: SentryRead | SentryAlertRead, window: SentryWindow): Promise<SentryAnswer>;
}

/** The coverage of one package in one CI run, in percent. */
export interface PackageCoverage {
  readonly package: string;
  readonly lines: number;
  readonly branches: number;
}

/** One job of a CI run. */
export interface CiJob {
  readonly name: string;
  readonly seconds: number;
  /** ISO times the job started and finished; the jobs run side by side. */
  readonly span?: { readonly startedAt: string; readonly completedAt: string } | undefined;
}

/** One CI run on `main`, as CI pushes it after the run. */
export interface CiRun {
  /** GitHub's id of the workflow run: a run is kept once. */
  readonly runId: number;
  readonly at: Date;
  readonly sha: string;
  /** How many tests ran. */
  readonly tests: number;
  /** The names of the tests that failed. */
  readonly failedTests: readonly string[];
  readonly coverage: readonly PackageCoverage[];
  /** How long each job took, in seconds, and when it ran (missing on the runs kept before 2026-11-13). */
  readonly jobs: readonly CiJob[];
}

/** The CI runs on `main`, kept by the backend. */
export interface CiRunStore {
  /** Keeps the run; a run already kept stays as it is. */
  add(run: CiRun): Promise<void>;
  /**
   * Drops the runs before `from`; one that still holds the newest coverage of
   * a package stays until it is before `coverageFrom`.
   */
  dropBefore(from: Date, coverageFrom: Date): Promise<void>;
  /** The runs from `from` up to `to`, oldest first; the newest that fit when they are too much to read. */
  between(from: Date, to: Date): Promise<readonly CiRun[]>;
  /**
   * Each package's coverage from the newest run that measured it, with that
   * run's time, by package name: CI measures only the packages a change touches.
   */
  latestCoverage(): Promise<readonly MeasuredCoverage[]>;
}

/** A package's coverage and when the run that measured it ran. */
export interface MeasuredCoverage extends PackageCoverage {
  readonly at: Date;
}

/** Who made a change the Action log records. */
export type Actor =
  | { readonly kind: 'admin-user'; readonly email: string }
  | { readonly kind: 'agent'; readonly name: string }
  | { readonly kind: 'command'; readonly command: string };

/** What a change brings to the Action log; the log adds when. */
export interface ActionEntry {
  readonly who: Actor;
  /** What changed, a key of the Action log catalogue such as `admin.owner.add` or `content.word.edit`. */
  readonly what: ActionKey;
  readonly before: Json;
  readonly after: Json;
  readonly reason: string | null;
  readonly editionId: string | null;
  /** The batch the change belongs to: one CLI run of an Агент is one batch. */
  readonly batchId: string | null;
}

/** A row a change appends to the Action log, kept forever and never edited. */
export interface LoggedAction extends ActionEntry {
  readonly at: Date;
}

/**
 * One row of the Action log as read. Its `what` is a text: a row kept from
 * before may hold a key the catalogue no longer has.
 */
export interface Action extends Omit<LoggedAction, 'what'> {
  readonly what: string;
}
