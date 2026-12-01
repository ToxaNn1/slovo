import { CONTENT_RECORD_KINDS } from '@slovo/contracts';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useSearch } from '@tanstack/react-router';
import { z } from 'zod';

import { editionsQuery } from '../queries';
import { Loading, Skeleton } from '../components/ui/skeleton';
import { ContentEditor } from '../components/content-editor/content-editor';
import { sectionAt } from '../sections';

/** The record a link opens, as the Content queue's batch records link to it; a value the URL can't hold opens none. */
const RecordSearchSchema = z.object({
  kind: z.enum(CONTENT_RECORD_KINDS).optional().catch(undefined),
  record: z.string().min(1).optional().catch(undefined),
});

export const Route = createFileRoute('/content/')({
  validateSearch: (search) => RecordSearchSchema.parse(search),
  component: Records,
});

/** Записи: the content editor of the Edition the filter names, else of the first Edition. */
function Records() {
  const search = useSearch({ from: '__root__' });
  const editions = useQuery(editionsQuery);
  const editionId = search.edition ?? editions.data?.editions[0]?.id;
  const { kind, record } = Route.useSearch();
  const opened = kind === undefined || record === undefined ? undefined : { kind, id: record };
  return (
    <section aria-label={sectionAt('/content').title} className="flex flex-col gap-6">
      {editionId !== undefined && (
        <ContentEditor
          key={`${editionId} ${kind ?? ''} ${record ?? ''}`}
          editionId={editionId}
          opened={opened}
        />
      )}
      {editionId === undefined && editions.isPending && (
        // The records list as ContentEditor draws it while its records load.
        <Loading className="flex flex-col gap-[18px]">
          <Skeleton className="h-10 w-72 max-w-full rounded-[14px]" />
          <div className="silk-card flex flex-col gap-3 rounded-[28px] p-[18px] max-[760px]:rounded-[22px] max-[760px]:p-4 xl:w-2/5">
            <Skeleton className="h-[42px] w-full rounded-[14px]" />
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <Skeleton key={index} className="h-10 w-full rounded-[14px]" />
            ))}
          </div>
        </Loading>
      )}
    </section>
  );
}
