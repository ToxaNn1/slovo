import type { Analytics, OutsideEntryPoint, Visit } from './analytics/analytics';
import type { CollectionLinkParts } from './composition-collection-links';
import type { Clock } from './ports';

/** How the app was opened (ticket #2489): one Analytics event per Visit, its entry point only. */
export interface AppOpenings {
  /** Sends the Visit's opening once it is known; with `ending`, as the Visit ends. Never fails. */
  readonly sendOpening: (ending?: 'ending') => Promise<void>;
  /** Wraps an opening from outside so it first says where the app was opened from. */
  readonly from: <A extends unknown[], R>(
    entryPoint: OutsideEntryPoint,
    open: (...args: A) => Promise<R>,
  ) => (...args: A) => Promise<R>;
}

export function createAppOpenings({
  analytics,
  visit,
  clock,
}: {
  analytics: Analytics;
  visit: Visit;
  clock: Clock;
}): AppOpenings {
  async function sendOpening(ending?: 'ending'): Promise<void> {
    const entryPoint = visit.opening(clock.now(), ending);
    if (entryPoint !== undefined)
      await analytics.track('appOpened', { entryPoint }).catch(() => undefined);
  }
  /** The app opened on something of its own from outside: it may name the Visit's opening. */
  async function openedFrom(entryPoint: OutsideEntryPoint): Promise<void> {
    visit.openedFrom(entryPoint, clock.now());
    await sendOpening();
  }
  return {
    sendOpening,
    from:
      (entryPoint, open) =>
      async (...args) => {
        await openedFrom(entryPoint);
        return open(...args);
      },
  };
}

/** Both sides of a Collection Link, a link opened by its recipient saying the app was opened from it. */
export function withLinkOpening(
  openings: AppOpenings,
  { collectionLinkCopy, collectionSharing }: CollectionLinkParts,
): CollectionLinkParts {
  return {
    collectionLinkCopy: {
      preview: openings.from('collectionLink', (linkId: string) =>
        collectionLinkCopy.preview(linkId),
      ),
    },
    collectionSharing,
  };
}
