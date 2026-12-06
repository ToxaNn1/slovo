import type { AdminApiOutputs } from '@slovo/contracts/admin-api';

import { cn } from '../../lib/utils';
import type { PendingWrite } from '../confirm-dialog';
import { CONTENT_KINDS } from '../content-editor/kinds';
import { Button } from '../ui/button';

export type Batch = AdminApiOutputs['contentQueue']['batches']['batches'][number];
export type BatchRecord = AdminApiOutputs['contentQueue']['batchRecords']['records'][number];
export type Confirm = (write: PendingWrite) => void;

export const RECORDS = new Intl.PluralRules('uk-UA');
const RECORD_FORMS: Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> = {
  one: 'запис',
  few: 'записи',
};

/** «1 запис», «2 записи», «5 записів». */
export const records = (count: number) =>
  `${String(count)} ${RECORD_FORMS[RECORDS.select(count)] ?? 'записів'}`;

const BATCHES_OF: Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> = {
  one: 'пачку',
  few: 'пачки',
};

/** «1 пачку», «2 пачки», «5 пачок». */
export const batchesOf = (count: number) =>
  `${String(count)} ${BATCHES_OF[RECORDS.select(count)] ?? 'пачок'}`;

/** A bulk write that failed after some batches went through: its message says how many. */
export class PartlyDone extends Error {}

/** «Вибрати всі»: ticked when every batch is, half-ticked when some are. */
export function SelectAll({
  selected,
  total,
  onChange,
}: {
  selected: number;
  total: number;
  onChange: () => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label="Вибрати всі"
      className="size-4 accent-primary"
      checked={total > 0 && selected === total}
      disabled={total === 0}
      ref={(box) => {
        if (box !== null) box.indeterminate = selected > 0 && selected < total;
      }}
      onChange={onChange}
    />
  );
}

export const noticeClass = 'px-1 py-2 text-[13px]';

export const CHANGES: Readonly<
  Record<BatchRecord['change'], { label: string; filter: string; className: string }>
> = {
  added: { label: 'нове', filter: 'Нові', className: 'bg-primary-soft text-primary' },
  changed: { label: 'зміна', filter: 'Зміни', className: 'bg-warn-soft text-warn' },
  retired: { label: 'знято', filter: 'Зняті', className: 'bg-destructive-soft text-destructive' },
};

export type Filter = 'all' | BatchRecord['change'];

export const kindName = (kind: BatchRecord['kind']) =>
  CONTENT_KINDS.find((each) => each.kind === kind)?.name ?? kind;

export const recordName = (record: BatchRecord) => (record.label === '' ? record.id : record.label);

/** The records a filter shows. */
export const shownBy = (filter: Filter, all: readonly BatchRecord[]) =>
  filter === 'all' ? all : all.filter((record) => record.change === filter);

/** The Batch window's filters by what the batch did, each with its count; «Зняті» only when it retired something. */
export function RecordFilters({
  records: all,
  filter,
  onChange,
}: {
  records: readonly BatchRecord[];
  filter: Filter;
  onChange: (filter: Filter) => void;
}) {
  const filters: readonly { value: Filter; name: string; count: number }[] = [
    { value: 'all', name: 'Усі', count: all.length },
    ...(['added', 'changed', 'retired'] as const).flatMap((change) => {
      const count = all.filter((record) => record.change === change).length;
      return change === 'retired' && count === 0
        ? []
        : [{ value: change, name: CHANGES[change].filter, count }];
    }),
  ];
  return (
    <div
      role="tablist"
      aria-label="Які записи"
      className="flex w-fit max-w-full flex-wrap rounded-[14px] bg-sunk p-1 text-[13px]"
    >
      {filters.map((each) => (
        <Button
          key={each.value}
          variant="bare"
          type="button"
          role="tab"
          aria-selected={filter === each.value}
          className={cn(
            'flex h-[34px] items-center gap-1.5 rounded-[11px] px-3.5 font-medium',
            filter === each.value && 'bg-surface-solid font-semibold shadow-[0_2px_8px_#1b163014]',
          )}
          onClick={() => {
            onChange(each.value);
          }}
        >
          {each.name}
          <span className="font-mono text-[11px] font-medium text-subtle">{each.count}</span>
        </Button>
      ))}
    </div>
  );
}
