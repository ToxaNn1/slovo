import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Outlet, useSearch } from '@tanstack/react-router';

import { ContentCards } from '../components/content-editor/content-cards';
import { editionsQuery } from '../queries';

export const Route = createFileRoute('/content')({
  component: Content,
});

/**
 * Контент: the cards of the Edition the filter names, else of the first
 * Edition, over its records, «Перегляд» and the Content queue; the hero holds
 * their tabs.
 */
function Content() {
  const search = useSearch({ from: '__root__' });
  const editions = useQuery(editionsQuery);
  const editionId = search.edition ?? editions.data?.editions[0]?.id;
  return (
    <div className="flex flex-1 flex-col gap-[18px]">
      {editionId === undefined ? null : <ContentCards key={editionId} editionId={editionId} />}
      <Outlet />
    </div>
  );
}
