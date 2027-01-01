import { nearLimit } from '@slovo/contracts/admin-api';

import { visitsByDay } from '../analytics/figures/overview';
import type { CiRunStore, Clock, PostHogPort, SentryReader } from '../ports';
import type { ServiceUsage } from '../services/service-usage';
import {
  GROWTH_THRESHOLDS,
  type Alert,
  type AlertSettings,
  type AlertStore,
  type Digest,
  type OwnerChat,
} from './alerts';

/** Whether the backend answers its health check. */
export interface HealthProbe {
  up(): Promise<boolean>;
}

/** An open batch of the content queue: added or changed records waiting for review. */
export interface OpenBatch {
  readonly id: string;
  readonly editionId: string;
  readonly records: number;
}

/** The open batches of the content queue. */
export interface OpenBatches {
  open(): Promise<readonly OpenBatch[]>;
}

/** How the backend grows, for the alerts of a flood of Accounts or a full database (#2733). */
export interface Growth {
  /** How many Accounts were made since the time. */
  newAccounts(since: Date): Promise<number>;
  /** The database's size in bytes. */
  databaseBytes(): Promise<number>;
}

/** One Cron run: the alert checks, the digest after 09:00 Kyiv, then the messages. */
export interface Monitor {
  run(): Promise<void>;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MEGABYTE = 1024 * 1024;
/** The digest goes out from 09:00 Kyiv, once a Kyiv day. */
const DIGEST_MINUTES = 9 * 60;
/**
 * The Services' usage is read in the first 15 minutes of a UTC hour alone (the
 * Cron runs hourly at :00): once an hour, as the backend keeps it,
 * even when a run is started by hand.
 */
const USAGE_RUN_MINUTES = 15;

const KYIV = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Kyiv',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** The Kyiv day `YYYY-MM-DD` of the time, and its minutes since Kyiv midnight. */
function kyiv(at: Date): { day: string; minutes: number } {
  const part = (type: string) => KYIV.formatToParts(at).find((p) => p.type === type)?.value ?? '';
  return {
    day: `${part('year')}-${part('month')}-${part('day')}`,
    minutes: Number(part('hour')) * 60 + Number(part('minute')),
  };
}

/** The day `days` after the day (before, when negative). */
function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

export function createMonitor({
  settings,
  store,
  chat,
  sentry,
  posthog,
  ciRuns,
  health,
  batches,
  usage,
  growth,
  editionIds,
  clock,
  logFailure,
}: {
  settings: Pick<AlertSettings, 'thresholds'>;
  store: AlertStore;
  chat: OwnerChat;
  sentry: SentryReader;
  posthog: PostHogPort;
  ciRuns: Pick<CiRunStore, 'between'>;
  health: HealthProbe;
  batches: OpenBatches;
  /** The usage of the Services with a usage port. */
  usage: Pick<ServiceUsage, 'all'>;
  growth: Growth;
  /** The Editions served: activity is summed over them. */
  editionIds: readonly string[];
  clock: Clock;
  /** Logs a check that threw: the run goes on with the other checks. */
  logFailure: (message: string, error: unknown) => void;
}): Monitor {
  /** The number Sentry answers for the window ending now, a count's floor included, or `null`. */
  async function sentryNumber(read: Parameters<SentryReader['read']>[0], ms: number, now: Date) {
    const answer = await sentry.read(read, { from: new Date(now.getTime() - ms), to: now });
    if (!answer.ok) return null;
    return 'atLeast' in answer ? answer.atLeast : answer.value;
  }

  /** People active on each Kyiv day of the period, summed over the Editions. */
  async function activeByDay(from: string, to: string): Promise<Map<string, number> | null> {
    const answer = await posthog.query({
      kind: 'activeByDay',
      editionIds,
      period: { from, to },
      readers: 'all',
      platform: 'all',
    });
    if (!answer.ok) return null;
    const days = new Map<string, number>();
    for (const { key, count } of answer.rows) days.set(key, (days.get(key) ?? 0) + count);
    return days;
  }

  /**
   * The alerts of this run, each with the key that fires it once. A check
   * that throws fires none of its own; the run fires one that names the
   * checks that threw, so the owner knows what is not watched.
   */
  async function check(now: Date): Promise<[Alert, string][]> {
    const t = await settings.thresholds();
    const { day } = kyiv(now);
    const hour = now.toISOString().slice(0, 13);
    const yesterday = shiftDay(day, -1);

    const checks: Record<string, () => Promise<[Alert, string][]>> = {
      'crash-free': async () => {
        const crashFree = await sentryNumber('crashFree', DAY, now);
        return crashFree !== null && crashFree < t.crashFree
          ? [
              [
                { kind: 'crash-free', percent: crashFree, threshold: t.crashFree },
                `crash-free:${day}`,
              ],
            ]
          : [];
      },
      'sentry-issue': async () => {
        const events = await sentryNumber('newIssueEvents', HOUR, now);
        return events !== null && events >= t.issueEvents
          ? [[{ kind: 'sentry-issue', events, threshold: t.issueEvents }, `sentry-issue:${hour}`]]
          : [];
      },
      'ci-red': async () =>
        (await ciRuns.between(new Date(now.getTime() - DAY), now)).flatMap(
          ({ runId, sha, failedTests }): [Alert, string][] =>
            failedTests.length === 0
              ? []
              : [[{ kind: 'ci-red', runId, sha, failedTests }, `ci-red:${String(runId)}`]],
        ),
      'api-errors': async () => {
        // Over the hour since the last hourly run.
        const errors = await sentryNumber('backendErrorRate', HOUR, now);
        if (errors === null || errors <= t.apiErrors) return [];
        const slot = Math.floor(now.getTime() / HOUR);
        return [
          [
            { kind: 'api-errors', percent: errors, threshold: t.apiErrors },
            `api-errors:${String(slot)}`,
          ],
        ];
      },
      'activity-drop': async () => {
        const active = await activeByDay(shiftDay(yesterday, -7), yesterday);
        if (active === null) return [];
        const before = [...active].filter(([key]) => key !== yesterday);
        // Over the days from the first PostHog has, so an Edition younger than a
        // week has fewer; a quiet day after it, with no row, counts as 0.
        const first = before.map(([key]) => key).sort()[0];
        if (first === undefined) return [];
        const days = (Date.parse(yesterday) - Date.parse(first)) / DAY;
        const average = before.reduce((sum, [, count]) => sum + count, 0) / days;
        const people = active.get(yesterday) ?? 0;
        if (people >= (average * (100 - t.activityDrop)) / 100) return [];
        return [
          [
            {
              kind: 'activity-drop',
              day: yesterday,
              active: people,
              average,
              threshold: t.activityDrop,
            },
            `activity-drop:${yesterday}`,
          ],
        ];
      },
      'backend-down': async () =>
        (await health.up()) ? [] : [[{ kind: 'backend-down' }, `backend-down:${hour}`]],
      'batch-size': async () =>
        (await batches.open()).flatMap(({ id, editionId, records }): [Alert, string][] =>
          records <= t.batchRecords
            ? []
            : [
                [
                  {
                    kind: 'batch-size',
                    batchId: id,
                    editionId,
                    records,
                    threshold: t.batchRecords,
                  },
                  `batch:${id}`,
                ],
              ],
        ),
      'new-accounts': async () => {
        const accounts = await growth.newAccounts(new Date(now.getTime() - DAY));
        return accounts > GROWTH_THRESHOLDS.newAccounts
          ? [
              [
                { kind: 'new-accounts', accounts, threshold: GROWTH_THRESHOLDS.newAccounts },
                `new-accounts:${day}`,
              ],
            ]
          : [];
      },
      'database-size': async () => {
        const megabytes = (await growth.databaseBytes()) / MEGABYTE;
        return megabytes > GROWTH_THRESHOLDS.databaseMegabytes
          ? [
              [
                {
                  kind: 'database-size',
                  megabytes: Math.ceil(megabytes),
                  threshold: GROWTH_THRESHOLDS.databaseMegabytes,
                },
                `database-size:${day}`,
              ],
            ]
          : [];
      },
      'service-limit': async () => {
        if (now.getUTCMinutes() >= USAGE_RUN_MINUTES) return [];
        const month = now.toISOString().slice(0, 7);
        return (await usage.all()).flatMap(({ name, usage: read }): [Alert, string][] => {
          if (read.state !== 'read' || read.reading.kind === 'cron') return [];
          // Keyed by the cycle the usage counts in, so a cycle alerts once (bug hunt 25.12, finding 5).
          const { cycleStart } = read.reading;
          const period = cycleStart === undefined ? month : cycleStart.toISOString().slice(0, 10);
          return read.reading.usage
            .filter(nearLimit)
            .map((limit) => [
              { kind: 'service-limit', service: name, period, usage: limit },
              `service-limit:${name}:${limit.name}:${period}`,
            ]);
        });
      },
    };

    const fired: [Alert, string][] = [];
    const failed: string[] = [];
    for (const [name, run] of Object.entries(checks)) {
      try {
        fired.push(...(await run()));
      } catch (error) {
        logFailure(`alert check ${name} failed`, error);
        failed.push(name);
      }
    }
    // Once a Kyiv day, whichever checks threw: a flaky check tells daily, not with each new set.
    if (failed.length > 0) {
      fired.push([{ kind: 'checks-failed', checks: failed }, `checks-failed:${day}`]);
    }
    return fired;
  }

  async function digestOf(now: Date, yesterday: string): Promise<Digest> {
    const visits = await posthog.query({
      ...visitsByDay,
      editionIds,
      period: { from: yesterday, to: yesterday },
      readers: 'all',
      platform: 'all',
    });
    const active = await activeByDay(yesterday, yesterday);
    const runs = await ciRuns.between(new Date(now.getTime() - 7 * DAY), now);
    const last = runs.at(-1);
    const open = await batches.open();
    return {
      day: yesterday,
      active: active === null ? null : (active.get(yesterday) ?? 0),
      visits: visits.ok ? visits.rows.reduce((sum, { count }) => sum + count, 0) : null,
      crashes: await sentryNumber('crashes', DAY, now),
      lastCi:
        last === undefined
          ? null
          : { sha: last.sha, at: last.at, failedTests: last.failedTests.length },
      openBatches: open.length,
      openRecords: open.reduce((sum, { records }) => sum + records, 0),
    };
  }

  return {
    async run() {
      const now = clock.now();
      for (const [alert, key] of await check(now)) await store.keep(alert, now, key);
      for (const kept of await store.unsent(new Date(now.getTime() - DAY))) {
        if (await chat.send({ kind: 'alert', alert: kept.alert })) {
          await store.markSent(kept.id, now);
        }
      }
      // After the alerts, and on its own: a digest that can't be read keeps
      // no alert back, and is tried again next run (bug hunt 25.12, finding 6).
      const { day, minutes } = kyiv(now);
      if (minutes >= DIGEST_MINUTES && !(await store.digestSent(day))) {
        try {
          const digest = await digestOf(now, shiftDay(day, -1));
          if (await chat.send({ kind: 'digest', digest })) await store.keepDigest(day, now);
        } catch (error) {
          logFailure('daily digest failed', error);
        }
      }
    },
  };
}

/**
 * Runs the monitor, and tells the owner's chat when the run itself fails,
 * once a Kyiv day: the alert is kept under the day's key, so a later failed
 * run of the day stays silent, and one the chat did not take leaves with the
 * next run that works. With the store out of reach too, as when the database
 * is down, nothing remembers the day: the message goes straight to the chat,
 * from every failed run. The run's error is thrown on.
 */
export async function runTold({
  monitor,
  store,
  chat,
  clock,
  logFailure,
}: {
  monitor: Monitor;
  store: Pick<AlertStore, 'keep' | 'markSent'>;
  chat: OwnerChat;
  clock: Clock;
  logFailure: (message: string, error: unknown) => void;
}): Promise<void> {
  /** The id of the alert kept now; `null` when the day has one; nothing with the store out of reach. */
  async function keep(now: Date): Promise<{ id: number | null } | undefined> {
    try {
      const key = `run-failed:${kyiv(now).day}`;
      return { id: await store.keep({ kind: 'run-failed', kept: true }, now, key) };
    } catch (error) {
      logFailure('the failed run was not kept', error);
      return undefined;
    }
  }

  async function tell(): Promise<void> {
    const now = clock.now();
    const kept = await keep(now);
    if (kept === undefined) {
      await chat.send({ kind: 'alert', alert: { kind: 'run-failed', kept: false } });
      return;
    }
    if (kept.id === null) return;
    if (await chat.send({ kind: 'alert', alert: { kind: 'run-failed', kept: true } })) {
      await store.markSent(kept.id, clock.now());
    }
  }

  try {
    await monitor.run();
  } catch (error) {
    try {
      await tell();
    } catch (tellError) {
      logFailure('the owner was not told of the failed run', tellError);
    }
    throw error;
  }
}
