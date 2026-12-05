import { ALL_EDITIONS, type AnalyticsReaders } from '@slovo/contracts/admin-api';
import type { AdminAnalytics, AnalyticsScope, Edition, EditionRegistry } from '@slovo/server-core';

import { countriesOf, timeZonesOf } from '../analytics/time-zone-countries';
import type { LandingVisitsReader } from '../analytics/web-analytics';
import { adminImplementer } from './admin-procedures-parts';

/** The period an Аналітика read covers, from its input. */
const periodOf = ({ from, to }: { from: string; to: string }) => ({ from, to });

/** Аналітика: the readers' use of the Editions served, and the landing site's visits. */
export function analyticsProcedures({
  analytics,
  landingVisits,
  served,
  editions,
}: {
  readonly analytics: AdminAnalytics;
  readonly landingVisits: LandingVisitsReader;
  /** The Editions the backend serves, which an Аналітика read sums. */
  readonly served: readonly Edition[];
  /** The Editions' Feature Switches, whose A/B Rules an anonymous reader's page reads. */
  readonly editions: EditionRegistry;
}) {
  const os = adminImplementer();

  /** The Editions an Аналітика read sums: the one named, or every Edition served for `all`. */
  function editionIdsOf(editionId: string, errors: { NOT_FOUND: () => Error }): string[] {
    const ids = served.map(({ config }) => config.id);
    if (editionId === ALL_EDITIONS) return ids;
    if (!ids.includes(editionId)) throw errors.NOT_FOUND();
    return [editionId];
  }

  /** The events a PostHog-backed Аналітика read counts, from its input. */
  function scopeOf(
    input: { editionId: string; from: string; to: string; readers: AnalyticsReaders },
    errors: { NOT_FOUND: () => Error },
  ): AnalyticsScope {
    return {
      editionIds: editionIdsOf(input.editionId, errors),
      period: periodOf(input),
      readers: input.readers,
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

  return {
    analyticsOverview: os.analyticsOverview.handler(async ({ input, errors }) => {
      const read = await analytics.overview(scopeOf(input, errors));
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      const { activeByDay, visitsByDay, medianVisitSeconds, minutesByDay, minutesPerReader } =
        read.value;
      return {
        activeByDay: [...activeByDay],
        visitsByDay: [...visitsByDay],
        medianVisitSeconds,
        minutesByDay: [...minutesByDay],
        minutesPerReader,
        retention: [...read.value.retention],
        entriesPerVisit: read.value.entriesPerVisit,
        entriesPerVisitByDay: [...read.value.entriesPerVisitByDay],
        openings: [...read.value.openings],
        fetchedAt: read.fetchedAt.toISOString(),
      };
    }),

    analyticsAudience: os.analyticsAudience.handler(async ({ input, errors }) => {
      const read = await analytics.audience(scopeOf(input, errors));
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      return {
        devices: [...read.value.devices],
        appVersions: [...read.value.appVersions],
        languages: [...read.value.languages],
        timeZones: [...timeZonesOf(read.value.timeZones)],
        countries: [...countriesOf(read.value.timeZones)],
        osVersions: [...read.value.osVersions],
        screenSizes: [...read.value.screenSizes],
        signIns: [...read.value.signIns],
        notificationPermission: read.value.notificationPermission,
        notificationsOpened: [...read.value.notificationsOpened],
        fetchedAt: read.fetchedAt.toISOString(),
      };
    }),

    analyticsGames: os.analyticsGames.handler(async ({ input, errors }) => {
      const read = await analytics.games(scopeOf(input, errors));
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      return { games: [...read.value], fetchedAt: read.fetchedAt.toISOString() };
    }),

    analyticsScreens: os.analyticsScreens.handler(async ({ input, errors }) => {
      const read = await analytics.screens(scopeOf(input, errors));
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      const { screens, features, taps } = read.value;
      return {
        screens: [...screens],
        features: [...features],
        taps: taps.map(({ screen, count, controls }) => ({
          screen,
          count,
          controls: [...controls],
        })),
        fetchedAt: read.fetchedAt.toISOString(),
      };
    }),

    analyticsHabits: os.analyticsHabits.handler(async ({ input, errors }) => {
      const scope = scopeOf(input, errors);
      const read = await analytics.habits(scope);
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      const { quickQuestions, ...rows } = read.value;
      // A Badge or a Mood by its name in the Editions read; one they no longer have keeps its id.
      const configs = served
        .filter(({ config }) => scope.editionIds.includes(config.id))
        .map(({ config }) => config);
      const badgeNames = new Map(
        configs.flatMap(({ badges }) => badges.map(({ id, name }) => [id, name])),
      );
      const moodNames = new Map(
        configs.flatMap(({ moods }) => moods.map(({ id, name }) => [id, name])),
      );
      const named = <Row extends { key: string }>(
        names: ReadonlyMap<string, string>,
        counts: readonly Row[],
      ) => counts.map((row) => ({ ...row, key: names.get(row.key) ?? row.key }));
      return {
        dailyGoalsChosen: [...rows.dailyGoalsChosen],
        dailyGoalsMetByDay: [...rows.dailyGoalsMetByDay],
        streaksBrokenByDay: [...rows.streaksBrokenByDay],
        freezesUsedByDay: [...rows.freezesUsedByDay],
        breaksStartedByDay: [...rows.breaksStartedByDay],
        levelsReached: [...rows.levelsReached],
        badgesEarned: named(badgeNames, rows.badgesEarned),
        dailyCrosswordsByDay: [...rows.dailyCrosswordsByDay],
        dailyCrosswordTime:
          rows.dailyCrosswordTime === null ? null : { ...rows.dailyCrosswordTime },
        reviewAnswers: [...rows.reviewAnswers],
        quickQuestions: quickQuestions === null ? null : { ...quickQuestions },
        moodsChosen: named(moodNames, rows.moodsChosen),
        moodsUnpickedByDay: [...rows.moodsUnpickedByDay],
        moodsSkippedByDay: [...rows.moodsSkippedByDay],
        fetchedAt: read.fetchedAt.toISOString(),
      };
    }),

    analyticsSnapshots: os.analyticsSnapshots.handler(async ({ input, errors }) => {
      const read = await analytics.snapshots(scopeOf(input, errors));
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      const { streak, level, favorites, collections, known } = read.value;
      return {
        streak: [...streak],
        level: [...level],
        favorites: [...favorites],
        collections: [...collections],
        known: [...known],
        fetchedAt: read.fetchedAt.toISOString(),
      };
    }),

    analyticsContentUse: os.analyticsContentUse.handler(async ({ input, errors }) => {
      const scope = scopeOf(input, errors);
      const { editionIds } = scope;
      const read = await analytics.contentUse(scope);
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      // A Category or a Correction Category by its name in the Editions read; one they no
      // longer have keeps its id.
      const names = new Map(
        served
          .filter(({ config }) => editionIds.includes(config.id))
          .flatMap(({ config }) =>
            [...config.categories, ...config.correctionCategories].map(({ id, displayName }) => [
              id,
              displayName,
            ]),
          ),
      );
      const voiceNames = new Map(
        served
          .filter(({ config }) => editionIds.includes(config.id))
          .flatMap(({ config }) => config.narratorVoices.voices.map(({ id, name }) => [id, name])),
      );
      const { marksByCategory, ...cards } = read.value;
      return {
        marksByRarity: [...cards.marksByRarity],
        marksByCategory: marksByCategory.map((row) => ({
          ...row,
          key: names.get(row.key) ?? row.key,
        })),
        marksByEntryKind: [...cards.marksByEntryKind],
        pronunciations: [...cards.pronunciations],
        // A Narrator Voice by the name the Edition card gives it; one no Edition read has keeps its id.
        pronunciationsByNarratorVoice: cards.pronunciationsByNarratorVoice.map((row) => ({
          ...row,
          key: voiceNames.get(row.key) ?? row.key,
        })),
        historyOpens: [...cards.historyOpens],
        favoritesAdded: [...cards.favoritesAdded],
        favoritesRemoved: [...cards.favoritesRemoved],
        shares: [...cards.shares],
        searchesWithoutResult: [...cards.searchesWithoutResult],
        fetchedAt: read.fetchedAt.toISOString(),
      };
    }),

    variantResults: os.variantResults.handler(async ({ input, errors }) => {
      const read = await analytics.variants(
        { editionIds: editionIdsOf(input.editionId, errors), readers: input.readers },
        input.feature,
      );
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      return { variants: [...read.value], fetchedAt: read.fetchedAt.toISOString() };
    }),

    analyticsContent: os.analyticsContent.handler(async ({ input, errors }) => {
      const { totals, top, entries, hardest, countedFrom } = await analytics.content(
        editionIdsOf(input.editionId, errors),
        periodOf(input),
      );
      return {
        ...totals,
        top: { known: [...top.known], unknown: [...top.unknown], saved: [...top.saved] },
        entries: {
          seen: [...entries.seen],
          listened: [...entries.listened],
          shared: [...entries.shared],
        },
        hardest: [...hardest],
        countedFrom: countedFrom ?? null,
      };
    }),

    analyticsOnboardingChoices: os.analyticsOnboardingChoices.handler(async ({ input, errors }) => {
      const read = await analytics.onboardingChoices(scopeOf(input, errors));
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      const { funnel, settings, nps, notificationHours } = read.value;
      return {
        funnel: funnel === null ? null : { ...funnel, steps: [...funnel.steps] },
        settings: settings.map(({ setting, values }) => ({ setting, values: [...values] })),
        nps: nps === null ? null : { ...nps, scores: [...nps.scores] },
        notificationHours: notificationHours.map((hour) => ({ ...hour })),
        fetchedAt: read.fetchedAt.toISOString(),
      };
    }),

    analyticsOnboarding: os.analyticsOnboarding.handler(async ({ input, errors }) => {
      const { answers, countedFrom } = await analytics.onboarding(
        editionIdsOf(input.editionId, errors),
        periodOf(input),
      );
      return { answers: [...answers], countedFrom: countedFrom ?? null };
    }),

    analyticsFavoritesAdds: os.analyticsFavoritesAdds.handler(async ({ input, errors }) => {
      const weeks = await analytics.favoritesAdds(
        editionIdsOf(input.editionId, errors),
        periodOf(input),
      );
      return { weeks: weeks.map(({ week, words }) => ({ week, words: [...words] })) };
    }),

    analyticsSearchNotFound: os.analyticsSearchNotFound.handler(async ({ input, errors }) => {
      const words = await analytics.searchNotFound(
        editionIdsOf(input.editionId, errors),
        periodOf(input),
      );
      return { words: [...words] };
    }),

    // Never logged: reads are not (ADR 0088). Over every Edition served, by
    // the Install id alone: nothing here leads to an Account.
    anonymousReaders: os.anonymousReaders.handler(async ({ input, errors }) => {
      const read = await analytics.anonymousReaders(
        editionIdsOf(ALL_EDITIONS, errors),
        input.page ?? 1,
      );
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      return {
        readers: read.value.readers.map((reader) => ({
          installId: reader.installId,
          editionIds: [...reader.editionIds],
          firstSeenAt: reader.firstSeenAt.toISOString(),
          lastSeenAt: reader.lastSeenAt.toISOString(),
          visits: reader.visits,
          events: reader.events,
        })),
        total: read.value.total,
        fetchedAt: read.fetchedAt.toISOString(),
      };
    }),

    // Never logged, like the list. One reader by the Install id over every
    // Edition served; nothing here reads or answers an Account.
    anonymousReader: os.anonymousReader.handler(async ({ input, errors }) => {
      const editionIds = editionIdsOf(ALL_EDITIONS, errors);
      const read = await analytics.anonymousReader(
        editionIds,
        input.installId,
        await variantFeaturesOf(editionIds),
        input.page ?? 1,
      );
      if (!read.ok) throw errors.ANALYTICS_UNAVAILABLE();
      const reader = read.value;
      const fetchedAt = read.fetchedAt.toISOString();
      if (reader === undefined) return { reader: null, fetchedAt };
      const { device } = reader;
      return {
        reader: {
          installId: reader.installId,
          editionIds: [...reader.editionIds],
          firstSeenAt: reader.firstSeenAt.toISOString(),
          lastSeenAt: reader.lastSeenAt.toISOString(),
          visits: reader.visits,
          events: reader.events,
          visitPage: {
            visits: reader.visitPage.visits.map(({ beganAt, seconds }) => ({
              beganAt: beganAt.toISOString(),
              seconds,
            })),
            total: reader.visitPage.total,
          },
          screens: [...reader.screens],
          taps: [...reader.taps],
          games: [...reader.games],
          eventsByDay: [...reader.eventsByDay],
          device:
            device === undefined
              ? null
              : {
                  device: device.device ?? null,
                  osVersion: device.osVersion ?? null,
                  appVersion: device.appVersion ?? null,
                  language: device.language ?? null,
                  timeZone: device.timeZone ?? null,
                  screenSize: device.screenSize ?? null,
                },
          variants: [...reader.variants],
        },
        fetchedAt,
      };
    }),

    collectionLinks: os.collectionLinks.handler(async ({ input, errors }) => {
      const { links, total } = await analytics.collectionLinks(
        editionIdsOf(input.editionId, errors),
        input.page ?? 1,
      );
      return {
        links: links.map(({ name, entries, createdAt }) => ({
          name,
          entries,
          createdAt: createdAt.toISOString(),
        })),
        total,
      };
    }),

    readerCounts: os.readerCounts.handler(async ({ input, errors }) => {
      return analytics.readers(editionIdsOf(input.editionId, errors), periodOf(input));
    }),

    landingVisits: os.landingVisits.handler(({ input }) =>
      landingVisits.read({ from: input.from, to: input.to }),
    ),
  };
}
