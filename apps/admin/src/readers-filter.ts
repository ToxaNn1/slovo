import type { AnalyticsReaders } from '@slovo/contracts/admin-api';
import { useSearch } from '@tanstack/react-router';

import { READERS_OFF_HINT } from './filters';

/** The readers Аналітика's filter has chosen, from the URL; «Усі» where the page has none. */
export function useReaders(): AnalyticsReaders {
  const search: { readers?: AnalyticsReaders } = useSearch({ strict: false });
  return search.readers ?? 'all';
}

/** What a card of the backend's own tables says under the readers filter: nothing for «Усі». */
export function useReadersOffHint(): string | undefined {
  return useReaders() === 'all' ? undefined : READERS_OFF_HINT;
}
