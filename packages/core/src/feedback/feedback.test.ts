import { supportCodeOf, type FeatureSwitch } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { openFeedback, type FeedbackDraft } from '../index';
import { syncMarkOf } from '../user-state-schema';
import { FEEDBACK_QUEUE_SIZE } from './records';
import { createFakeBackend } from '../testing';
import { fakeClock, randomOf, testSchedule } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** Long enough for every wait between the tries of one request. */
const ALL_TRIES = 10_000;

const HOUR = 60 * 60_000;

const SUPPORT_CODE = supportCodeOf('installid0000000001');

const idea: FeedbackDraft = { kind: 'idea', text: 'Додайте темну іконку.', replyEmail: '' };

/** The app of the UA Edition at 1.1, on an iPhone 15, over a fake backend, with `feedback` on unless turned off. */
async function device({
  off = [],
  session: signedInAs,
}: { off?: FeatureSwitch[]; session?: string } = {}) {
  /** The device's Session as it stands: `undefined` while signed out. */
  let session = signedInAs;
  /** Whether the Account is off in effect or failed to open. */
  let accountDown = false;
  const time = fakeClock('2026-12-26T09:00:00.000Z');
  const timers = testSchedule(time);
  const api = createFakeBackend();
  const records = new Map<string, string>();
  const port = createMemoryUserStatePort(records);
  const switchedOff = new Set<FeatureSwitch>(off);

  async function launch() {
    return openFeedback({
      userState: await openUserState({ port }),
      backend: api.backend,
      edition: { id: 'uk', isFeatureEnabled: (feature) => !switchedOff.has(feature) },
      appVersion: '1.1',
      deviceModel: 'iPhone 15',
      supportCode: SUPPORT_CODE,
      account: {
        withSession: async (request) => {
          if (accountDown) throw new Error('The Account is off');
          return session === undefined ? undefined : request(session);
        },
      },
      clock: time.clock,
      schedule: timers.schedule,
      random: randomOf(0.5),
    });
  }

  const feedback = await launch();
  return {
    feedback,
    api,
    records,
    switchedOff,
    relaunch: launch,
    /** Signs the device in with the Session, or out with `undefined`. */
    signIn(next: string | undefined) {
      session = next;
    },
    /** Turns the Account off, or back on. */
    accountOff(off: boolean) {
      accountDown = off;
    },
    advance: timers.advance,
    async send(draft: FeedbackDraft = idea, opened = feedback) {
      const answer = opened.send(draft);
      await timers.advance(ALL_TRIES);
      return answer;
    },
  };
}

describe('sending a Feedback', () => {
  it('sends the kind, the trimmed text and email, the app version, the phone model and the Support code, and thanks', async () => {
    const app = await device();

    const answer = await app.send({
      kind: 'bug',
      text: '  Не грає звук.  ',
      replyEmail: ' anna@example.com ',
    });

    expect(answer).toBe('thanked');
    expect(app.api.feedback.received).toEqual([
      {
        editionId: 'uk',
        kind: 'bug',
        text: 'Не грає звук.',
        replyEmail: 'anna@example.com',
        appVersion: '1.1.0',
        deviceModel: 'iPhone 15',
        supportCode: SUPPORT_CODE,
      },
    ]);
  });

  it('sends the Session of a signed-in reader, and none otherwise', async () => {
    const signedIn = await device({ session: 'session-of-anna' });
    const anonymous = await device();

    await signedIn.send();
    await anonymous.send();

    expect(signedIn.api.feedback.sessions).toEqual(['session-of-anna']);
    expect(anonymous.api.feedback.sessions).toEqual([undefined]);
  });

  it.each([
    ['an empty text', { ...idea, text: '   ' }],
    ['an email that is no address', { ...idea, replyEmail: 'anna at example' }],
  ])('answers invalid for %s and sends nothing', async (_, draft) => {
    const app = await device();

    expect(await app.send(draft)).toBe('invalid');
    expect(app.api.calls).toHaveLength(0);
  });

  it('answers switched-off and sends nothing while `feedback` is off', async () => {
    const app = await device({ off: ['feedback'] });

    expect(app.feedback.available()).toBe(false);
    expect(await app.send()).toBe('switched-off');
    expect(app.api.calls).toHaveLength(0);
  });
});

describe('a Feedback written offline', () => {
  it('thanks, keeps it on the device, and sends it on the return back online', async () => {
    const app = await device();
    app.api.online = false;

    expect(await app.send()).toBe('thanked');
    expect(app.api.feedback.received).toEqual([]);

    app.api.online = true;
    const relaunched = await app.relaunch();
    relaunched.foreground();
    await app.advance(ALL_TRIES);

    expect(app.api.feedback.received.map(({ text }) => text)).toEqual([idea.text]);
  });

  it(`keeps at most ${String(FEEDBACK_QUEUE_SIZE)}, pushing out the oldest`, async () => {
    const app = await device();
    app.api.online = false;
    for (let at = 0; at <= FEEDBACK_QUEUE_SIZE; at++) {
      await app.send({ ...idea, text: `Побажання ${String(at)}` });
    }

    app.api.online = true;
    app.feedback.foreground();
    await app.advance(ALL_TRIES * (FEEDBACK_QUEUE_SIZE + 1));

    expect(app.api.feedback.received.map(({ text }) => text)).toEqual(
      Array.from({ length: FEEDBACK_QUEUE_SIZE }, (_, at) => `Побажання ${String(at + 1)}`),
    );
  });

  it('keeps the queue on the device alone: no Sync carries it to an Account', async () => {
    const app = await device();
    app.api.online = false;
    await app.send();

    const keys = [...app.records.keys()].filter((key) => key.startsWith('feedback.'));
    expect(keys).toEqual(['feedback.queue']);
    expect(keys.map(syncMarkOf)).toEqual(['device-only']);
  });
});

describe('the Session a queued Feedback goes out with', () => {
  /** Writes the Feedback offline, as the device stands, and sends the queue online after a relaunch. */
  async function writtenOfflineThenSent(
    app: Awaited<ReturnType<typeof device>>,
    between: () => void,
  ) {
    app.api.online = false;
    await app.send();
    between();
    app.api.online = true;
    const relaunched = await app.relaunch();
    relaunched.foreground();
    await app.advance(ALL_TRIES);
    return app.api.feedback;
  }

  it('sends one written signed out with no Session, even after a sign-in', async () => {
    const app = await device();

    const sent = await writtenOfflineThenSent(app, () => {
      app.signIn('session-of-anna');
    });

    expect(sent.received.map(({ text }) => text)).toEqual([idea.text]);
    expect(sent.sessions).toEqual([undefined]);
  });

  it('sends one written signed in with the Session it was written in', async () => {
    const app = await device({ session: 'session-of-anna' });

    const sent = await writtenOfflineThenSent(app, () => undefined);

    expect(sent.sessions).toEqual(['session-of-anna']);
  });

  it.each([
    ['the Account was deleted or signed out', undefined],
    ['another Account signed in', 'session-of-bohdan'],
    ['the same Account signed in again', 'session-of-anna-again'],
  ])('drops one written signed in, unsent, once %s', async (_, next) => {
    const app = await device({ session: 'session-of-anna' });

    const sent = await writtenOfflineThenSent(app, () => {
      app.signIn(next);
    });

    expect(sent.received).toEqual([]);
    expect(JSON.parse(app.records.get('feedback.queue') ?? 'null')).toEqual([]);
  });

  it('keeps one written signed in while the Account is off, and sends it with its Session once it is back', async () => {
    const app = await device({ session: 'session-of-anna' });
    app.api.online = false;
    await app.send();
    app.accountOff(true);
    app.api.online = true;
    app.feedback.foreground();
    await app.advance(ALL_TRIES);

    expect(app.api.feedback.received).toEqual([]);

    app.accountOff(false);
    app.feedback.foreground();
    await app.advance(ALL_TRIES);

    expect(app.api.feedback.sessions).toEqual(['session-of-anna']);
  });

  it('sends one written while the Account is off with no Session', async () => {
    const app = await device({ session: 'session-of-anna' });
    app.accountOff(true);

    await app.send();

    expect(app.api.feedback.sessions).toEqual([undefined]);
  });

  it('parses and sends, with no Session, one an earlier app version queued bare', async () => {
    const app = await device({ session: 'session-of-anna' });
    app.api.online = false;
    await app.send();
    const [queued] = z
      .array(z.object({ item: z.unknown() }))
      .parse(JSON.parse(app.records.get('feedback.queue') ?? 'null'));
    app.records.set('feedback.queue', JSON.stringify([queued?.item]));

    app.api.online = true;
    const relaunched = await app.relaunch();
    relaunched.foreground();
    await app.advance(ALL_TRIES);

    expect(app.api.feedback.received.map(({ text }) => text)).toEqual([idea.text]);
    expect(app.api.feedback.sessions).toEqual([undefined]);
  });

  it('keeps no token on the device outside the Keychain', async () => {
    const app = await device({ session: 'session-of-anna' });
    app.api.online = false;
    await app.send();

    expect(app.records.get('feedback.queue')).not.toContain('session-of-anna');
  });
});

describe('the daily limit', () => {
  it('tells the reader to try tomorrow and holds the next one until `Retry-After`', async () => {
    const app = await device();
    app.api.failNext({ reason: 'too-many-requests', retryAfter: 3_600 });

    expect(await app.send()).toBe('too-many-requests');
    expect(await app.feedback.send(idea)).toBe('too-many-requests');

    await app.advance(HOUR);
    expect(await app.send()).toBe('thanked');
    expect(app.api.feedback.received).toHaveLength(1);
  });
});
