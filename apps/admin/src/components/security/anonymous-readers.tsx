import { ANONYMOUS_READERS_PAGE_SIZE } from '@slovo/contracts/admin-api';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type SubmitEvent, useState } from 'react';

import { adminApi } from '../../api';
import { formatMoment } from '../../format';
import { NO_DATA } from '../no-data';
import { Pager } from '../pager';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Loading, SkeletonBody } from '../ui/skeleton';
import { Block, cellClass, headClass } from './block';

/**
 * The readers PostHog keeps by their Install id, newest last seen first, a
 * page at a time: each «Читач №» with the Install id's first 8 characters and
 * nothing that leads to an Account.
 */
export function AnonymousReaders({
  supportCode,
  onFind,
}: {
  /** The Support code, as typed, that only its reader is listed by; empty for every reader. */
  readonly supportCode: string;
  readonly onFind: (supportCode: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState(supportCode);
  const listed = useQuery({
    queryKey: ['anonymous-readers', supportCode, page],
    queryFn: () =>
      adminApi.anonymousReaders({
        ...(supportCode === '' ? {} : { supportCode }),
        ...(page === 1 ? {} : { page }),
      }),
    placeholderData: keepPreviousData,
    retry: false,
  });

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onFind(draft.trim());
  }

  const readers = listed.data?.readers ?? [];
  return (
    <Block title="Анонімні читачі">
      <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 grow flex-col gap-1 text-xs font-medium">
          Код підтримки
          <Input
            type="search"
            className="h-11 min-w-0 font-mono uppercase"
            placeholder="7F3K-92QD"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
        </label>
        <Button type="submit" variant="secondary" className="h-11" disabled={listed.isFetching}>
          Знайти
        </Button>
      </form>
      {listed.isError ? <p className="text-sm text-destructive">PostHog недоступний</p> : null}
      {listed.data?.total === 0 ? <p className="text-sm text-muted-foreground">{NO_DATA}</p> : null}
      {listed.isPending ? (
        <Loading>
          <SkeletonBody shape="table" rows={5} />
        </Loading>
      ) : null}
      {readers.length === 0 ? null : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-y-1.5 text-left text-[13px]">
            <thead className="text-xs text-subtle">
              <tr>
                <th className={headClass}>Читач</th>
                <th className={headClass}>Код</th>
                <th className={headClass}>Видання</th>
                <th className={headClass}>Уперше</th>
                <th className={headClass}>Востаннє</th>
                <th className={headClass}>Відвідини</th>
                <th className={headClass}>Події</th>
              </tr>
            </thead>
            <tbody>
              {readers.map((reader) => (
                <tr key={reader.installId}>
                  <td className={`${cellClass} font-medium`}>
                    <Link
                      to="/security/readers/$installId"
                      params={{ installId: reader.installId }}
                      className="font-medium text-primary no-underline hover:underline"
                    >
                      Читач №{reader.installId.slice(0, 8)}
                    </Link>
                  </td>
                  <td className={`${cellClass} font-mono whitespace-nowrap`}>
                    {reader.supportCode}
                  </td>
                  <td className={cellClass}>{reader.editionIds.join(', ')}</td>
                  <td className={cellClass}>{formatMoment(reader.firstSeenAt)}</td>
                  <td className={cellClass}>{formatMoment(reader.lastSeenAt)}</td>
                  <td className={cellClass}>{reader.visits}</td>
                  <td className={cellClass}>{reader.events}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {listed.data === undefined || listed.data.total === 0 ? null : (
        <Pager
          label="Сторінки анонімних читачів"
          page={page}
          pageSize={ANONYMOUS_READERS_PAGE_SIZE}
          total={listed.data.total}
          onPage={setPage}
        />
      )}
    </Block>
  );
}
