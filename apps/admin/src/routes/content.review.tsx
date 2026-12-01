import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useSearch } from '@tanstack/react-router';

import { ContentReview } from '../components/content-review/content-review';
import { Loading, Skeleton, SkeletonBody } from '../components/ui/skeleton';
import { editionsQuery } from '../queries';

export const Route = createFileRoute('/content/review')({
  component: Review,
});

/** Перегляд: the records not checked yet of the Edition the filter names, else of the first Edition. */
function Review() {
  const search = useSearch({ from: '__root__' });
  const editions = useQuery(editionsQuery);
  const editionId = search.edition ?? editions.data?.editions[0]?.id;
  return (
    <section aria-label="Перегляд" className="flex flex-col gap-6">
      {editionId !== undefined && <ContentReview key={editionId} editionId={editionId} />}
      {editionId === undefined && editions.isPending && (
        // The record as ContentReview draws it while it loads.
        <Loading className="silk-card flex max-w-[760px] flex-col gap-4 rounded-[28px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4">
          <div className="flex gap-3">
            <Skeleton className="h-11 w-24 rounded-[14px]" />
            <Skeleton className="h-11 w-24 rounded-[14px]" />
          </div>
          <Skeleton className="h-9 w-1/2" />
          <SkeletonBody shape="text" rows={4} />
        </Loading>
      )}
    </section>
  );
}
