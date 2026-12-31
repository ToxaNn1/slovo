import { ACTION_PAGE_SIZE, type AdminApiOutputs } from '@slovo/contracts/admin-api';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';
import { useState } from 'react';

import { changeOf, whatOf } from '../../action-texts';
import { adminApi } from '../../api';
import { formatMoment } from '../../format';
import { Pager } from '../pager';
import { Loading, SkeletonBody } from '../ui/skeleton';
import { Block, headClass } from './block';
import { DayColumns } from './day-columns';

type Action = AdminApiOutputs['actions']['actions'][number];

/** A row of the Action log: one line of 12px text, cut where its fixed column ends. */
const logCellClass =
  'truncate bg-row px-3 py-2.5 text-xs first:rounded-l-[14px] last:rounded-r-[14px]';

/** Who wrote a row of the Action log. */
function authorOf(who: Action['who']): string {
  switch (who.kind) {
    case 'admin-user':
      return who.email;
    case 'agent':
      return `Агент ${who.name}`;
    case 'command':
      return `команда ${who.command}`;
  }
}

/** A cell of the log on one line, cut with an ellipsis; the whole text shows on hover. */
function LogCell({ text, className = '' }: { readonly text: string; readonly className?: string }) {
  return (
    <td title={text} className={`${logCellClass} ${className}`}>
      {text}
    </td>
  );
}

export function ActionLog() {
  const { edition } = useSearch({ from: '__root__' });
  // The page belongs to the Edition it was chosen under: another Edition starts on page 1.
  const [chosen, setChosen] = useState({ edition, page: 1 });
  const page = chosen.edition === edition ? chosen.page : 1;
  const actions = useQuery({
    queryKey: ['actions', edition, page],
    queryFn: () =>
      adminApi.actions(edition === undefined ? { page } : { editionId: edition, page }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  return (
    <Block title="Журнал дій" note="дії за 14 днів" failed={actions.isError}>
      {actions.isPending ? (
        <Loading className="flex flex-col gap-2">
          <SkeletonBody shape="bars" />
          <SkeletonBody shape="table" rows={4} />
        </Loading>
      ) : null}
      {actions.data === undefined ? null : (
        <DayColumns
          title="Дії за 14 днів"
          days={actions.data.perDay}
          height={80}
          accent={(_, index) => index === actions.data.perDay.length - 1}
        />
      )}
      <div className="silk-scroll max-h-[520px] overflow-x-auto">
        <table className="w-full min-w-[860px] table-fixed border-separate border-spacing-y-1 text-left text-xs">
          <colgroup>
            <col className="w-[12%]" />
            <col className="w-[13%]" />
            <col className="w-[15%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
          </colgroup>
          <thead className="text-xs text-subtle">
            <tr>
              <th className={headClass}>Хто</th>
              <th className={headClass}>Коли</th>
              <th className={headClass}>Що</th>
              <th className={headClass}>Було</th>
              <th className={headClass}>Стало</th>
              <th className={headClass}>Причина</th>
            </tr>
          </thead>
          <tbody>
            {(actions.data?.actions ?? []).map((row, index) => {
              const change = changeOf(row.what, row.before, row.after);
              return (
                <tr key={`${row.at}-${String(index)}`}>
                  <LogCell text={authorOf(row.who)} />
                  <LogCell text={formatMoment(row.at)} className="tabular-nums" />
                  <LogCell text={whatOf(row.what)} />
                  <LogCell text={change.before} />
                  <LogCell text={change.after} />
                  <LogCell text={row.reason ?? '—'} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {actions.data !== undefined && (
        <Pager
          label="Сторінки журналу"
          page={page}
          pageSize={ACTION_PAGE_SIZE}
          total={actions.data.total}
          onPage={(next) => {
            setChosen({ edition, page: next });
          }}
        />
      )}
    </Block>
  );
}
