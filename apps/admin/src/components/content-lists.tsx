import {
  COLLECTION_LINKS_PAGE_SIZE,
  type AnalyticsFavoritesAdds,
  type CollectionLinksPage,
} from '@slovo/contracts/admin-api';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { adminApi } from '../api';
import { cssGradient } from './charts';
import { NoData } from './no-data';
import { Pager } from './pager';
import { Panel } from './panel';
import { SkeletonCard } from './ui/skeleton';
import { ReadersOffNote } from './readers-off-note';

/** A week by its Monday, as «2 листопада». */
const weekLabel = (monday: string) =>
  `Тиждень з ${new Date(`${monday}T12:00:00Z`).toLocaleDateString('uk-UA', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })}`;

/** The day a link was kept, in Kyiv, as «03.11.2026». */
const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Kyiv',
  });

/** The Words most added to Favorites in each week of the period, the newest week first. */
function FavoritesAddsByWeek({
  favorites,
  className,
}: {
  readonly favorites: AnalyticsFavoritesAdds;
  readonly className: string;
}) {
  return (
    <Panel label="Улюблене за тижнями" meta="додавання" className={className}>
      {favorites.weeks.length === 0 ? (
        <NoData />
      ) : (
        <div className="flex flex-col gap-4">
          {favorites.weeks.map(({ week, words }) => (
            <section key={week} className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">{weekLabel(week)}</h3>
              <ol aria-label={weekLabel(week)} className="flex flex-col gap-2.5">
                {words.map(({ entryId, lemma, adds }, at) => (
                  <li
                    key={entryId}
                    className="grid grid-cols-[26px_minmax(0,1fr)_auto] items-center gap-2.5"
                  >
                    <span
                      className="grid size-[26px] place-items-center rounded-[9px] font-mono text-[11px] font-semibold text-white"
                      style={{ background: cssGradient('peach', 135) }}
                    >
                      {at + 1}
                    </span>
                    <span className="truncate text-sm font-medium">{lemma}</span>
                    <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                      {adds}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </Panel>
  );
}

const headClass = 'px-2 font-medium';
const cellClass = 'px-2 py-1';

/** One page of the Collection Links, newest first, with the way to the others. */
function CollectionLinksList({
  links,
  page,
  onPage,
  className,
}: {
  readonly links: CollectionLinksPage;
  readonly page: number;
  readonly onPage: (page: number) => void;
  readonly className: string;
}) {
  return (
    <Panel label="Посилання на добірки" meta="за весь час" className={className}>
      {links.total === 0 ? (
        <NoData />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="text-xs text-subtle">
                <tr>
                  <th className={headClass}>Назва</th>
                  <th className={`${headClass} text-right`}>Записів</th>
                  <th className={`${headClass} text-right`}>Дата</th>
                </tr>
              </thead>
              <tbody>
                {links.links.map(({ name, entries, createdAt }, at) => (
                  <tr key={`${createdAt}-${String(at)}`}>
                    <td className={`${cellClass} min-w-[8rem] font-medium break-words`}>{name}</td>
                    <td className={`${cellClass} text-right font-mono tabular-nums`}>{entries}</td>
                    <td
                      className={`${cellClass} text-right font-mono whitespace-nowrap tabular-nums`}
                    >
                      {dayOf(createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {links.total > COLLECTION_LINKS_PAGE_SIZE && (
            <Pager
              label="Сторінки посилань"
              page={page}
              pageSize={COLLECTION_LINKS_PAGE_SIZE}
              total={links.total}
              onPage={onPage}
            />
          )}
        </div>
      )}
    </Panel>
  );
}

const HALF = 'col-span-12 min-[1100px]:col-span-6';

/**
 * The weekly Favorites adds of the Edition filter over the period, and its
 * Collection Links, each read from its own table.
 */
export function ContentLists({
  editionId,
  days,
}: {
  readonly editionId: string;
  readonly days: { readonly from: string; readonly to: string };
}) {
  // The page goes back to the first when the Edition filter changes.
  const [chosen, setChosen] = useState({ editionId, page: 1 });
  const page = chosen.editionId === editionId ? chosen.page : 1;
  const favorites = useQuery({
    queryKey: ['analyticsFavoritesAdds', editionId, days],
    queryFn: () => adminApi.analyticsFavoritesAdds({ editionId, ...days }),
    retry: false,
  });
  const links = useQuery({
    queryKey: ['collectionLinks', editionId, page],
    queryFn: () => adminApi.collectionLinks({ editionId, page }),
    retry: false,
  });
  return (
    <div className="grid grid-cols-12 gap-[18px] max-[760px]:gap-3.5">
      {favorites.isPending && <SkeletonCard shape="list" className={HALF} />}
      {favorites.isError && (
        <p className={`${HALF} text-sm text-destructive`}>Улюблене за тижнями недоступне</p>
      )}
      {favorites.data !== undefined && (
        <FavoritesAddsByWeek favorites={favorites.data} className={HALF} />
      )}
      {links.isPending && <SkeletonCard shape="list" className={HALF} />}
      {links.isError && (
        <p className={`${HALF} text-sm text-destructive`}>Посилання на добірки недоступні</p>
      )}
      {links.data !== undefined && (
        <CollectionLinksList
          links={links.data}
          page={page}
          onPage={(next) => {
            setChosen({ editionId, page: next });
          }}
          className={HALF}
        />
      )}
      <ReadersOffNote className="col-span-12" />
    </div>
  );
}
