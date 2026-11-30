import { useQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';

import { editionsQuery } from '../queries';

/** The label of the Edition filter's choice: an Edition's name or «Усі Editions». */
export function useEditionLabel(): string {
  const search = useSearch({ from: '__root__' });
  const editions = useQuery(editionsQuery);
  if (search.edition === undefined) return 'Усі Editions';
  return (
    editions.data?.editions.find((edition) => edition.id === search.edition)?.displayName ??
    search.edition
  );
}
