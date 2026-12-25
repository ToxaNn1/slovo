import type { AnalyticsPlatform, AnalyticsReaders } from '@slovo/contracts/admin-api';
import { useSearch } from '@tanstack/react-router';

import { FILTERS_PEOPLE_OFF_HINT, PLATFORM_OFF_HINT, READERS_OFF_HINT } from './filters';

/** The readers Аналітика's filter has chosen, from the URL; «Усі» where the page has none. */
export function useReaders(): AnalyticsReaders {
  const search: { readers?: AnalyticsReaders } = useSearch({ strict: false });
  return search.readers ?? 'all';
}

/**
 * What a card of the backend's own tables says under the readers and platform
 * filters, which those tables can't read: nothing while both are «Усі».
 */
export function useReadersOffHint(): string | undefined {
  const readersOff = useReaders() !== 'all';
  const platformOff = usePlatform() !== 'all';
  if (readersOff && platformOff) return FILTERS_PEOPLE_OFF_HINT;
  if (readersOff) return READERS_OFF_HINT;
  return platformOff ? PLATFORM_OFF_HINT : undefined;
}

/** The platform Аналітика's filter has chosen, from the URL; «Усі» where the page has none. */
export function usePlatform(): AnalyticsPlatform {
  const search: { platform?: AnalyticsPlatform } = useSearch({ strict: false });
  return search.platform ?? 'all';
}
