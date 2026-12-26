import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import {
  AccountEmailSchema,
  fitsSyncRecord,
  SYNC_BATCH_SIZE,
  type CollectionLink,
  type ForceUpdateMinimums,
  type Feedback,
  type MistakeReport,
  type Rule,
} from '@slovo/contracts';
import { createApiClient, NoAnswerError, type ApiFetch, type Patch } from '@slovo/contracts/api';
import { refusal, serveApi, type ApiProcedures } from '@slovo/contracts/api/test-support';

import type {
  Backend,
  Clock,
  CommunityWordAnswer,
  CounterEvent,
  EntryCounters,
  Json,
  RequestFailure,
} from '../ports';
import { systemClock } from '../ports';
import { fakeAppleIdentityOf, fakeNonceHashOf } from './fake-apple-sign-in-sheet';
import { fakeGoogleIdentityOf } from './fake-google-sign-in-sheet';

/** A procedure of the API contract by its name, `account.requestCode`. */
export type ProcedureName = {
  [
    Domain in keyof ApiProcedures
  ]-?: `${Domain}.${Extract<keyof NonNullable<ApiProcedures[Domain]>, string>}`;
}[keyof ApiProcedures];

/**
 * How a request to the fake backend fails: as any request may, or by an
 * error code of the contract: the Session has ended (`unauthorized`, 401),
 * the backend serves no such thing (`not-found`, 404), or a push would take
 * the Account's records over their limit (`too-many-records`, 409).
 */
export type FakeFailureReason =
  RequestFailure['reason'] | 'unauthorized' | 'not-found' | 'too-many-records';

/** A failure the fake backend answers next: to any request, or to the next request of `procedure`. */
export interface FakeFailure {
  readonly reason: FakeFailureReason;
  readonly procedure?: ProcedureName;
  /** With `too-many-requests`, the seconds of the answer's `Retry-After`; none without. */
  readonly retryAfter?: number;
}

/** How many tries a Sign-in code of the fake allows, as the backend's do. */
const CODE_TRIES = 5;

/** A Sign-in code the fake sent, as a test reads it from the mailbox. */
export interface SentCode {
  readonly email: string;
  readonly code: string;
}

/** A record as the fake backend keeps it: the change that won, and its sequence number. */
export interface KeptRecord {
  readonly value: Json;
  readonly changedAt: number;
  readonly sequence: number;
}

/** A `content.patch` request as the fake backend received it. */
export interface FakePatchAsk {
  readonly since: number;
  readonly patchFormat: number;
  readonly ifNoneMatch?: string;
}

/**
 * A backend for tests: the API contract served in process (ADR 0064), its
 * procedures answering like the backend's over state held in memory, and
 * `backend`, the Core's Backend port over it (ADR 0064). The test reads and
 * sets the state by domain, and makes requests fail.
 */
export interface FakeBackend {
  /** The Backend port over this backend: the contract's client, its requests served in process. */
  readonly backend: Backend;
  /** The procedures called, by name, in order, the failed ones included. */
  readonly calls: readonly ProcedureName[];
  /** Whether the backend can be reached; while it can't, every request gets no answer (`offline`). */
  online: boolean;
  /**
   * Makes the next requests fail, one each, in the order given, before they
   * reach the state: a reason fails the next request whatever its procedure;
   * a failure naming a procedure waits for the next request of that one.
   */
  failNext(...failures: readonly (FakeFailureReason | FakeFailure)[]): void;
  /** Holds the next request until the call it returns lets it go on. */
  hold(): () => void;
  /**
   * The Account procedures: they send Sign-in codes `100001`, `100002` and so
   * on to a mailbox the test reads, each valid for 5 tries, a new code for an
   * email replacing the one before; take the identity tokens of the fake
   * Google and Apple sign-in sheets; create an Account on the first sign-in
   * of its email; and keep Sessions by token.
   */
  readonly account: {
    /** The Sign-in codes sent, oldest first. */
    readonly sentCodes: readonly SentCode[];
    /** The emails of the Accounts there are. */
    readonly accounts: readonly string[];
    /** The tokens of the Sessions there are. */
    readonly sessionTokens: readonly string[];
    /** The Accounts deleted, in order, with the Apple authorization code each deletion sent, if any. */
    readonly deletions: readonly {
      readonly email: string;
      readonly appleAuthorizationCode: string | undefined;
    }[];
    /** The nonces the Apple sign-ins sent, oldest first. */
    readonly appleNonces: readonly (string | undefined)[];
    /** Lets every Sign-in code sent so far expire. */
    expireCodes(): void;
    /** Ends every Session there is, as signing out everywhere on another device does. */
    endSessions(): void;
  };
  /**
   * The Sync procedures: each Account's records in one Edition, by the
   * backend's rules (ADR 0041): a change replaces the record kept under its
   * key only when it is later, a change time later than the clock's counts
   * as the clock's, a push with a change over `SYNC_RECORD_LIMITS` is refused
   * whole with the contract's 400, and every kept change takes the next sequence number,
   * one sequence for every Account, which a pull pages by. A push or pull
   * acts on the Account of its Session, without one it gets the contract's
   * 401, and deleting the Account drops its records.
   */
  readonly sync: {
    /** The records kept of the Account of the email, by key; none for an email with none. */
    recordsOf(email: string): ReadonlyMap<string, KeptRecord>;
  };
  /** The Mistake Report procedure: it keeps the reports it takes. */
  readonly reports: {
    /** The reports the backend took, in order. */
    readonly received: readonly MistakeReport[];
    /** The Session token each report taken came with, in the same order; none for an anonymous one. */
    readonly sessions: readonly (string | undefined)[];
  };
  /** The Feedback procedure: it keeps the Feedbacks it takes. */
  readonly feedback: {
    /** The Feedbacks the backend took, in order. */
    readonly received: readonly Feedback[];
    /** The Session token each came with, in the same order; none for an anonymous one. */
    readonly sessions: readonly (string | undefined)[];
  };
  /**
   * The Collection Link procedures: a link gets the next id,
   * `link000001` on, and its URL on the link domain; it reads back as it was
   * stored, and an unknown id is not found.
   */
  readonly collectionLinks: {
    /** The links the backend made, in order. */
    readonly made: readonly CollectionLink[];
  };
  /** The content procedures: the test publishes Patches; no whole pack is published (ADR 0090). */
  readonly content: {
    /** The query and `if-none-match` of each `content.patch` request, in order, failed ones included. */
    readonly patchesAsked: readonly FakePatchAsk[];
    /**
     * Publishes a Patch, which `content.patch` answers to a device of its
     * Edition at its `since`, with the ETag `"<contentVersion>"`, or as an unsupported format
     * when the device asks for a lower one than its `patchFormat`. A device
     * with no Patch at its content version, or naming its ETag, gets 304.
     */
    publishPatch(patch: Patch): void;
  };
  /** The Community Counters procedures: the counts the backend keeps, and what it counted. */
  readonly counters: {
    /** The events of each `counters.send` request the backend counted, in order. */
    readonly sent: readonly (readonly CounterEvent[])[];
    /** The input of each `counters.questionnaire` request the backend counted, in order. */
    readonly answers: readonly {
      readonly editionId: string;
      readonly question: string;
      readonly answer: string;
    }[];
    /**
     * Each `counters.statisticsOff` request the backend counted, in order: its
     * body and the Session it carried, none when it carried none (ADR 0163).
     */
    readonly statisticsOff: readonly {
      readonly body: { readonly editionId: string };
      readonly session: string | undefined;
    }[];
    /**
     * Each `counters.searchNotFound` request the backend counted, in order:
     * its body and the Session it carried, none when it carried none.
     */
    readonly searchNotFound: readonly {
      readonly body: { readonly editionId: string; readonly query: string };
      readonly session: string | undefined;
    }[];
    /** Sets the counts the backend keeps for an Entry; an Entry nobody counted answers zeros. */
    count(entryId: string, counts: Omit<EntryCounters, 'entryId'>): void;
    /** Answers this Community Word from now on; `undefined`, none, as when nobody added anything. */
    answerCommunityWord(communityWord: CommunityWordAnswer | undefined): void;
  };
  /**
   * The `edition.switches` procedure (ADR 0089): the Rules and
   * force-update minimums the owner set, with an ETag that names them and the
   * backend's clock as the date, and 304 when the app names that ETag.
   */
  readonly switches: {
    /** The ETag each `edition.switches` request named, in order, the failed ones included. */
    readonly asked: readonly (string | undefined)[];
    /** Sets the Rules to one Kill switch per feature named, as `pnpm switches off` does; none clears them. */
    turnOff(...features: readonly string[]): void;
    /** Sets the Rules the backend answers, as the HTML admin does. */
    setRules(rules: readonly RemoteRule[]): void;
    /** Sets the force-update minimums the backend answers. */
    setMinimums(minimums: ForceUpdateMinimums): void;
  };
}

/** A Rule as the backend answers it to the app, in its order. */
type RemoteRule = Pick<Rule, 'id' | 'feature' | 'verdict' | 'targets'>;

/** What a request brings to a procedure served in process: its headers, where a Session travels, and the answer's. */
type ServedContext = Parameters<
  NonNullable<NonNullable<ApiProcedures['account']>['me']>
>[0]['context'];

/**
 * What the fake knows of a request while it serves it: whether its answer is
 * to be lost, as never reaching the backend (`offline`) or as coming too late
 * (`no-answer`), after the procedure did its work.
 */
interface ServedRequest {
  lost: 'offline' | 'no-answer' | undefined;
}

/** Signs the email in on the fake by a Sign-in code, as the app does: the Session it issued. */
export async function signInByCode(
  fake: FakeBackend,
  email = 'anna@mail.com',
): Promise<{ token: string; email: string }> {
  await fake.backend.account.requestCode({ email, editionId: 'uk' });
  const code = fake.account.sentCodes.at(-1)?.code ?? '';
  return fake.backend.account.verifyCode({ email, code });
}

/** The fake backend's time is the clock's; its links are under each Edition's path on the domain. */
export function createFakeBackend({
  clock = systemClock,
  domain = 'links.example',
}: { clock?: Clock; domain?: string } = {}): FakeBackend {
  const calls: ProcedureName[] = [];
  const appleNonces: (string | undefined)[] = [];
  const failures: FakeFailure[] = [];
  let held: Promise<void> | undefined;
  /** Each request under way, by the headers it came with, which its procedure sees as `context.headers`. */
  const served = new WeakMap<ServedContext['headers'], ServedRequest>();

  // The Account.
  const sentCodes: SentCode[] = [];
  /** Each Account by email: when it was created and the Google and Apple sign-in methods recorded for it. */
  const accounts = new Map<
    string,
    { readonly createdAt: string; readonly signInMethods: Set<'google' | 'apple'> }
  >();
  const deletions: { email: string; appleAuthorizationCode: string | undefined }[] = [];
  /** The email of each Session, by token. */
  const sessions = new Map<string, string>();
  /** The live code of each email, with its tries left. */
  const codes = new Map<string, { code: string; triesLeft: number }>();
  let sessionCount = 0;
  // Sync.
  /** The records of each Account, by its email, then by key. */
  const records = new Map<string, Map<string, KeptRecord>>();
  let sequence = 0;
  // Mistake Reports, Collection Links, content, counters, switches.
  const received: MistakeReport[] = [];
  const reportSessions: (string | undefined)[] = [];
  const feedbackReceived: Feedback[] = [];
  const feedbackSessions: (string | undefined)[] = [];
  const made: CollectionLink[] = [];
  const linksById = new Map<string, CollectionLink>();
  const patchesAsked: FakePatchAsk[] = [];
  const patches: Patch[] = [];
  const counts = new Map<string, Omit<EntryCounters, 'entryId'>>();
  const answers: {
    readonly editionId: string;
    readonly question: string;
    readonly answer: string;
  }[] = [];
  const sent: (readonly CounterEvent[])[] = [];
  const statisticsOff: {
    readonly body: { readonly editionId: string };
    readonly session: string | undefined;
  }[] = [];
  const searchNotFound: {
    readonly body: { readonly editionId: string; readonly query: string };
    readonly session: string | undefined;
  }[] = [];
  let communityWord: CommunityWordAnswer | undefined;
  let rules: readonly RemoteRule[] = [];
  let minimums: ForceUpdateMinimums = {};
  const etagsAsked: (string | undefined)[] = [];

  const fake = {
    online: true,
  };

  /**
   * Logs the request, waits while it is held, and fails it when a failure is
   * due: offline drops the answer on its way back, no answer lets the
   * procedure do its work and then drops its answer, a server error is any
   * error the procedure throws, and the rest are errors of the contract.
   */
  async function arrive(name: ProcedureName, context: ServedContext): Promise<void> {
    calls.push(name);
    const holding = held;
    held = undefined;
    await holding;
    const at = failures.findIndex(({ procedure }) => procedure === undefined || procedure === name);
    const failure = at === -1 ? undefined : failures.splice(at, 1)[0];
    const reason = fake.online ? failure?.reason : 'offline';
    switch (reason) {
      case undefined:
        return;
      case 'offline': {
        const request = served.get(context.headers);
        if (request !== undefined) request.lost = 'offline';
        throw new Error('The fake backend is out of reach');
      }
      case 'no-answer': {
        const request = served.get(context.headers);
        if (request !== undefined) request.lost = 'no-answer';
        return;
      }
      case 'server-error':
        throw new Error('The fake backend failed');
      case 'too-many-requests':
        throw refusal(
          'TOO_MANY_REQUESTS',
          context,
          failure?.retryAfter === undefined ? {} : { retryAfter: failure.retryAfter },
        );
      case 'unexpected':
        throw refusal('BAD_REQUEST', context);
      case 'unauthorized':
        throw refusal('UNAUTHORIZED', context);
      case 'not-found':
        throw refusal('NOT_FOUND', context);
      case 'too-many-records':
        throw refusal('TOO_MANY_RECORDS', context);
    }
  }

  /** The email of the Session the request carries, or the contract's 401. */
  function sessionOf(context: ServedContext): string {
    const token = context.headers.get('authorization')?.replace(/^Bearer /, '');
    const email = token === undefined ? undefined : sessions.get(token);
    if (email === undefined) throw refusal('UNAUTHORIZED', context);
    return email;
  }

  /**
   * Arrives as `arrive` does, with the email of the Session the request
   * carries as it reaches the backend, or the contract's 401: a Session that
   * ends while the request is held no longer stops it.
   */
  async function arriveSignedIn(name: ProcedureName, context: ServedContext): Promise<string> {
    const token = context.headers.get('authorization')?.replace(/^Bearer /, '');
    const email = token === undefined ? undefined : sessions.get(token);
    await arrive(name, context);
    if (email === undefined) throw refusal('UNAUTHORIZED', context);
    return email;
  }

  /**
   * Signs the email in: its Account, created at its first sign-in, gets a new
   * Session, and records the Google or Apple method that signed it in.
   */
  function startSession(email: string, method?: 'google' | 'apple') {
    const kept = accounts.get(email) ?? {
      createdAt: clock.now().toISOString(),
      signInMethods: new Set<'google' | 'apple'>(),
    };
    if (method !== undefined) kept.signInMethods.add(method);
    accounts.set(email, kept);
    sessionCount += 1;
    const token = `session-${String(sessionCount)}`;
    sessions.set(token, email);
    return { token, email };
  }

  /** The email as the backend keeps it, trimmed and lower-cased, or the contract's 400. */
  function emailOf(email: string, context: ServedContext): string {
    const parsed = AccountEmailSchema.safeParse(email);
    if (!parsed.success) throw refusal('BAD_REQUEST', context);
    return parsed.data;
  }

  function endSessionsOf(email: string): void {
    for (const [token, owner] of sessions) if (owner === email) sessions.delete(token);
  }

  const procedures: ApiProcedures = {
    account: {
      async requestCode({ input, context }) {
        await arrive('account.requestCode', context);
        const email = emailOf(input.email, context);
        const code = String(100_001 + sentCodes.length);
        codes.set(email, { code, triesLeft: CODE_TRIES });
        sentCodes.push({ email, code });
        return {};
      },
      async verifyCode({ input, context, errors }) {
        await arrive('account.verifyCode', context);
        const email = emailOf(input.email, context);
        const live = codes.get(email);
        if (live === undefined) throw errors.CODE_EXPIRED();
        // A spent code stays spent, even for the right code, until a new one is sent;
        // it passes with no time, so the answer has no Retry-After.
        if (live.triesLeft === 0) throw errors.CODE_SPENT();
        if (live.code !== input.code) {
          live.triesLeft -= 1;
          if (live.triesLeft === 0) throw errors.CODE_SPENT();
          throw errors.WRONG_CODE({ data: { triesLeft: live.triesLeft } });
        }
        codes.delete(email);
        return startSession(email);
      },
      async signInWithGoogle({ input, context, errors }) {
        await arrive('account.signInWithGoogle', context);
        const identity = fakeGoogleIdentityOf(input.idToken);
        if (identity === undefined) throw errors.INVALID_TOKEN();
        if (!identity.verified) throw errors.EMAIL_NOT_VERIFIED();
        return startSession(identity.email.trim().toLowerCase(), 'google');
      },
      async signInWithApple({ input, context, errors }) {
        await arrive('account.signInWithApple', context);
        appleNonces.push(input.nonce);
        const identity = fakeAppleIdentityOf(input.idToken);
        if (
          identity === undefined ||
          identity.expired ||
          input.nonce === undefined ||
          fakeNonceHashOf(input.nonce) !== identity.nonceHash
        ) {
          throw errors.INVALID_TOKEN();
        }
        return startSession(identity.email.trim().toLowerCase(), 'apple');
      },
      async me({ context }) {
        await arrive('account.me', context);
        const email = sessionOf(context);
        const kept = accounts.get(email);
        return {
          email,
          createdAt: kept?.createdAt ?? clock.now().toISOString(),
          signInMethods: [...(kept?.signInMethods ?? [])],
        };
      },
      async signOut({ context }) {
        await arrive('account.signOut', context);
        sessionOf(context);
        sessions.delete(context.headers.get('authorization')?.replace(/^Bearer /, '') ?? '');
        return {};
      },
      async signOutEverywhere({ context }) {
        await arrive('account.signOutEverywhere', context);
        endSessionsOf(sessionOf(context));
        return {};
      },
      async delete({ input, context }) {
        await arrive('account.delete', context);
        const email = sessionOf(context);
        deletions.push({ email, appleAuthorizationCode: input?.appleAuthorizationCode });
        endSessionsOf(email);
        accounts.delete(email);
        // The Account's records go with it, as `user_records` cascades; the
        // sequence goes on, as the backend's one for every Account does.
        records.delete(email);
        return {};
      },
    },
    sync: {
      async push({ input, context }) {
        const email = await arriveSignedIn('sync.push', context);
        // A change over the limits of a record refuses the push whole, as the backend's 400.
        if (!input.changes.every(fitsSyncRecord)) throw refusal('BAD_REQUEST', context);
        const kept = records.get(email) ?? new Map<string, KeptRecord>();
        records.set(email, kept);
        // Of two changes of one key, the later is kept, the first on a tie, and only then cut.
        const latest = new Map<string, (typeof input.changes)[number]>();
        for (const change of input.changes) {
          const before = latest.get(change.key);
          if (before === undefined || change.changedAt > before.changedAt) {
            latest.set(change.key, change);
          }
        }
        const now = clock.now().getTime();
        for (const { key, value, changedAt } of latest.values()) {
          const before = kept.get(key);
          const cut = Math.min(changedAt, now);
          if (before === undefined || cut > before.changedAt) {
            sequence += 1;
            kept.set(key, { value, changedAt: cut, sequence });
          }
        }
        return {};
      },
      async pull({ input, context }) {
        const email = await arriveSignedIn('sync.pull', context);
        const after = input.after;
        const following = [...(records.get(email) ?? [])]
          .filter(([, record]) => record.sequence > (after ?? 0))
          .sort(([, first], [, second]) => first.sequence - second.sequence);
        const page = following.slice(0, SYNC_BATCH_SIZE);
        return {
          records: page.map(([key, { value, changedAt }]) => ({ key, value, changedAt })),
          cursor: page.at(-1)?.[1].sequence ?? after ?? 0,
          more: following.length > page.length,
        };
      },
    },
    reports: {
      async send({ input, context }) {
        await arrive('reports.send', context);
        received.push(input);
        reportSessions.push(context.headers.get('authorization')?.replace(/^Bearer /, ''));
      },
    },
    feedback: {
      async send({ input, context }) {
        await arrive('feedback.send', context);
        feedbackReceived.push(input);
        feedbackSessions.push(context.headers.get('authorization')?.replace(/^Bearer /, ''));
      },
    },
    collectionLinks: {
      async create({ input, context }) {
        await arrive('collectionLinks.create', context);
        made.push(input);
        const id = `link${String(made.length).padStart(6, '0')}`;
        linksById.set(id, input);
        return { id, url: `https://${domain}/${input.edition}/c/${id}` };
      },
      async read({ input, context, errors }) {
        await arrive('collectionLinks.read', context);
        const link = linksById.get(input.id);
        if (link === undefined) throw errors.NOT_FOUND();
        return link;
      },
    },
    content: {
      async latest({ context }) {
        await arrive('content.latest', context);
        return { pack: null };
      },
      async patch({ input, context }) {
        const { since, patchFormat } = input.query;
        const ifNoneMatch = input.headers?.['if-none-match'];
        patchesAsked.push({
          since,
          patchFormat,
          ...(ifNoneMatch === undefined ? {} : { ifNoneMatch }),
        });
        await arrive('content.patch', context);
        const patch = patches.findLast(
          (published) =>
            published.editionId === input.params.editionId && published.since === since,
        );
        const etag = `"${String(patch?.contentVersion ?? since)}"`;
        const headers = { etag, 'cache-control': 'no-cache' } as const;
        if (patch === undefined || ifNoneMatch === etag) return { status: 304, headers };
        if (patch.patchFormat > patchFormat) {
          return {
            status: 200,
            headers,
            body: { status: 'unsupported-format', patchFormat: patch.patchFormat },
          };
        }
        return { status: 200, headers, body: { status: 'patch', patch } };
      },
      async download({ context, errors }) {
        await arrive('content.download', context);
        throw errors.NOT_FOUND();
      },
    },
    counters: {
      async read({ input, context }) {
        await arrive('counters.read', context);
        return {
          counters: input.entries.map((entryId) => ({
            entryId,
            ...(counts.get(entryId) ?? { known: 0, unknown: 0, saved: 0 }),
          })),
        };
      },
      async send({ input, context }) {
        await arrive('counters.send', context);
        sent.push(input.events.map((event) => ({ ...event })));
      },
      async questionnaire({ input, context }) {
        await arrive('counters.questionnaire', context);
        answers.push({ ...input });
      },
      async statisticsOff({ input, context }) {
        await arrive('counters.statisticsOff', context);
        statisticsOff.push({
          body: { ...input },
          session: context.headers.get('authorization')?.replace(/^Bearer /, ''),
        });
      },
      async searchNotFound({ input, context }) {
        await arrive('counters.searchNotFound', context);
        searchNotFound.push({
          body: { ...input },
          session: context.headers.get('authorization')?.replace(/^Bearer /, ''),
        });
      },
      async communityWord({ context }) {
        await arrive('counters.communityWord', context);
        return { communityWord: communityWord ?? null };
      },
    },
    edition: {
      async switches({ input, context }) {
        const named = input.headers?.['if-none-match'];
        etagsAsked.push(named);
        await arrive('edition.switches', context);
        // The app reads the Rules; `off` is for the apps that read no Rule.
        const body = { rules: [...rules], off: [], minimums };
        const etag = `"${bytesToHex(sha256(utf8ToBytes(JSON.stringify(body))))}"`;
        const headers = { etag, date: clock.now().toUTCString() };
        return named === etag ? { status: 304, headers } : { status: 200, headers, body };
      },
    },
  };

  const serve = serveApi(procedures);
  /** Serves the request in process, and loses the answer of one the fake fails as unanswered. */
  const fetch: ApiFetch = async (request) => {
    const underWay: ServedRequest = { lost: undefined };
    served.set(request.headers, underWay);
    const response = await serve(request);
    if (underWay.lost === 'offline') throw new TypeError('Network request failed');
    if (underWay.lost === 'no-answer') throw new NoAnswerError(8_000);
    return response;
  };

  return {
    backend: createApiClient({ url: 'http://backend.test', fetch }),
    get calls() {
      return [...calls];
    },
    get online() {
      return fake.online;
    },
    set online(up: boolean) {
      fake.online = up;
    },
    failNext(...next) {
      failures.push(
        ...next.map((failure) => (typeof failure === 'string' ? { reason: failure } : failure)),
      );
    },
    hold() {
      let release: () => void = () => undefined;
      held = new Promise((resolve) => {
        release = resolve;
      });
      return release;
    },
    account: {
      get sentCodes() {
        return [...sentCodes];
      },
      get appleNonces() {
        return [...appleNonces];
      },
      get accounts() {
        return [...accounts.keys()];
      },
      get sessionTokens() {
        return [...sessions.keys()];
      },
      get deletions() {
        return [...deletions];
      },
      expireCodes() {
        codes.clear();
      },
      endSessions() {
        sessions.clear();
      },
    },
    sync: {
      recordsOf: (email) => records.get(email) ?? new Map(),
    },
    reports: { received, sessions: reportSessions },
    feedback: { received: feedbackReceived, sessions: feedbackSessions },
    collectionLinks: { made },
    content: {
      patchesAsked,
      publishPatch(patch) {
        patches.push(patch);
      },
    },
    counters: {
      sent,
      answers,
      statisticsOff,
      searchNotFound,
      count(entryId, entryCounts) {
        counts.set(entryId, entryCounts);
      },
      answerCommunityWord(next) {
        communityWord = next;
      },
    },
    switches: {
      asked: etagsAsked,
      turnOff(...features) {
        rules = features.map((feature) => ({
          id: `kill-${feature}`,
          feature,
          verdict: 'off',
          targets: {},
        }));
      },
      setRules(next) {
        rules = next;
      },
      setMinimums(next) {
        minimums = next;
      },
    },
  };
}
