import {
  NotificationTimeBucketSchema,
  type CountedQuestion,
  type CounterEvent,
  type EditionConfig,
  type FeatureSwitch,
} from '@slovo/contracts';

import type { EditionRegistry, NotServing } from '../edition/edition-registry';
import { kyivDateOf } from '../kyiv-days';
import type {
  Clock,
  CommunityWord,
  CounterStore,
  EntryCounts,
  RateLimits,
  SignInCounts,
} from '../ports';
import { countRequest, ipSubject, type TooManyRequests } from '../rate-limit';
import { isoWeekOf } from './iso-week';
import { searchWordOf } from './search-word';

/** The counter events one IP address may send in a day, each event of a batch counting. */
const EVENTS_PER_IP = { requests: 500, windowSeconds: 24 * 60 * 60 } as const;

/**
 * The most of one use one event counts: a reader rarely uses an Entry more
 * between two batches. Older apps may send up to the contract's 1000, so a
 * use above is counted as this, not refused.
 */
const USES_PER_EVENT = 50;

/** The uses of an event, each counted as at most `USES_PER_EVENT`. */
const USES = ['seen', 'listened', 'shared', 'gameRight', 'gameWrong'] as const;

/** A Favorites add of an Entry one IP subject may count in an ISO week (UTC). */
const ADDS_PER_IP = { requests: 1, windowSeconds: 8 * 24 * 60 * 60 } as const;

/** The questionnaire answers one IP address may send in a day (ADR 0068). */
const ANSWERS_PER_IP = { requests: 100, windowSeconds: 24 * 60 * 60 } as const;

/** The switch-offs of anonymous statistics one IP address may send in a day (ADR 0163). */
const SWITCH_OFFS_PER_IP = { requests: 20, windowSeconds: 24 * 60 * 60 } as const;

/** The queries Search found nothing for one IP address may send in a day. */
const WORDS_NOT_FOUND_PER_IP = { requests: 100, windowSeconds: 24 * 60 * 60 } as const;

/** The Feature Switch that serves each counted question. */
const SWITCH_OF = {
  level: 'questionnaire',
  why: 'questionnaire',
  source: 'questionnaire',
  who: 'questionnaire',
  dailyGoal: 'dailyGoal',
  notificationTime: 'notificationTimeStep',
} as const satisfies Record<CountedQuestion, FeatureSwitch>;

/** The answers counted for the Edition's question. */
function optionsOf(config: EditionConfig, question: CountedQuestion): readonly string[] {
  switch (question) {
    // «Хто ви» is no longer asked, so no answer is its option; older builds still send it (ADR 0031).
    case 'who':
      return [];
    case 'dailyGoal':
      return [...config.dailyGoals.options.map(String), 'none'];
    case 'notificationTime':
      return NotificationTimeBucketSchema.options;
    default:
      // An Edition that does not ask «Звідки?» has no option of it.
      return (config.questionnaire[question] ?? []).map(({ id }) => id);
  }
}

/** What a query that is not one word of the Edition's letters gets. */
export interface NotAWord {
  readonly ok: false;
  readonly reason: 'not-a-word';
}

/** What an answer that is not an option of the Edition's question gets. */
export interface UnknownAnswer {
  readonly ok: false;
  readonly reason: 'unknown-answer';
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The event with each use it names counted as at most `USES_PER_EVENT`. */
function clampUses(counterEvent: CounterEvent): CounterEvent {
  const clamped = { ...counterEvent };
  for (const use of USES) {
    const uses = counterEvent[use];
    if (uses !== undefined) clamped[use] = Math.min(uses, USES_PER_EVENT);
  }
  return clamped;
}

/** The Community Counters readers' devices send their changes to. */
export interface CommunityCounters {
  /**
   * Adds the events' deltas to the Edition's counts, and each saved +1 to the
   * Entry's Favorites adds of the ISO week (UTC) it arrives in, when the
   * Edition serves Community Counters. Their shape is checked where they
   * enter; an event whose id is no live Entry of the Edition counts nothing,
   * the rest of its batch counting. A batch that takes its IP address
   * over the day's limit of events is refused whole; one its Edition doesn't
   * take counts nothing. Each use of an event counts as at most 50, and an
   * IP subject's saved +1 of an Entry counts once an ISO week among the
   * week's adds: a further one counts in the totals only, not refused.
   */
  send(
    request: {
      readonly editionId: string;
      readonly events: readonly CounterEvent[];
    },
    ip: string,
  ): Promise<{ readonly ok: true } | NotServing | TooManyRequests>;
  /**
   * The counts of each Entry, in the order asked, when the Edition serves
   * Community Counters; an Entry nobody counted has zeros.
   */
  read(request: {
    readonly editionId: string;
    readonly entryIds: readonly string[];
  }): Promise<{ readonly ok: true; readonly counters: readonly EntryCounts[] } | NotServing>;
  /**
   * The Community Word of the Edition, when it serves both the Community
   * Counters and the Community Word: the
   * live Entry most added to Favorites in the last full ISO week (UTC), the
   * lower Entry id winning a tie, or none when nobody added one that week.
   */
  communityWord(
    editionId: string,
  ): Promise<{ readonly ok: true; readonly communityWord: CommunityWord | undefined } | NotServing>;
  /**
   * Adds one to the count of an answer of the onboarding questionnaire, when
   * the Edition serves the questionnaire and the answer is an option of its
   * question (ADR 0068). An answer that takes its IP address over the day's
   * limit counts nothing.
   */
  answer(
    request: {
      readonly editionId: string;
      readonly question: CountedQuestion;
      readonly answer: string;
    },
    ip: string,
  ): Promise<{ readonly ok: true } | NotServing | UnknownAnswer | TooManyRequests>;
  /**
   * Adds one to the Edition's switch-offs of anonymous statistics on the day
   * (UTC) it arrives, when the Edition serves `statisticsOffCounter` (ADR
   * 0163). A unit that takes its IP address over the day's limit counts
   * nothing.
   */
  statisticsOff(
    request: { readonly editionId: string },
    ip: string,
  ): Promise<{ readonly ok: true } | NotServing | TooManyRequests>;
  /**
   * Adds one to the Edition's count of the query Search found nothing for on
   * the Kyiv day it arrives, as the word `searchWordOf` reads it. A query
   * that is no word counts nothing and takes nothing of the limit; one that
   * takes its IP address over the day's limit counts nothing, and its refusal
   * is counted for Безпека. No Feature Switch: an Edition the backend serves
   * takes it.
   */
  searchNotFound(
    request: { readonly editionId: string; readonly query: string },
    ip: string,
  ): Promise<
    | { readonly ok: true }
    | { readonly ok: false; readonly reason: 'unknown-edition' }
    | NotAWord
    | TooManyRequests
  >;
}

export function createCommunityCounters({
  editions,
  store,
  rateLimits,
  signInCounts,
  clock,
}: {
  editions: EditionRegistry;
  store: CounterStore;
  rateLimits: RateLimits;
  /** Where a refusal of the limit is counted for Безпека. */
  signInCounts: SignInCounts;
  clock: Clock;
}): CommunityCounters {
  return {
    async send({ editionId, events }, ip) {
      const serving = await editions.serving(editionId, 'communityCounters');
      if (!serving.ok) return serving;
      const refused = await countRequest(
        rateLimits,
        `counterEventsPerIp:${ipSubject(ip)}`,
        EVENTS_PER_IP,
        clock.now(),
        events.length,
      );
      if (refused !== undefined) return refused;
      const now = clock.now();
      const week = isoWeekOf(now);
      const counted = events.map(clampUses);
      // One network adds an Entry to Favorites once a week, so it cannot choose
      // the Community Word; every add still counts in the totals, as every
      // removal does, so readers behind one address keep them right.
      // Each add has its own key, so the batch takes them all at once.
      const adds = counted.filter(({ saved }) => saved === 1);
      const refusals = await Promise.all(
        adds.map(({ entryId }) =>
          countRequest(
            rateLimits,
            `favoritesAddPerIp:${ipSubject(ip)}:${editionId}:${week}:${entryId}`,
            ADDS_PER_IP,
            now,
          ),
        ),
      );
      const weekAdds = adds
        .filter((_, index) => refusals[index] === undefined)
        .map(({ entryId }) => entryId);
      await store.add(editionId, counted, { week, day: kyivDateOf(now), weekAdds });
      return { ok: true };
    },

    async read({ editionId, entryIds }) {
      const serving = await editions.serving(editionId, 'communityCounters');
      if (!serving.ok) return serving;
      const kept = new Map(
        (await store.read(editionId, entryIds)).map((counts) => [counts.entryId, counts]),
      );
      const counters = entryIds.map(
        (entryId) => kept.get(entryId) ?? { entryId, known: 0, unknown: 0, saved: 0 },
      );
      return { ok: true, counters };
    },

    async communityWord(editionId) {
      // The Community Word is made of the counters' adds; `DEPENDS_ON` turns it off with them.
      const serving = await editions.serving(editionId, 'communityWord');
      if (!serving.ok) return serving;
      const lastWeek = isoWeekOf(new Date(clock.now().getTime() - WEEK_MS));
      return { ok: true, communityWord: await store.mostAdded(editionId, lastWeek) };
    },

    async answer({ editionId, question, answer }, ip) {
      const serving = await editions.serving(editionId, SWITCH_OF[question]);
      if (!serving.ok) return serving;
      if (!optionsOf(serving.edition.config, question).includes(answer))
        return { ok: false, reason: 'unknown-answer' };
      const refused = await countRequest(
        rateLimits,
        `questionnaireAnswersPerIp:${ipSubject(ip)}`,
        ANSWERS_PER_IP,
        clock.now(),
      );
      if (refused !== undefined) return refused;
      await store.addAnswer(editionId, question, answer, kyivDateOf(clock.now()));
      return { ok: true };
    },

    async statisticsOff({ editionId }, ip) {
      const serving = await editions.serving(editionId, 'statisticsOffCounter');
      if (!serving.ok) return serving;
      const refused = await countRequest(
        rateLimits,
        `statisticsOffPerIp:${ipSubject(ip)}`,
        SWITCH_OFFS_PER_IP,
        clock.now(),
      );
      if (refused !== undefined) return refused;
      // The Kyiv day, as Аналітика reads the switch-offs by Kyiv days.
      await store.addStatisticsOff(editionId, kyivDateOf(clock.now()));
      return { ok: true };
    },

    async searchNotFound({ editionId, query }, ip) {
      const edition = editions.find(editionId);
      if (edition === undefined) return { ok: false, reason: 'unknown-edition' };
      const word = searchWordOf(edition.config, query);
      if (word === undefined) return { ok: false, reason: 'not-a-word' };
      const now = clock.now();
      const refused = await countRequest(
        rateLimits,
        `searchNotFoundPerIp:${ipSubject(ip)}`,
        WORDS_NOT_FOUND_PER_IP,
        now,
      );
      if (refused !== undefined) {
        await signInCounts.add({ kind: 'refused', limit: 'searchNotFoundPerIp' }, kyivDateOf(now));
        return refused;
      }
      await store.addSearchNotFound(editionId, word, kyivDateOf(now));
      return { ok: true };
    },
  };
}
