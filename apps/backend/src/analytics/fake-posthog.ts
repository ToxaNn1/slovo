import type { AnalyticsPlatform, AnalyticsReaders } from '@slovo/contracts/admin-api';
import type { AnalyticsQuery, AnalyticsRow, AnalyticsScope, PostHogPort } from '@slovo/server-core';

/** A query by the figure that asks it, whatever its question; a special query as it is. */
export type AskedQuery = AnalyticsQuery | (AnalyticsScope & { readonly kind: string });

/**
 * A PostHog for tests: it answers each figure and each special kind of query, over each readers
 * and platform value, its fixture, and can hold the queries it is given. A query over a
 * value with no fixture answers no rows, as the events sent before `signedIn`
 * existed count under `all` only.
 */
export interface FakePostHog extends PostHogPort {
  /** The queries asked, oldest first, each `kind` the figure's name where a figure asks. */
  readonly asked: readonly AskedQuery[];
  /** The same queries as the port was given them. */
  readonly queries: readonly AnalyticsQuery[];
  /** The queries running now. */
  running(): number;
  /**
   * Sets the rows a figure or a special kind of query answers over a readers and a platform value,
   * `all` when none is named.
   */
  answer(
    kind: string,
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

function byFigure(query: AnalyticsQuery): AskedQuery {
  if (!('figure' in query)) return query;
  const { figure, editionIds, period, readers, platform } = query;
  return { kind: figure, editionIds, period, readers, platform };
}

export function createFakePostHog(): FakePostHog {
  const asked: AskedQuery[] = [];
  const queries: AnalyticsQuery[] = [];
  const fixtures = new Map<string, readonly AnalyticsRow[]>();
  const fixtureOf = (kind: string, readers: AnalyticsReaders, platform: AnalyticsPlatform) =>
    `${kind} ${readers} ${platform}`;
  const held: (() => void)[] = [];
  let holding = false;
  let isDown = false;
  let running = 0;
  return {
    asked,
    queries,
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
      const named = byFigure(query);
      queries.push(query);
      asked.push(named);
      running += 1;
      if (holding) await new Promise<void>((resolve) => held.push(resolve));
      running -= 1;
      if (isDown) return { ok: false };
      const readers = 'readers' in query ? query.readers : 'all';
      const platform = 'platform' in query ? query.platform : 'all';
      return { ok: true, rows: fixtures.get(fixtureOf(named.kind, readers, platform)) ?? [] };
    },
  };
}
