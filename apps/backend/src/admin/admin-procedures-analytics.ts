import {
  ALL_EDITIONS,
  type AnalyticsPlatform,
  type AnalyticsReaders,
} from '@slovo/contracts/admin-api';
import type {
  AdminAnalytics,
  AnalyticsScope,
  Edition,
  EditionRegistry,
  PostHogRead,
} from '@slovo/server-core';

import { namedDistractors, type LiveEntries } from '../analytics/pick-choice-names';
import { countriesOf, timeZonesOf } from '../analytics/time-zone-countries';
import type { LandingVisitsReader } from '../analytics/web-analytics';
import { actorOf, type Caller } from './admission';
import { adminImplementer } from './admin-procedures-parts';

/** The most Distractors each list of «Вибір відповіді» names. */
const PICK_SUSPECTS = 100;

/**
 * The most PostHog reads one caller may have running: more than every tab of
 * Аналітика at once, with one read for each A/B feature. At the most queries a
 * read makes, 14, they still fit in PostHog's queue of 1000.
 */
const READS_AT_ONCE = 60;

/** The period an Аналітика read covers, from its input. */
const periodOf = ({ from, to }: { from: string; to: string }) => ({ from, to });

/** Аналітика: the readers' use of the Editions served, and the landing site's visits. */
export function analyticsProcedures({
  analytics,
  landingVisits,
  served,
  editions,
  liveEntries,
}: {
  readonly analytics: AdminAnalytics;
  readonly landingVisits: LandingVisitsReader;
  /** The Editions the backend serves, which an Аналітика read sums. */
  readonly served: readonly Edition[];
  /** The Editions' Feature Switches, whose A/B Rules an anonymous reader's page reads. */
  readonly editions: EditionRegistry;
  /** The live content «Вибір відповіді» names its Entries and options from. */
  readonly liveEntries: LiveEntries;
}) {
  const os = adminImplementer();
  const originLanguages = new Map(
    served.map(({ config }) => [config.id, config.originLanguages] as const),
  );

  /** The Editions an Аналітика read sums: the one named, or every Edition served for `all`. */
  function editionIdsOf(editionId: string, errors: { NOT_FOUND: () => Error }): string[] {
    const ids = served.map(({ config }) => config.id);
    if (editionId === ALL_EDITIONS) return ids;
    if (!ids.includes(editionId)) throw errors.NOT_FOUND();
    return [editionId];
  }

  /** The events a PostHog-backed Аналітика read counts, from its input. */
  function scopeOf(
    input: {
      editionId: string;
      from: string;
      to: string;
      readers: AnalyticsReaders;
      platform: AnalyticsPlatform;
    },
    errors: { NOT_FOUND: () => Error },
  ): AnalyticsScope {
    return {
      editionIds: editionIdsOf(input.editionId, errors),
      period: periodOf(input),
      readers: input.readers,
      platform: input.platform,
    };
  }

  /** The A/B Feature Switches of the Editions: those with a Rule of Variants. */
  async function variantFeaturesOf(editionIds: readonly string[]): Promise<string[]> {
    const switches = await Promise.all(editionIds.map((id) => editions.switches(id)));
    const features = switches.flatMap((read) =>
      read.ok
        ? read.rules
            .filter(({ verdict }) => typeof verdict === 'object')
            .map(({ feature }) => feature)
        : [],
    );
    return [...new Set(features)];
  }

  /** How many PostHog reads each caller has running, by the name the Action log gives them. */
  const reading = new Map<string, number>();

  /**
   * A PostHog read as its tab answers it, or ANALYTICS_UNAVAILABLE while
   * PostHog can't answer or the caller has {@link READS_AT_ONCE} running, so
   * one caller's reads leave PostHog's queue room for the others'.
   */
  async function postHogTab<T>(
    read: () => Promise<PostHogRead<T>>,
    {
      context,
      errors,
    }: {
      readonly context: { readonly caller: Caller };
      readonly errors: { ANALYTICS_UNAVAILABLE: () => Error };
    },
  ): Promise<T & { fetchedAt: string }> {
    const actor = actorOf(context.caller);
    const by = actor.kind === 'agent' ? `agent ${actor.name}` : actor.email;
    const running = reading.get(by) ?? 0;
    if (running >= READS_AT_ONCE) throw errors.ANALYTICS_UNAVAILABLE();
    reading.set(by, running + 1);
    try {
      const answer = await read();
      if (!answer.ok) throw errors.ANALYTICS_UNAVAILABLE();
      return { ...answer.value, fetchedAt: answer.fetchedAt.toISOString() };
    } finally {
      const left = (reading.get(by) ?? 1) - 1;
      if (left === 0) reading.delete(by);
      else reading.set(by, left);
    }
  }

  /** The names the Editions read give their Badges, Moods, Categories or Narrator Voices. */
  function namesOf(
    editionIds: readonly string[],
    named: (config: Edition['config']) => readonly (readonly [string, string])[],
  ): ReadonlyMap<string, string> {
    return new Map(
      served
        .filter(({ config }) => editionIds.includes(config.id))
        .flatMap(({ config }) => named(config)),
    );
  }

  /** The rows with each key by its name; a key no Edition read names keeps its id. */
  const named = <Row extends { key: string }>(names: ReadonlyMap<string, string>, rows: Row[]) =>
    rows.map((row) => ({ ...row, key: names.get(row.key) ?? row.key }));

  return {
    analyticsOverview: os.analyticsOverview.handler(({ input, errors, context }) =>
      postHogTab(() => analytics.overview(scopeOf(input, errors)), { context, errors }),
    ),

    analyticsAudience: os.analyticsAudience.handler(async ({ input, errors, context }) => {
      const audience = await postHogTab(() => analytics.audience(scopeOf(input, errors)), {
        context,
        errors,
      });
      return {
        ...audience,
        // The helpers answer readonly rows, which the contract's arrays don't take.
        timeZones: timeZonesOf(audience.timeZones),
        countries: countriesOf(audience.timeZones),
      };
    }),

    analyticsGames: os.analyticsGames.handler(({ input, errors, context }) =>
      postHogTab(() => analytics.games(scopeOf(input, errors)), { context, errors }),
    ),

    analyticsScreens: os.analyticsScreens.handler(({ input, errors, context }) =>
      postHogTab(() => analytics.screens(scopeOf(input, errors)), { context, errors }),
    ),

    analyticsHabits: os.analyticsHabits.handler(async ({ input, errors, context }) => {
      const scope = scopeOf(input, errors);
      const habits = await postHogTab(() => analytics.habits(scope), { context, errors });
      // A Badge or a Mood by its name in the Editions read; one they no longer have keeps its id.
      const badges = namesOf(scope.editionIds, ({ badges }) =>
        badges.map(({ id, name }) => [id, name] as const),
      );
      const moods = namesOf(scope.editionIds, ({ moods }) =>
        moods.map(({ id, name }) => [id, name] as const),
      );
      return {
        ...habits,
        badgesEarned: named(badges, habits.badgesEarned),
        moodsChosen: named(moods, habits.moodsChosen),
      };
    }),

    analyticsSnapshots: os.analyticsSnapshots.handler(({ input, errors, context }) =>
      postHogTab(() => analytics.snapshots(scopeOf(input, errors)), { context, errors }),
    ),

    analyticsContentUse: os.analyticsContentUse.handler(async ({ input, errors, context }) => {
      const scope = scopeOf(input, errors);
      const contentUse = await postHogTab(() => analytics.contentUse(scope), { context, errors });
      // A Category or a Correction Category by its name in the Editions read; one they no
      // longer have keeps its id.
      const categories = namesOf(scope.editionIds, (config) =>
        [...config.categories, ...config.correctionCategories].map(
          ({ id, displayName }) => [id, displayName] as const,
        ),
      );
      // A Narrator Voice by the name the Edition card gives it; one no Edition read has keeps its id.
      const voices = namesOf(scope.editionIds, ({ narratorVoices }) =>
        narratorVoices.voices.map(({ id, name }) => [id, name] as const),
      );
      return {
        ...contentUse,
        marksByCategory: named(categories, contentUse.marksByCategory),
        pronunciationsByNarratorVoice: named(voices, contentUse.pronunciationsByNarratorVoice),
      };
    }),

    analyticsPickChoices: os.analyticsPickChoices.handler(async ({ input, errors, context }) => {
      const choices = await postHogTab(() => analytics.pickChoices(scopeOf(input, errors)), {
        context,
        errors,
      });
      const named = { liveEntries, originLanguages };
      const [likelyRight, notWorking] = await Promise.all([
        namedDistractors(choices.likelyRight.slice(0, PICK_SUSPECTS), named),
        namedDistractors(choices.notWorking.slice(0, PICK_SUSPECTS), named),
      ]);
      return { ...choices, likelyRight, notWorking };
    }),

    variantResults: os.variantResults.handler(({ input, errors, context }) =>
      postHogTab(
        () =>
          analytics.variants(
            {
              editionIds: editionIdsOf(input.editionId, errors),
              readers: input.readers,
              platform: input.platform,
            },
            input.feature,
          ),
        { context, errors },
      ),
    ),

    analyticsContent: os.analyticsContent.handler(({ input, errors }) =>
      analytics.content(editionIdsOf(input.editionId, errors), periodOf(input)),
    ),

    analyticsOnboardingChoices: os.analyticsOnboardingChoices.handler(
      ({ input, errors, context }) =>
        postHogTab(() => analytics.onboardingChoices(scopeOf(input, errors)), { context, errors }),
    ),

    analyticsOnboarding: os.analyticsOnboarding.handler(({ input, errors }) =>
      analytics.onboarding(editionIdsOf(input.editionId, errors), periodOf(input)),
    ),

    analyticsFavoritesAdds: os.analyticsFavoritesAdds.handler(({ input, errors }) =>
      analytics.favoritesAdds(editionIdsOf(input.editionId, errors), periodOf(input)),
    ),

    analyticsSearchNotFound: os.analyticsSearchNotFound.handler(({ input, errors }) =>
      analytics.searchNotFound(editionIdsOf(input.editionId, errors), periodOf(input)),
    ),

    // Never logged: reads are not (ADR 0088). Over every Edition served, by
    // the Install id alone: nothing here leads to an Account.
    anonymousReaders: os.anonymousReaders.handler(({ input, errors, context }) =>
      postHogTab(
        () =>
          analytics.anonymousReaders(
            editionIdsOf(ALL_EDITIONS, errors),
            input.page ?? 1,
            input.supportCode,
          ),
        { context, errors },
      ),
    ),

    // Never logged, like the list. One reader by the Install id over every
    // Edition served; nothing here reads or answers an Account.
    anonymousReader: os.anonymousReader.handler(async ({ input, errors, context }) => {
      const editionIds = editionIdsOf(ALL_EDITIONS, errors);
      const features = await variantFeaturesOf(editionIds);
      return postHogTab(
        () => analytics.anonymousReader(editionIds, input.installId, features, input.page ?? 1),
        { context, errors },
      );
    }),

    collectionLinks: os.collectionLinks.handler(({ input, errors }) =>
      analytics.collectionLinks(editionIdsOf(input.editionId, errors), input.page ?? 1),
    ),

    readerCounts: os.readerCounts.handler(async ({ input, errors }) => {
      return analytics.readers(editionIdsOf(input.editionId, errors), periodOf(input));
    }),

    landingVisits: os.landingVisits.handler(({ input }) =>
      landingVisits.read({ from: input.from, to: input.to }),
    ),
  };
}
