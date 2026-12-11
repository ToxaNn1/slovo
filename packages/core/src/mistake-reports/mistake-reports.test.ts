import type { FeatureSwitch } from '@slovo/contracts';
import { describe, expect, it } from 'vitest';

import { openMistakeReports } from '../index';
import { MISTAKE_REPORT_QUEUE_SIZE } from './records';
import { type MistakeReportDraft } from './mistake-reports';
import { createFakeBackend } from '../testing';
import { fakeClock, randomOf, settle, testSchedule } from '../test-support';
import type { UserStatePort } from '../ports';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

const HOUR = 60 * 60_000;

/** Long enough for every wait between the tries of one request. */
const ALL_TRIES = 10_000;

const typo: MistakeReportDraft = { entryId: 'w_kvasha', type: 'typo', comment: '' };

/** A draft of a typo in the Word `w_<id>`. */
const typoIn = (id: string): MistakeReportDraft => ({ ...typo, entryId: `w_${id}` });

/**
 * The app of the UA Edition at 0.8.14, or `appVersion`, with pack 42, over a fake
 * backend, with `mistakeReports` on unless the test turns it off. `relaunch`
 * opens the app again over the same device.
 */
async function device({
  off = [],
  appVersion = '0.8.14',
  session,
}: { off?: FeatureSwitch[]; appVersion?: string; session?: string } = {}) {
  const time = fakeClock('2026-10-28T09:00:00.000Z');
  const timers = testSchedule(time);
  const api = createFakeBackend();
  const records = new Map<string, string>();
  const switchedOff = new Set<FeatureSwitch>(off);
  const storage = { failing: false };
  const memory = createMemoryUserStatePort(records);
  const port: UserStatePort = {
    ...memory,
    get: (key) =>
      storage.failing ? Promise.reject(new Error('The disk failed')) : memory.get(key),
    write: (changes) =>
      storage.failing ? Promise.reject(new Error('The disk is full')) : memory.write(changes),
  };

  async function launch() {
    return openMistakeReports({
      userState: await openUserState({ port }),
      backend: api.backend,
      edition: { id: 'uk', isFeatureEnabled: (feature) => !switchedOff.has(feature) },
      appVersion,
      contentVersion: () => 42,
      // The device's Account, lending the Session it holds, if any.
      account: {
        withSession: async (request) => (session === undefined ? undefined : request(session)),
      },
      clock: time.clock,
      schedule: timers.schedule,
      random: randomOf(0.5),
    });
  }

  const reports = await launch();
  return {
    reports,
    api,
    time,
    switchedOff,
    storage,
    relaunch: launch,
    advance: timers.advance,
    /** Reports and lets every try and wait of it run. */
    async report(draft: MistakeReportDraft = typo, mistakeReports = reports) {
      const answer = mistakeReports.report(draft);
      await timers.advance(ALL_TRIES);
      return answer;
    },
    /** The ids of the Entries of the reports the backend took, in order. */
    received: () => api.reports.received.map(({ entryId }) => entryId),
  };
}

describe('reporting a mistake online', () => {
  it('sends the Edition, the Entry, the type, the trimmed comment, the app version and the content version, and thanks', async () => {
    const app = await device();

    const answer = await app.report({
      entryId: 'w_kvasha',
      type: 'stress',
      comment: '  Наголос на другому складі. ',
    });

    expect(answer).toBe('thanked');
    expect(app.api.reports.received).toEqual([
      {
        editionId: 'uk',
        entryId: 'w_kvasha',
        type: 'stress',
        comment: 'Наголос на другому складі.',
        appVersion: '0.8.14',
        contentVersion: 42,
      },
    ]);
  });

  it('sends the version of a milestone, such as 0.9 (ADR 0044), in three parts, and thanks', async () => {
    const app = await device({ appVersion: '0.9' });

    const answer = await app.report();

    expect(answer).toBe('thanked');
    expect(app.api.reports.received.map(({ appVersion }) => appVersion)).toEqual(['0.9.0']);
  });

  it('sends a milestone version of several digits a part, such as 10.12, in three parts', async () => {
    const app = await device({ appVersion: '10.12' });

    await app.report();

    expect(app.api.reports.received.map(({ appVersion }) => appVersion)).toEqual(['10.12.0']);
  });

  it('takes a sent report off the queue, so it is never sent again', async () => {
    const app = await device();
    await app.report();

    const relaunched = await app.relaunch();
    relaunched.foreground();
    await settle();

    expect(app.api.calls).toHaveLength(1);
  });

  it('tries a report again by the one rule after a server error', async () => {
    const app = await device();
    app.api.failNext('server-error');

    expect(await app.report()).toBe('thanked');
    expect(app.api.calls).toHaveLength(2);
    expect(app.received()).toEqual(['w_kvasha']);
  });
});

describe('reporting the options of a pick Round', () => {
  const round = {
    mode: 'guess-word',
    options: [
      { key: 'w_kvasha', text: 'кваша' },
      { key: 'own-1', text: 'кисіль' },
    ],
    right: 'w_kvasha',
    chosen: 'own-1',
  };

  it('sends the Round with the report, and thanks', async () => {
    const app = await device();

    const answer = await app.report({ entryId: 'w_kvasha', type: 'options', comment: ' ', round });

    expect(answer).toBe('thanked');
    expect(app.api.reports.received).toEqual([
      {
        editionId: 'uk',
        entryId: 'w_kvasha',
        type: 'options',
        comment: '',
        round,
        appVersion: '0.8.14',
        contentVersion: 42,
      },
    ]);
  });

  it('keeps it offline with its Round and sends it at the launch back online', async () => {
    const app = await device();
    app.api.online = false;

    expect(
      await app.report({ entryId: 'w_kvasha', type: 'options', comment: 'Обидва', round }),
    ).toBe('thanked');
    app.api.online = true;
    const relaunched = await app.relaunch();
    relaunched.foreground();
    await app.advance(ALL_TRIES);

    expect(app.api.reports.received).toEqual([
      expect.objectContaining({ type: 'options', comment: 'Обидва', round }),
    ]);
  });

  it('sends and keeps nothing for a Round whose chosen option is not among its options', async () => {
    const app = await device();

    const answer = await app.report({
      entryId: 'w_kvasha',
      type: 'options',
      comment: '',
      round: { ...round, chosen: 'own-3' },
    });

    expect(answer).toBe('invalid');
    expect(app.api.calls).toHaveLength(0);
  });
});

describe('who sent a report', () => {
  it('sends the Session of a signed-in reader with the report', async () => {
    const app = await device({ session: 'session-of-anna' });

    await expect(app.report()).resolves.toBe('thanked');

    expect(app.api.reports.sessions).toEqual(['session-of-anna']);
  });

  it('sends no Session from a device that is not signed in', async () => {
    const app = await device();

    await expect(app.report()).resolves.toBe('thanked');

    expect(app.api.reports.sessions).toEqual([undefined]);
  });
});

describe('reporting a mistake offline', () => {
  it('thanks, keeps the report after every try, and sends it at the launch back online', async () => {
    const app = await device();
    app.api.online = false;

    expect(await app.report()).toBe('thanked');
    // The first try and three more.
    expect(app.api.calls).toHaveLength(4);
    expect(app.received()).toEqual([]);

    app.api.online = true;
    const relaunched = await app.relaunch();
    relaunched.foreground();
    await app.advance(ALL_TRIES);

    expect(app.received()).toEqual(['w_kvasha']);
  });

  it('sends the queued reports on a return to the foreground, oldest first, and each once', async () => {
    const app = await device();
    app.api.online = false;
    await app.report(typoIn('first'));
    await app.report(typoIn('second'));

    app.api.online = true;
    app.reports.foreground();
    app.reports.foreground();
    await app.advance(ALL_TRIES);

    expect(app.received()).toEqual(['w_first', 'w_second']);
  });

  it('sends every queued report on one return to the foreground', async () => {
    const app = await device();
    app.api.online = false;
    for (const id of ['first', 'second', 'third']) await app.report(typoIn(id));

    app.api.online = true;
    app.reports.foreground();
    await app.advance(ALL_TRIES);

    expect(app.received()).toEqual(['w_first', 'w_second', 'w_third']);
  });

  it('keeps the queue while the backend stays out of reach', async () => {
    const app = await device();
    app.api.online = false;
    await app.report(typoIn('first'));

    app.reports.foreground();
    await app.advance(ALL_TRIES);
    app.api.online = true;
    app.reports.foreground();
    await app.advance(ALL_TRIES);

    expect(app.received()).toEqual(['w_first']);
  });

  it('sends the queued reports after a new report goes out, with no return to the foreground', async () => {
    const app = await device();
    app.api.online = false;
    await app.report(typoIn('queued'));

    app.api.online = true;
    expect(await app.report(typoIn('new'))).toBe('thanked');

    expect(app.received()).toEqual(['w_new', 'w_queued']);
  });

  it('tries a queued report by the one rule once per return while out of reach', async () => {
    const app = await device();
    app.api.online = false;
    await app.report(typoIn('first'));

    app.reports.foreground();
    await app.advance(3 * ALL_TRIES);

    // Four tries of the report, four more of the return.
    expect(app.api.calls).toHaveLength(8);
  });

  it('drains once more after a return that came during a drain', async () => {
    const app = await device();
    app.api.online = false;
    await app.report(typoIn('first'));

    app.reports.foreground();
    await app.advance(1);
    app.reports.foreground();
    await app.advance(3 * ALL_TRIES);

    expect(app.api.calls).toHaveLength(12);
  });

  it('drains only once more after several returns that came during a drain', async () => {
    const app = await device();
    app.api.online = false;
    await app.report(typoIn('first'));

    app.reports.foreground();
    await app.advance(1);
    app.reports.foreground();
    app.reports.foreground();
    app.reports.foreground();
    await app.advance(5 * ALL_TRIES);

    expect(app.api.calls).toHaveLength(12);
  });

  it('thanks for and sends a report while the queue fails to be read or kept', async () => {
    const app = await device();
    app.storage.failing = true;

    expect(await app.report()).toBe('thanked');
    expect(app.received()).toEqual(['w_kvasha']);
  });

  it('sends a queued report and a new one each once when both go out together', async () => {
    const app = await device();
    app.api.online = false;
    await app.report(typoIn('queued'));

    app.api.online = true;
    app.reports.foreground();
    const answer = await app.report(typoIn('new'));

    expect(answer).toBe('thanked');
    expect([...app.received()].sort()).toEqual(['w_new', 'w_queued']);
  });
});

describe('the queue of at most 20 unsent reports', () => {
  it('keeps 20, and a 21st pushes out the oldest', async () => {
    const app = await device();
    app.api.online = false;
    for (let report = 0; report <= MISTAKE_REPORT_QUEUE_SIZE; report += 1) {
      expect(await app.report(typoIn(`n${String(report)}`))).toBe('thanked');
    }

    app.api.online = true;
    app.reports.foreground();
    await app.advance(ALL_TRIES);

    expect(app.received()).toHaveLength(MISTAKE_REPORT_QUEUE_SIZE);
    expect(app.received()).not.toContain('w_n0');
    expect(app.received().at(-1)).toBe('w_n20');
  });
});

describe('too many reports today', () => {
  it('tells the reader of a report just written, and drops it, since they were told to try tomorrow', async () => {
    const app = await device();
    app.api.failNext({ reason: 'too-many-requests', retryAfter: 3_600 });

    expect(await app.report()).toBe('too-many-requests');

    app.reports.foreground();
    await app.advance(ALL_TRIES);
    expect(app.api.calls).toHaveLength(1);
    expect(app.received()).toEqual([]);
  });

  it('answers a new report while `Retry-After` holds without asking the backend, and sends one after it', async () => {
    const app = await device();
    app.api.failNext({ reason: 'too-many-requests', retryAfter: 3_600 });
    await app.report();

    expect(await app.report(typoIn('held'))).toBe('too-many-requests');
    expect(app.api.calls).toHaveLength(1);

    await app.advance(HOUR);
    expect(await app.report(typoIn('later'))).toBe('thanked');
    expect(app.received()).toEqual(['w_later']);
  });

  it('sends a report again at the very end of `Retry-After`', async () => {
    const app = await device();
    app.api.failNext({ reason: 'too-many-requests', retryAfter: 3_600 });
    await app.report();

    await app.advance(HOUR - ALL_TRIES - 1);
    expect(await app.reports.report(typoIn('held'))).toBe('too-many-requests');
    await app.advance(1);
    expect(await app.report(typoIn('later'))).toBe('thanked');
    expect(app.received()).toEqual(['w_later']);
  });

  it('tells the reader of a report that meets the limit after failed tries, and drops it', async () => {
    const app = await device();
    app.api.failNext('server-error');
    app.api.failNext({ reason: 'too-many-requests', retryAfter: 3_600 });

    expect(await app.report()).toBe('too-many-requests');

    await app.advance(HOUR * 2);
    app.reports.foreground();
    await app.advance(ALL_TRIES);
    expect(app.api.calls).toHaveLength(2);
    expect(app.received()).toEqual([]);
  });

  it('keeps the reports queued before one over the limit, and sends them after `Retry-After`', async () => {
    const app = await device();
    app.api.online = false;
    await app.report(typoIn('older'));
    app.api.online = true;
    app.api.failNext({ reason: 'too-many-requests', retryAfter: 3_600 });

    expect(await app.report()).toBe('too-many-requests');
    const calls = app.api.calls.length;
    app.reports.foreground();
    await app.advance(HOUR / 2);
    expect(app.api.calls).toHaveLength(calls);

    await app.advance(HOUR);
    app.reports.foreground();
    await app.advance(ALL_TRIES);
    expect(app.received()).toEqual(['w_older']);
  });

  it('thanks for and keeps a report whose every try met a server error, and sends it on the next return', async () => {
    const app = await device();
    for (let i = 0; i < 4; i += 1) app.api.failNext('server-error');

    expect(await app.report()).toBe('thanked');
    expect(app.received()).toEqual([]);

    app.reports.foreground();
    await app.advance(ALL_TRIES);
    expect(app.received()).toEqual(['w_kvasha']);
  });

  it('holds a queued report that meets the limit until `Retry-After`, and sends it then', async () => {
    const app = await device();
    app.api.online = false;
    await app.report();
    app.api.online = true;
    app.api.failNext({ reason: 'too-many-requests', retryAfter: 3_600 });
    app.reports.foreground();
    await app.advance(ALL_TRIES);
    const calls = app.api.calls.length;

    app.reports.foreground();
    await app.advance(HOUR / 2);
    expect(app.api.calls).toHaveLength(calls);

    await app.advance(HOUR);
    app.reports.foreground();
    await app.advance(ALL_TRIES);
    expect(app.received()).toEqual(['w_kvasha']);
  });

  it('keeps a queued report that meets the limit with no `Retry-After` for the next return', async () => {
    const app = await device();
    app.api.online = false;
    await app.report();
    app.api.online = true;
    app.api.failNext('too-many-requests');
    app.reports.foreground();
    await app.advance(ALL_TRIES);

    app.reports.foreground();
    await app.advance(ALL_TRIES);
    expect(app.received()).toEqual(['w_kvasha']);
  });
});

describe('a report the backend refuses', () => {
  it('drops a queued report refused with any other 4xx, since it would be refused again, and sends the next on the same return', async () => {
    const app = await device();
    app.api.online = false;
    await app.report(typoIn('refused'));
    await app.report(typoIn('next'));

    app.api.online = true;
    app.api.failNext('not-found');
    app.reports.foreground();
    await app.advance(ALL_TRIES);

    expect(app.received()).toEqual(['w_next']);
    expect(app.api.calls).toHaveLength(2 * 4 + 2);
  });
});

describe('a draft that is no report', () => {
  it.each([
    ['«Інше» with no comment', { entryId: 'w_kvasha', type: 'other', comment: '   ' }],
    ['a comment over 500 characters', { ...typo, comment: 'а'.repeat(501) }],
    ['no Entry id', { ...typo, entryId: 'kvasha' }],
  ] satisfies [string, MistakeReportDraft][])(
    'sends and keeps nothing for %s',
    async (_, draft) => {
      const app = await device();

      expect(await app.report(draft)).toBe('invalid');

      app.reports.foreground();
      await app.advance(ALL_TRIES);
      expect(app.api.calls).toHaveLength(0);
    },
  );

  it('takes «Інше» with a comment, and 500 characters', async () => {
    const app = await device();

    await app.report({ entryId: 'w_kvasha', type: 'other', comment: 'Приклад не про це.' });
    await app.report({ ...typo, comment: 'а'.repeat(500) });

    expect(app.api.reports.received).toHaveLength(2);
  });
});

describe('the `mistakeReports` Feature Switch', () => {
  it('hides the action while off and shows it while on, read each time', async () => {
    const app = await device({ off: ['mistakeReports'] });
    expect(app.reports.available()).toBe(false);

    app.switchedOff.clear();
    expect(app.reports.available()).toBe(true);
  });

  it('sends and keeps nothing while off', async () => {
    const app = await device({ off: ['mistakeReports'] });

    expect(await app.report()).toBe('switched-off');

    app.switchedOff.clear();
    app.reports.foreground();
    await app.advance(ALL_TRIES);
    expect(app.api.calls).toHaveLength(0);
  });

  it('keeps the queued reports while off and sends them once it is on again', async () => {
    const app = await device();
    app.api.online = false;
    await app.report();
    app.api.online = true;

    app.switchedOff.add('mistakeReports');
    app.reports.foreground();
    await app.advance(ALL_TRIES);
    expect(app.received()).toEqual([]);

    app.switchedOff.clear();
    app.reports.foreground();
    await app.advance(ALL_TRIES);
    expect(app.received()).toEqual(['w_kvasha']);
  });
});
