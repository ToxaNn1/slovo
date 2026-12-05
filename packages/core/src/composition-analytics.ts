import {
  featureOfScreen,
  isControlId,
  type Analytics,
  type EntryEventProperties,
  type Visit,
} from './analytics/analytics';
import type { Composition } from './composition-interface';
import type { AppOpenings } from './composition-opening';
import type { Entries } from './entries/entries';
import type { Clock } from './ports';

/** The Analytics events about an Entry that carry its kind, rarity and Category alone. */
export type EntryEvent =
  | 'seen'
  | 'known'
  | 'unknown'
  | 'favoriteAdded'
  | 'favoriteRemoved'
  | 'pronunciationPlayed'
  | 'wordHistoryOpened';

/** The Analytics events about an Entry, which the composition's modules emit. */
export interface EntryEvents {
  /** Emits an event about the Entry with its kind, rarity and Category; a failure is lost, never thrown. */
  readonly withEntryProperties: (
    entryId: string,
    track: (properties: EntryEventProperties) => Promise<void>,
  ) => Promise<void>;
  /** Emits the event about the Entry with its kind, rarity and Category alone. */
  readonly entryEvent: (event: EntryEvent, entryId: string) => Promise<void>;
}

/** The Analytics events about an Entry, read from `entries`. */
export function createEntryEvents({
  entries,
  analytics,
}: {
  entries: Pick<Entries, 'get'>;
  analytics: Analytics;
}): EntryEvents {
  async function withEntryProperties(
    entryId: string,
    track: (properties: EntryEventProperties) => Promise<void>,
  ): Promise<void> {
    try {
      const entry = await entries.get(entryId);
      if (entry === undefined) return;
      await track({
        entryKind: entry.kind,
        rarity: entry.kind === 'word' ? entry.rarity : null,
        categoryId: entry.kind === 'word' || entry.kind === 'correction' ? entry.categoryId : null,
      });
    } catch {
      // Analytics never stands in the way of what the reader does.
    }
  }
  return {
    withEntryProperties,
    entryEvent: (event, entryId) =>
      withEntryProperties(entryId, (properties) => analytics.track(event, properties)),
  };
}

/**
 * The Analytics events of what the shell draws and plays (ADR 0068), each
 * failure lost, and the Visit the app's foreground begins and ends.
 */
export function shellAnalytics({
  analytics,
  entryEvent,
  visit,
  clock,
  openings,
}: {
  analytics: Analytics;
  entryEvent: EntryEvents['entryEvent'];
  visit: Visit;
  clock: Clock;
  /** How the app was opened, sent once the Visit's opening is known. */
  openings: AppOpenings;
}): Composition['analytics'] {
  return {
    pronunciationPlayed: (entryId) => entryEvent('pronunciationPlayed', entryId),
    wordHistoryOpened: (entryId) => entryEvent('wordHistoryOpened', entryId),
    async screenViewed(screen) {
      await openings.sendOpening();
      await analytics.track('screenViewed', { screen }).catch(() => undefined);
      const feature = featureOfScreen(screen);
      if (feature !== undefined)
        await analytics.track('featureUsed', { feature }).catch(() => undefined);
    },
    async controlTapped(screen, control) {
      if (isControlId(control))
        await analytics.track('controlTapped', { screen, control }).catch(() => undefined);
    },
    shareCardShared: (card) => analytics.track('shareCardShared', { card }).catch(() => undefined),
    notificationOpened: (kind) =>
      analytics.track('notificationOpened', { kind }).catch(() => undefined),
    async sessionStarted() {
      visit.begin(clock.now());
      await analytics.track('sessionStarted', {}).catch(() => undefined);
      await openings.sendOpening();
    },
    async sessionEnded() {
      await openings.sendOpening('ending');
      const began = visit.end();
      if (began === undefined) return;
      const durationSeconds = Math.round((clock.now().getTime() - began.getTime()) / 1000);
      await analytics.track('sessionEnded', { durationSeconds }).catch(() => undefined);
    },
  };
}
