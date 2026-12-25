import type { AnalyticsPlatform, AnalyticsReaders } from '@slovo/contracts/admin-api';
import type { AnalyticsQuery, AnalyticsRow, PostHogPort } from '@slovo/server-core';

/**
 * A PostHog for tests: it answers each kind of query, over each readers and
 * platform value, its fixture, and can hold the queries it is given. A query over a
 * value with no fixture answers no rows, as the events sent before `signedIn`
 * existed count under `all` only.
 */
export interface FakePostHog extends PostHogPort {
  /** The queries asked, oldest first. */
  readonly asked: readonly AnalyticsQuery[];
  /** The queries running now. */
  running(): number;
  /** Sets the rows a kind of query answers over a readers and a platform value, `all` when none is named. */
  answer(
    kind: AnalyticsQuery['kind'],
    rows: readonly AnalyticsRow[],
    readers?: AnalyticsReaders,
    platform?: AnalyticsPlatform,
  ): void;
  /** Holds every query from now on until `release`. */
  hold(): void;
  /** Answers the oldest query held. */
  release(): void;
  /** Answers every query held, and holds no more. */
  releaseAll(): void;
  /** Answers that PostHog can't answer, or answers again. */
  down(isDown: boolean): void;
}

export function createFakePostHog(): FakePostHog {
  const asked: AnalyticsQuery[] = [];
  const fixtures = new Map<string, readonly AnalyticsRow[]>();
  const fixtureOf = (
    kind: AnalyticsQuery['kind'],
    readers: AnalyticsReaders,
    platform: AnalyticsPlatform,
  ) => `${kind} ${readers} ${platform}`;
  const held: (() => void)[] = [];
  let holding = false;
  let isDown = false;
  let running = 0;
  return {
    asked,
    running: () => running,
    answer: (kind, rows, readers = 'all', platform = 'all') =>
      fixtures.set(fixtureOf(kind, readers, platform), rows),
    hold: () => {
      holding = true;
    },
    release: () => held.shift()?.(),
    releaseAll: () => {
      holding = false;
      for (const resolve of held.splice(0)) resolve();
    },
    down: (value) => {
      isDown = value;
    },
    async query(query) {
      asked.push(query);
      running += 1;
      if (holding) await new Promise<void>((resolve) => held.push(resolve));
      running -= 1;
      if (isDown) return { ok: false };
      const readers = 'readers' in query ? query.readers : 'all';
      const platform = 'platform' in query ? query.platform : 'all';
      return { ok: true, rows: fixtures.get(fixtureOf(query.kind, readers, platform)) ?? [] };
    },
  };
}
