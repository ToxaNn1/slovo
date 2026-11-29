import type { LandingPeriod, LandingTotals, WebAnalyticsPort } from './web-analytics';

/** A Cloudflare Web Analytics for tests: it answers every period its fixture, and keeps the periods it is asked. */
export interface FakeCloudflare extends WebAnalyticsPort {
  /** The periods asked, oldest first. */
  readonly asked: readonly LandingPeriod[];
  /** Sets what every period answers. */
  answer(totals: LandingTotals): void;
  /** Answers that Cloudflare can't answer, or answers again. */
  down(isDown: boolean): void;
}

const NO_VISITS: LandingTotals = {
  visits: 0,
  pageViews: 0,
  visitsByDay: [],
  pages: [],
  referrers: [],
  countries: [],
};

export function createFakeCloudflare(): FakeCloudflare {
  const asked: LandingPeriod[] = [];
  let totals = NO_VISITS;
  let isDown = false;
  return {
    asked,
    answer: (value) => {
      totals = value;
    },
    down: (value) => {
      isDown = value;
    },
    read(period) {
      asked.push(period);
      return Promise.resolve(isDown ? { ok: false } : { ok: true, value: totals });
    },
  };
}
