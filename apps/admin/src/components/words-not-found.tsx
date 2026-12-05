import { useQuery } from '@tanstack/react-query';

import { adminApi } from '../api';
import { EntryList } from './entry-use';
import { SkeletonCard } from './ui/skeleton';

/**
 * The Words Search did not find over the period, each query with how often
 * it was searched, the most first: anonymous counts per Edition and day,
 * read from the backend's own table.
 */
export function WordsNotFound({
  editionId,
  days,
}: {
  readonly editionId: string;
  readonly days: { readonly from: string; readonly to: string };
}) {
  const words = useQuery({
    queryKey: ['analyticsSearchNotFound', editionId, days],
    queryFn: () => adminApi.analyticsSearchNotFound({ editionId, ...days }),
    retry: false,
  });
  if (words.isPending) return <SkeletonCard shape="list" />;
  if (words.isError) return <p className="text-sm text-destructive">Ненайдені слова недоступні</p>;
  return (
    <EntryList
      label="Не знайдено в пошуку"
      rows={words.data.words.map(({ word, count }) => ({
        entryId: word,
        text: word,
        count: String(count),
      }))}
      gradient="violet"
    />
  );
}
