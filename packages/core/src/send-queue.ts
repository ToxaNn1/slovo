import type { ClientPromiseResult } from '@slovo/contracts/api';
import { z } from 'zod';

import type { Account } from './account/account';
import { answerOf } from './backend';
import { createInTurn } from './in-turn';
import type { Clock, Random, RequestFailure, Schedule } from './ports';
import { withRetries } from './retry';
import type { UserState } from './user-state/user-state';
import type { UserStateRecord } from './user-state/user-state-record';

/**
 * Something the queue sent that the backend didn't take, as any request may
 * fail, or because it serves none of it for the Edition (404).
 */
export type SendQueueFailure =
  | RequestFailure
  | { readonly ok: false; readonly reason: 'not-found' }
  | { readonly ok: false; readonly reason: 'session-ended' };

/**
 * An item in the queue and the Session the reader wrote it in: the tag of
 * that Session, or `null` when the reader was signed out. It goes out with
 * that Session alone: one written signed out goes out with none, even after a
 * sign-in, and one written signed in is dropped unsent once that Session is
 * no longer the device's, by a sign-out, the Account's deletion or another
 * sign-in. A tag, never the token, which the Keychain alone keeps.
 */
export interface Queued<Item> {
  readonly item: Item;
  readonly session: string | null;
}

/**
 * The schema of a queued item. An app before this one kept the item bare,
 * with no Session: it parses as written signed out.
 */
export function queuedSchemaOf<Item>(item: z.ZodType<Item>): z.ZodType<Queued<Item>> {
  return z.union([
    z.object({ item, session: z.string().nullable() }),
    item.transform((bare): Queued<Item> => ({ item: bare, session: null })),
  ]);
}

/**
 * The tag that names a Session in the queue: 53 bits of a hash of its token
 * (cyrb53), which tell two Sessions apart and give nothing of the token away.
 */
function sessionTagOf(token: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let at = 0; at < token.length; at++) {
    const code = token.charCodeAt(at);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** What adding to the queue comes to: sent or kept to send later, or over the daily limit. */
export type SendQueueAnswer = 'thanked' | 'too-many-requests';

/** The failures after which an item just added stays in the queue: they may pass by themselves. */
const newStaysFor: ReadonlySet<SendQueueFailure['reason']> = new Set([
  'offline',
  'no-answer',
  'server-error',
]);

/** The failures after which a queued item stays: those, and too many requests, until `Retry-After`. */
const queuedStaysFor: ReadonlySet<SendQueueFailure['reason']> = new Set([
  ...newStaysFor,
  'too-many-requests',
]);

/**
 * What a reader sends the owner through a `device-only` queue of at most
 * `size` unsent items, so an item written offline goes out later: Mistake
 * Reports and Feedback. The queue sends at launch, on each return to the
 * foreground and after an item the backend took, oldest first, each by the
 * one retry rule. An item leaves the queue when the backend takes it or
 * refuses it with a 4xx; a queued item that meets too many requests waits
 * for the answer's `Retry-After`, and a new item while it holds is answered
 * `too-many-requests` unsent. Nothing goes out while `available` says no,
 * read each time, and the queued items stay. Each item goes out with the
 * Session it was written in (`Queued`). Nothing it does rejects.
 */
export interface SendQueue<Item> {
  /**
   * Puts the item in the queue, one over `size` pushing out the oldest, and
   * sends it at once. It answers once the backend took it, refused it, or
   * every try failed; it leaves the queue unless every try failed in a way
   * that may pass, and over the daily limit too, since the reader is told to
   * try tomorrow. Its caller checks `available` and the item's shape first.
   */
  add(item: Item): Promise<SendQueueAnswer>;
  /** The app is in the foreground, at launch or on a return: sends the queue. */
  foreground(): void;
}

/** Sends one item; `context` carries the Session of a signed-in reader. */
export type SendCall<Item, E> = (
  item: Item,
  options: { readonly context?: { readonly token: string } },
) => ClientPromiseResult<unknown, E>;

export function openSendQueue<Item, E>({
  userState,
  record,
  size,
  call,
  available,
  clock,
  schedule,
  random,
  account,
}: {
  userState: Pick<UserState, 'read' | 'write'>;
  /** The `device-only` record that keeps the unsent items, oldest first. */
  record: UserStateRecord<readonly Queued<Item>[]>;
  /** How many unsent items the device keeps at most. */
  size: number;
  /** Sends one item; the backend answers 202 when it keeps it. */
  call: SendCall<Item, E>;
  /** Whether anything may go out: its Feature Switch is on in effect, read each time. */
  available: () => boolean;
  clock: Clock;
  /** What the waits between tries wait by. */
  schedule: Schedule;
  /** What the waits between tries are jittered by. */
  random: Random;
  /** The device's Account, whose Session an item written signed in goes out with. */
  account?: Pick<Account, 'withSession'> | undefined;
}): SendQueue<Item> {
  // One change of the queue at a time, a send included, so no item goes out twice.
  const inTurn = createInTurn();
  /** Until when, in milliseconds, no queued item goes out, by a 429's `Retry-After`. */
  let heldUntil: number | undefined;
  let draining = false;
  let again = false;

  const queue = async () => (await userState.read(record)) ?? [];

  /** The tag of the device's Session as it stands; `null` while signed out or with no Account. */
  async function sessionNow(): Promise<string | null> {
    const lent = await account
      ?.withSession((token) => Promise.resolve({ ok: true, tag: sessionTagOf(token) } as const))
      .catch(() => undefined);
    return lent?.tag ?? null;
  }

  /**
   * Sends the item with the Session it was written in, and with none when it
   * was written signed out. One whose Session is no longer the device's fails
   * as `session-ended`, unsent, and so leaves the queue.
   */
  async function sendOnce({
    item,
    session,
  }: Queued<Item>): Promise<{ readonly ok: true } | SendQueueFailure> {
    const send = (token?: string) =>
      answerOf(call(item, token === undefined ? {} : { context: { token } }), (error) =>
        error.code === 'NOT_FOUND' ? ({ ok: false, reason: 'not-found' } as const) : undefined,
      );
    const ended: SendQueueFailure = { ok: false, reason: 'session-ended' };
    const sent = async (token?: string): Promise<{ readonly ok: true } | SendQueueFailure> => {
      const answer = await send(token);
      return answer.ok ? { ok: true } : answer;
    };
    if (session === null) return sent();
    const answer = await account?.withSession((token) =>
      sessionTagOf(token) === session ? sent(token) : Promise.resolve(ended),
    );
    return answer ?? ended;
  }

  /** Takes the oldest item equal to `queued` off the queue, if it is still there. */
  async function remove(queued: Queued<Item>): Promise<void> {
    const items = await queue();
    const text = JSON.stringify(queued);
    const at = items.findIndex((other) => JSON.stringify(other) === text);
    if (at === -1) return;
    await userState.write(record.change(items.filter((_, index) => index !== at)));
  }

  /**
   * Sends the item by the one rule, and takes it off the queue unless it
   * failed for one of the reasons it `staysFor`. Answers what the backend answered.
   */
  async function send(
    item: Queued<Item>,
    staysFor: ReadonlySet<SendQueueFailure['reason']>,
  ): Promise<{ readonly ok: true } | SendQueueFailure> {
    const answer = await withRetries(() => sendOnce(item), { schedule, random });
    if (answer.ok) heldUntil = undefined;
    if (!answer.ok && answer.reason === 'too-many-requests' && answer.retryAfter !== undefined) {
      heldUntil = clock.now().getTime() + answer.retryAfter * 1000;
    }
    if (answer.ok || !staysFor.has(answer.reason)) await remove(item);
    return answer;
  }

  const held = () => heldUntil !== undefined && clock.now().getTime() < heldUntil;

  /** Sends the oldest queued item; answers whether it left the queue, so the next may follow. */
  function sendOldest(): Promise<boolean> {
    return inTurn(async () => {
      if (!available() || held()) return false;
      const [oldest] = await queue();
      if (oldest === undefined) return false;
      const answer = await send(oldest, queuedStaysFor);
      return answer.ok || !queuedStaysFor.has(answer.reason);
    });
  }

  /** Whether a call during the drain asked for one more. */
  const askedAgain = () => again;

  /** Sends the queue, one drain at a time; a call during one drains once more after it. */
  async function drain(): Promise<void> {
    if (draining) {
      again = true;
      return;
    }
    draining = true;
    try {
      do {
        again = false;
        while (await sendOldest());
      } while (askedAgain());
    } catch {
      // Silent: the user state failed to be read or written, and the next return tries again.
    } finally {
      draining = false;
    }
  }

  return {
    async add(item) {
      // Still over the limit by an earlier `Retry-After`: the backend would refuse it too.
      if (held()) return 'too-many-requests';
      const queued: Queued<Item> = { item, session: await sessionNow() };
      const answer = await inTurn(async () => {
        try {
          await userState.write(record.change([...(await queue()), queued].slice(-size)));
        } catch {
          // Silent: a queue that fails to be kept still lets the item go out now.
        }
        return send(queued, newStaysFor);
      }).catch(() => undefined);
      if (answer?.ok === false && answer.reason === 'too-many-requests') {
        return 'too-many-requests';
      }
      if (answer?.ok === true) void drain();
      return 'thanked';
    },
    foreground() {
      void drain();
    },
  };
}

/** A milestone's version, such as 0.9 (ADR 0044), in the three parts a report's contract takes. */
export const reportedVersionOf = (appVersion: string): string =>
  /^\d+\.\d+$/.test(appVersion) ? `${appVersion}.0` : appVersion;
