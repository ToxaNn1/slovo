import { ACCOUNTS_PAGE_SIZE, type AdminApiOutputs } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type SubmitEvent, useState } from 'react';

import { signInMethodsText } from '../../account-records';
import { adminApi } from '../../api';
import { formatMoment } from '../../format';
import { useAdminWrite } from '../admin-write';
import { Donut } from '../charts';
import { Pager } from '../pager';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Loading, SkeletonBody } from '../ui/skeleton';
import { Block, cellClass, headClass } from './block';
import { DayColumns } from './day-columns';
import type { Confirm } from './security-write';

/** Every reader Account, newest first, a page at a time and searched by email; each deleted with a reason. */
export function ReaderAccounts({ confirm }: { confirm: Confirm }) {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [deleted, setDeleted] = useState<string | null>(null);
  const listed = useQuery({
    queryKey: ['reader-accounts', search, page],
    queryFn: () =>
      adminApi.listAccounts({
        ...(search === '' ? {} : { search }),
        ...(page === 1 ? {} : { page }),
      }),
    retry: false,
  });
  const remove = useAdminWrite(adminApi.deleteAccount);

  function onFind(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleted(null);
    setSearch(draft.trim());
    setPage(1);
  }

  const accounts = listed.data?.accounts ?? [];
  return (
    <Block title="Акаунти читачів" failed={listed.isError}>
      <div className="grid grid-cols-[minmax(260px,1fr)_minmax(0,2.2fr)] gap-[22px] max-[1000px]:grid-cols-1">
        {listed.data === undefined ? (
          listed.isPending ? (
            <Loading className="flex flex-col gap-3.5">
              <SkeletonBody shape="text" rows={3} />
              <SkeletonBody shape="bars" />
            </Loading>
          ) : (
            <div />
          )
        ) : (
          <div className="flex flex-col gap-3.5">
            <SignInMethods counts={listed.data.signInMethodCounts} />
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium">Нові акаунти за днями</span>
              <DayColumns
                title="Нові акаунти за днями"
                days={listed.data.signupsPerDay}
                height={90}
                labels
                accent={({ count: made }) => made > 0}
              />
            </div>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-3">
          <form onSubmit={onFind} className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-48 grow flex-col gap-1 text-xs font-medium">
              Пошта читача
              <Input
                type="search"
                className="h-11 min-w-0"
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
          {deleted === null ? null : (
            <p role="status" className="text-sm">
              Акаунт {deleted} видалено.
            </p>
          )}
          {listed.data?.total === 0 ? (
            <p className="text-sm text-muted-foreground">Не знайдено.</p>
          ) : null}
          {listed.isPending ? (
            <Loading>
              <SkeletonBody shape="table" rows={5} />
            </Loading>
          ) : null}
          {accounts.length === 0 ? null : (
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-y-1.5 text-left text-[13px]">
                <thead className="text-xs text-subtle">
                  <tr>
                    <th className={headClass}>Пошта</th>
                    <th className={headClass}>Створено</th>
                    <th className={headClass}>Входи</th>
                    <th className={headClass}>
                      <span className="sr-only">Дії</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((account) => (
                    <tr key={account.id}>
                      <td className={cellClass}>
                        <Link
                          to="/security/accounts/$accountId"
                          params={{ accountId: account.id }}
                          className="font-medium text-primary no-underline hover:underline"
                        >
                          {account.email}
                        </Link>
                      </td>
                      <td className={cellClass}>{formatMoment(account.createdAt)}</td>
                      <td className={cellClass}>{signInMethodsText(account.signInMethods)}</td>
                      <td className={`${cellClass} text-right`}>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => {
                            const target = account.email;
                            confirm({
                              title: `Видалити акаунт ${target} назавжди? Слова, прогрес і входи читача зникнуть.`,
                              confirm: 'Видалити акаунт',
                              danger: true,
                              run: async (reason) => {
                                await remove.mutateAsync({ email: target, reason });
                                setDeleted(target);
                                // The page's last Account gone, the page before is the last one left.
                                if (accounts.length === 1 && page > 1) setPage(page - 1);
                              },
                            });
                          }}
                        >
                          Видалити акаунт
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {listed.data === undefined || listed.data.total === 0 ? null : (
            <Pager
              label="Сторінки акаунтів"
              page={page}
              pageSize={ACCOUNTS_PAGE_SIZE}
              total={listed.data.total}
              onPage={setPage}
            />
          )}
        </div>
      </div>
    </Block>
  );
}

type SignInMethodCounts = AdminApiOutputs['listAccounts']['signInMethodCounts'];

/** How many Accounts each Sign-in method reaches: a Sign-in code reaches every one. */
function SignInMethods({ counts }: { counts: SignInMethodCounts }) {
  const methods = [
    { name: 'Код з листа', value: counts.code, color: '#6A45E8' },
    { name: 'Apple', value: counts.apple, color: '#FF8A65' },
    { name: 'Google', value: counts.google, color: '#3B82F6' },
  ];
  return (
    <div
      role="img"
      aria-label={`Способи входу: ${methods.map(({ name, value }) => `${name} — ${String(value)}`).join(', ')}`}
      className="grid grid-cols-[120px_1fr] items-center gap-3.5"
    >
      <Donut size={120} slices={methods}>
        <span className="font-display text-[22px] font-bold">{counts.code}</span>
      </Donut>
      <span className="flex flex-col gap-2 text-xs font-medium">
        {methods.map(({ name, value }) => (
          <span key={name}>
            {name} · {value}
          </span>
        ))}
      </span>
    </div>
  );
}
