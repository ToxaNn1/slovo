import { supportCodeOf, type FeatureSwitch } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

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
async function device({ off = [], session }: { off?: FeatureSwitch[]; session?: string } = {}) {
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
        withSession: async (request) => (session === undefined ? undefined : request(session)),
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
