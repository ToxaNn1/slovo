import type { AdminApiOutputs } from '@slovo/contracts/admin-api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';

import { adminApi } from '../../api';
import { cn } from '../../lib/utils';
import { Stack } from '../charts';
import { ConfirmDialog, type PendingWrite } from '../confirm-dialog';
import { recordQuery } from '../content-editor/content-editor';
import { CONTENT_KINDS, categoryOptionsOf } from '../content-editor/kinds';
import { RecordForm, type Written } from '../content-editor/record-form';
import { readableField } from '../content-review/readable';
import { useAdminWrite } from '../admin-write';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { formatMoment } from '../../format';
import { useQueueBatches, useQueueFlags, useQueueReports } from './queries';
import { SkeletonCards } from '../ui/skeleton';

type Batch = AdminApiOutputs['contentQueue']['batches']['batches'][number];
type BatchRecord = AdminApiOutputs['contentQueue']['batchRecords']['records'][number];
type Flag = AdminApiOutputs['contentQueue']['flags']['flags'][number];
type Report = AdminApiOutputs['contentQueue']['reports']['reports'][number];
type Confirm = (write: PendingWrite) => void;

const MISTAKE_TYPES: Readonly<Record<Report['type'], string>> = {
  typo: 'одрук',
  stress: 'наголос',
  definition: 'визначення',
  other: 'інше',
};

const RECORDS = new Intl.PluralRules('uk-UA');
const RECORD_FORMS: Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> = {
  one: 'запис',
  few: 'записи',
};

/** «1 запис», «2 записи», «5 записів». */
const records = (count: number) =>
  `${String(count)} ${RECORD_FORMS[RECORDS.select(count)] ?? 'записів'}`;

const itemClass =
  'flex flex-wrap items-center gap-3 border-t border-foreground/5 px-1 py-3 text-[13px]';

const noticeClass = 'px-1 py-2 text-[13px]';

/** One glass card of the queue: its title, then its rows. */
function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="silk-card flex flex-col rounded-[28px] px-[22px] py-5 max-[760px]:rounded-[22px] max-[760px]:p-4"
    >
      <h2 className="pb-2 font-display text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** The queue at a glance: the batches waiting, and the records they add and change. */
function QueueStats({ batches }: { batches: readonly Batch[] }) {
  const stats = [
    { label: 'Пачок у черзі', value: batches.length },
    { label: 'Нових записів', value: batches.reduce((sum, batch) => sum + batch.added, 0) },
    { label: 'Змін', value: batches.reduce((sum, batch) => sum + batch.changed, 0) },
  ];
  return (
    <ul
      aria-label="Черга коротко"
      className="grid grid-cols-3 gap-4 max-[760px]:grid-cols-[repeat(auto-fit,minmax(140px,1fr))]"
    >
      {stats.map((stat) => (
        <li
          key={stat.label}
          className="silk-card flex flex-col gap-1.5 rounded-[26px] px-5 py-[18px] max-[760px]:rounded-[22px]"
        >
          <span className="text-xs font-medium text-label">{stat.label}</span>
          <span className="font-display text-[32px] leading-none font-bold">
            {stat.value.toLocaleString('uk-UA')}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The Агент who wrote a batch or a flag, tagged as in the design. */
function AgentTag({ author }: { author: string }) {
  return (
    <span className="rounded-[5px] border border-dashed border-agent bg-agent-soft px-1.5 py-px font-mono text-[10.5px] font-semibold text-agent">
      агент · {author}
    </span>
  );
}

/** Черга контенту (ADR 0090): the Агент batches, the open flags and the Mistake Reports. */
export function ContentQueue() {
  const [pending, setPending] = useState<PendingWrite | null>(null);
  const batches = useQueueBatches();
  const flags = useQueueFlags();
  const reports = useQueueReports();
  const loaded =
    batches.data !== undefined && flags.data !== undefined && reports.data !== undefined;
  const empty =
    loaded &&
    batches.data.batches.length === 0 &&
    flags.data.flags.length === 0 &&
    reports.data.reports.length === 0;
  return (
    <section aria-label="Черга контенту" className="flex flex-col gap-4">
      {batches.isError || flags.isError || reports.isError ? (
        <p role="alert" className={cn(noticeClass, 'text-destructive')}>
          Не вдалося завантажити чергу.
        </p>
      ) : null}
      {!loaded && !(batches.isError || flags.isError || reports.isError) ? (
        <SkeletonCards shapes={['list', 'list']} />
      ) : empty ? (
        <p className="silk-card rounded-[28px] p-12 text-center font-display text-lg font-semibold">
          Усе перевірено
        </p>
      ) : (
        <>
          {batches.data !== undefined && batches.data.batches.length > 0 && (
            <QueueStats batches={batches.data.batches} />
          )}
          <Batches batches={batches.data?.batches ?? []} confirm={setPending} />
          <Flags flags={flags.data?.flags ?? []} confirm={setPending} />
          <Reports reports={reports.data?.reports ?? []} confirm={setPending} />
        </>
      )}
      {pending === null ? null : (
        <ConfirmDialog
          title={pending.title}
          confirmLabel={pending.confirm}
          danger={pending.danger}
          onConfirm={async (reason) => {
            await pending.run(reason);
          }}
          onClose={() => {
            setPending(null);
          }}
          refusalText={(error) => (error instanceof PartlyDone ? error.message : String(error))}
        />
      )}
    </section>
  );
}

/** What one action over the ticked batches did. */
type BulkDone =
  | { readonly action: 'review'; readonly count: number }
  | { readonly action: 'rollback'; readonly count: number; readonly skipped: number };

/** A bulk write that failed after some batches went through: its message says how many. */
class PartlyDone extends Error {}

/**
 * One action over many batches: each batch is written in turn with the one
 * reason, a rollback newest first so a later batch never shadows an earlier
 * one, and `onDone` hears of each batch written. A failure after some batches
 * says how many went through. The queue reloads however it ends.
 */
function useBulkWrite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      action,
      batches,
      reason,
      onDone,
    }: {
      action: BulkDone['action'];
      batches: readonly Batch[];
      reason: string;
      onDone: (batchId: string) => void;
    }): Promise<BulkDone> => {
      let count = 0;
      let skipped = 0;
      try {
        for (const batch of action === 'review' ? batches : batches.toReversed()) {
          if (action === 'review') {
            await adminApi.contentQueue.review({ batchId: batch.id, reason });
          } else {
            const output = await adminApi.contentQueue.rollback({ batchId: batch.id, reason });
            skipped += output.skipped.length;
          }
          count += 1;
          onDone(batch.id);
        }
      } catch (error) {
        if (count === 0) throw error;
        const done = action === 'review' ? 'Позначено перевіреними' : 'Відкочено';
        throw new PartlyDone(
          `${done} ${batchesOf(count)} з ${String(batches.length)}; решта не вдалася. Спробуйте ще раз.`,
          { cause: error },
        );
      }
      return action === 'review' ? { action, count } : { action, count, skipped };
    },
    onSettled: () => queryClient.invalidateQueries(),
  });
}

const BATCHES_OF: Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> = {
  one: 'пачку',
  few: 'пачки',
};

/** «1 пачку», «2 пачки», «5 пачок». */
const batchesOf = (count: number) =>
  `${String(count)} ${BATCHES_OF[RECORDS.select(count)] ?? 'пачок'}`;

function BulkNotice({ done }: { done: BulkDone }) {
  if (done.action === 'review') {
    return <>Позначено перевіреними {batchesOf(done.count)}.</>;
  }
  return (
    <>
      Відкочено {batchesOf(done.count)}.{' '}
      {done.skipped === 0 ? null : <span>{records(done.skipped)} пропущено</span>}
    </>
  );
}

/** «Вибрати всі»: ticked when every batch is, half-ticked when some are. */
function SelectAll({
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

function Batches({ batches, confirm }: { batches: readonly Batch[]; confirm: Confirm }) {
  const review = useAdminWrite(adminApi.contentQueue.review);
  const rollback = useAdminWrite(adminApi.contentQueue.rollback);
  const bulk = useBulkWrite();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  // The batch whose window is open: its records, each editable right in the queue.
  const [opened, setOpened] = useState<string>();
  const openBatch = batches.find((batch) => batch.id === opened);
  const name = (batch: Batch) => `${batch.author} ${formatMoment(batch.createdAt)}`;
  const reviewOf = (batch: Batch) => () => {
    confirm({
      title: `Позначити пачку ${name(batch)} перевіреною?`,
      confirm: 'Позначити перевіреною',
      run: async (reason) => {
        await review.mutateAsync({ batchId: batch.id, reason });
        setOpened(undefined);
      },
    });
  };
  const rollbackOf = (batch: Batch) => () => {
    confirm({
      title: `Відкотити пачку ${name(batch)}? Записи, змінені після неї, буде пропущено.`,
      confirm: 'Відкотити пачку',
      danger: true,
      run: async (reason) => {
        await rollback.mutateAsync({ batchId: batch.id, reason });
        setOpened(undefined);
      },
    });
  };
  const chosen = batches.filter((batch) => ticked.has(batch.id));
  const skipped = rollback.data?.skipped.length ?? 0;
  const tick = (id: string) => {
    setTicked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };
  const runBulk = (action: BulkDone['action']) => {
    // What this confirmation still has to write: a retry leaves out the batches done.
    let left = chosen;
    return async (reason: string) => {
      await bulk.mutateAsync({
        action,
        batches: left,
        reason,
        onDone: (batchId) => {
          left = left.filter((batch) => batch.id !== batchId);
          setTicked((current) => new Set([...current].filter((id) => id !== batchId)));
        },
      });
      setTicked(new Set());
    };
  };
  return (
    <Block title="Пачки Агентів">
      {rollback.isSuccess ? (
        <p role="status" className={noticeClass}>
          Пачку відкочено. {skipped === 0 ? null : <span>{records(skipped)} пропущено</span>}
        </p>
      ) : null}
      {bulk.isSuccess ? (
        <p role="status" className={noticeClass}>
          <BulkNotice done={bulk.data} />
        </p>
      ) : null}
      {review.isError || rollback.isError ? (
        <p role="alert" className={cn(noticeClass, 'text-destructive')}>
          Не вдалося. Спробуйте ще раз.
        </p>
      ) : null}
      <div className={cn(itemClass, 'border-t-0 pt-1')}>
        <label className="flex grow items-center gap-2 text-[12.5px] text-subtle">
          <SelectAll
            selected={chosen.length}
            total={batches.length}
            onChange={() => {
              setTicked(
                chosen.length === batches.length
                  ? new Set()
                  : new Set(batches.map((batch) => batch.id)),
              );
            }}
          />
          Вибрано {chosen.length} з {batches.length}
        </label>
        <Button
          size="sm"
          disabled={chosen.length === 0}
          onClick={() => {
            confirm({
              title: `Позначити перевіреними ${batchesOf(chosen.length)}?`,
              confirm: 'Позначити перевіреними',
              run: runBulk('review'),
            });
          }}
        >
          Позначити перевіреними ({chosen.length})
        </Button>
        <Button
          size="sm"
          variant="danger"
          disabled={chosen.length === 0}
          onClick={() => {
            confirm({
              title: `Відкотити ${batchesOf(chosen.length)}? Записи, змінені після пачки, буде пропущено.`,
              confirm: 'Відкотити',
              danger: true,
              run: runBulk('rollback'),
            });
          }}
        >
          Відкотити ({chosen.length})
        </Button>
      </div>
      {/* About six rows show; the rest scroll inside the card under its fixed head. */}
      <ul aria-label="Пачки" className="silk-scroll max-h-[440px] min-h-0">
        {batches.map((batch) => (
          <BatchRow
            key={batch.id}
            batch={batch}
            ticked={ticked.has(batch.id)}
            onTick={() => {
              tick(batch.id);
            }}
            onOpen={() => {
              setOpened(batch.id);
            }}
            onRollback={rollbackOf(batch)}
          />
        ))}
      </ul>
      {openBatch === undefined ? null : (
        <BatchWindow
          batch={openBatch}
          onClose={() => {
            setOpened(undefined);
          }}
          onReview={reviewOf(openBatch)}
          onRollback={rollbackOf(openBatch)}
        />
      )}
    </Block>
  );
}

/**
 * One Агент batch as the design draws it: its Агент and time, its new and
 * changed records, and «Переглянути слова» opening the batch window.
 */
function BatchRow({
  batch,
  ticked,
  onTick,
  onOpen,
  onRollback,
}: {
  batch: Batch;
  ticked: boolean;
  onTick: () => void;
  onOpen: () => void;
  onRollback: () => void;
}) {
  const name = `${batch.author} ${formatMoment(batch.createdAt)}`;
  return (
    <li className="grid grid-cols-[minmax(0,1.4fr)_minmax(200px,1fr)_auto] items-center gap-5 border-t border-foreground/5 px-1 py-4 max-[760px]:grid-cols-1 max-[760px]:gap-3">
      <label className="flex min-w-0 items-center gap-3">
        <input
          type="checkbox"
          aria-label={`Вибрати пачку ${name}`}
          className="size-4 shrink-0 accent-primary"
          checked={ticked}
          onChange={onTick}
        />
        <span className="flex min-w-0 flex-col gap-1.5">
          <span className="truncate font-mono text-base font-semibold">агент · {batch.author}</span>
          <span className="font-mono text-[11px] text-subtle">{formatMoment(batch.createdAt)}</span>
        </span>
      </label>
      <div className="flex flex-col gap-2">
        <div className="flex justify-between text-xs font-medium text-muted-foreground">
          <span>нові {batch.added}</span>
          <span>зміни {batch.changed}</span>
        </div>
        <Stack
          parts={[
            { label: 'нові', value: batch.added, gradient: 'violet' },
            { label: 'зміни', value: batch.changed, gradient: 'peach' },
          ]}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="danger"
          className="h-10 rounded-[13px]"
          aria-label={`Відкотити пачку ${name}`}
          onClick={onRollback}
        >
          Відкотити
        </Button>
        <Button
          size="sm"
          className="h-10 rounded-[13px] px-4"
          aria-label={`Переглянути слова пачки ${name}`}
          onClick={onOpen}
        >
          Переглянути слова
        </Button>
      </div>
    </li>
  );
}

const CHANGES: Readonly<
  Record<BatchRecord['change'], { label: string; filter: string; className: string }>
> = {
  added: { label: 'нове', filter: 'Нові', className: 'bg-primary-soft text-primary' },
  changed: { label: 'зміна', filter: 'Зміни', className: 'bg-warn-soft text-warn' },
  retired: { label: 'знято', filter: 'Зняті', className: 'bg-destructive-soft text-destructive' },
};

type Filter = 'all' | BatchRecord['change'];

const kindName = (kind: BatchRecord['kind']) =>
  CONTENT_KINDS.find((each) => each.kind === kind)?.name ?? kind;

const recordName = (record: BatchRecord) => (record.label === '' ? record.id : record.label);

/**
 * The batch window: the records one batch wrote, filtered by what it did to
 * them, and the one picked open in its editor right here, so a fix needs no
 * trip to Записи. Its foot rolls the batch back or marks it reviewed.
 */
function BatchWindow({
  batch,
  onClose,
  onReview,
  onRollback,
}: {
  batch: Batch;
  onClose: () => void;
  onReview: () => void;
  onRollback: () => void;
}) {
  const titleId = useId();
  const written = useQuery({
    queryKey: ['contentQueue', 'batchRecords', batch.id],
    queryFn: () => adminApi.contentQueue.batchRecords({ batchId: batch.id }),
    retry: false,
  });
  const [filter, setFilter] = useState<Filter>('all');
  const [picked, setPicked] = useState<{ kind: BatchRecord['kind']; id: string }>();
  const all = written.data?.records ?? [];
  const shown = filter === 'all' ? all : all.filter((record) => record.change === filter);
  const current =
    all.find((record) => record.kind === picked?.kind && record.id === picked.id) ?? shown[0];
  const filters: readonly { value: Filter; name: string; count: number }[] = [
    { value: 'all', name: 'Усі', count: all.length },
    ...(['added', 'changed', 'retired'] as const).flatMap((change) => {
      const count = all.filter((record) => record.change === change).length;
      // «Зняті» shows only when the batch retired something.
      return change === 'retired' && count === 0
        ? []
        : [{ value: change, name: CHANGES[change].filter, count }];
    }),
  ];
  const name = `${batch.author} ${formatMoment(batch.createdAt)}`;
  return (
    <Dialog
      aria-labelledby={titleId}
      className="h-[min(760px,calc(100dvh-2rem))] max-w-[1100px] overflow-hidden p-0"
      onClose={onClose}
    >
      <header className="flex flex-col gap-3.5 border-b border-foreground/5 px-6 pt-[22px] pb-3.5 max-[760px]:px-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id={titleId} className="truncate font-mono text-[22px] font-bold">
              агент · {batch.author}
            </h2>
            <span className="text-[13px] text-muted-foreground">
              {formatMoment(batch.createdAt)} · нові {batch.added} · зміни {batch.changed}
            </span>
          </div>
          <Button
            variant="bare"
            type="button"
            className="h-10 shrink-0 rounded-[14px] bg-sunk px-[18px] text-sm font-semibold hover:bg-row"
            onClick={onClose}
          >
            Закрити
          </Button>
        </div>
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
                filter === each.value &&
                  'bg-surface-solid font-semibold shadow-[0_2px_8px_#1b163014]',
              )}
              onClick={() => {
                setFilter(each.value);
              }}
            >
              {each.name}
              <span className="font-mono text-[11px] font-medium text-subtle">{each.count}</span>
            </Button>
          ))}
        </div>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] max-[760px]:block max-[760px]:overflow-y-auto">
        <div className="silk-scroll min-h-0 overflow-y-auto border-r border-foreground/5 px-3 py-2.5 max-[760px]:max-h-[38dvh] max-[760px]:border-r-0 max-[760px]:border-b">
          {written.isError ? (
            <p role="alert" className={cn(noticeClass, 'text-destructive')}>
              Не вдалося завантажити записи пачки.
            </p>
          ) : written.data === undefined ? (
            <p className={cn(noticeClass, 'text-muted-foreground')}>Завантаження…</p>
          ) : all.length === 0 ? (
            <p className={cn(noticeClass, 'text-muted-foreground')}>
              Пачка не змінила жодного запису.
            </p>
          ) : (
            <ul aria-label={`Записи пачки ${name}`} className="flex flex-col gap-1">
              {shown.map((record) => {
                const change = CHANGES[record.change];
                const open = record === current;
                return (
                  <li key={`${record.kind} ${record.id}`}>
                    <Button
                      variant="bare"
                      type="button"
                      aria-current={open}
                      className={cn(
                        'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 rounded-[14px] px-3 py-2.5 text-left hover:bg-row',
                        open && 'bg-primary-soft hover:bg-primary-soft',
                      )}
                      onClick={() => {
                        setPicked({ kind: record.kind, id: record.id });
                      }}
                    >
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span
                          className={cn(
                            'truncate text-sm font-semibold',
                            record.change === 'retired' && 'line-through',
                          )}
                        >
                          {recordName(record)}
                        </span>
                        <span className="truncate text-xs text-subtle">
                          {kindName(record.kind)}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'rounded-full px-[9px] py-[3px] text-[11px] font-semibold',
                          change.className,
                        )}
                      >
                        {change.label}
                      </span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="silk-scroll flex min-h-0 flex-col gap-3.5 overflow-y-auto px-6 py-[22px] max-[760px]:overflow-visible max-[760px]:px-4">
          {current === undefined ? (
            written.data === undefined || all.length === 0 ? null : (
              <p className="text-sm text-muted-foreground">Оберіть запис у списку.</p>
            )
          ) : (
            <BatchRecordEditor
              key={`${current.kind} ${current.id}`}
              editionId={batch.editionId}
              record={current}
            />
          )}
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2.5 border-t border-foreground/5 px-6 py-3.5 max-[760px]:px-4">
        <span className="text-xs text-subtle max-[760px]:hidden">
          {written.data === undefined ? '' : `${records(all.length)} у пачці`}
        </span>
        <div className="flex flex-wrap gap-2 max-[760px]:grid max-[760px]:w-full">
          <Button variant="danger" className="h-[42px] rounded-[14px] px-4" onClick={onRollback}>
            Відкотити пачку
          </Button>
          <Button className="h-[42px] rounded-[14px] px-[18px]" onClick={onReview}>
            Позначити перевіреною
          </Button>
        </div>
      </footer>
    </Dialog>
  );
}

/** One record of a batch open in the record editor of Записи; a save publishes as there. */
function BatchRecordEditor({ editionId, record }: { editionId: string; record: BatchRecord }) {
  const queryClient = useQueryClient();
  const editor = CONTENT_KINDS.find((each) => each.kind === record.kind);
  const read = useQuery({ ...recordQuery(editionId, record.kind, record.id), retry: false });
  const [written, setWritten] = useState<Written>();
  const change = CHANGES[record.change];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="font-display text-[28px] font-bold break-words">{recordName(record)}</h3>
        <span className={cn('rounded-full px-[11px] py-1 text-xs font-semibold', change.className)}>
          {change.label}
        </span>
      </div>
      {read.data !== undefined && (
        <span className="text-[13px] text-muted-foreground">
          {kindName(record.kind)} ·{' '}
          {read.data.retired
            ? 'виведено з ужитку'
            : `опубліковано, версія ${String(read.data.recordVersion)}`}
        </span>
      )}
      {written !== undefined && (
        <p role="status" className="text-sm">
          {`Опубліковано, версія контенту ${String(written.contentVersion)}`}
        </p>
      )}
      {read.isError || editor === undefined ? (
        <p role="alert" className="text-sm text-destructive">
          Не вдалося відкрити запис.
        </p>
      ) : read.data === undefined ? (
        <p className="text-sm text-muted-foreground">Завантаження…</p>
      ) : (
        <RecordForm
          editionId={editionId}
          editor={editor}
          fields={read.data.fields}
          record={{ at: 'edit', id: record.id, recordVersion: read.data.recordVersion }}
          appeared={read.data.appeared}
          onWritten={(next) => {
            setWritten(next);
            void queryClient.invalidateQueries({ queryKey: ['content'] });
            void queryClient.invalidateQueries({ queryKey: ['contentQueue'] });
          }}
        />
      )}
    </>
  );
}

function Flags({ flags, confirm }: { flags: readonly Flag[]; confirm: Confirm }) {
  const resolve = useAdminWrite(adminApi.contentQueue.resolveFlag);
  const decide = (flag: Flag, decision: 'accept' | 'reject', label: string) => () => {
    confirm({
      title: `${label} прапорець на ${flag.recordId}?`,
      confirm: label,
      run: (reason) => resolve.mutateAsync({ id: flag.id, decision, reason }),
    });
  };
  return (
    <Block title="Прапорці">
      {resolve.isError ? (
        <p role="alert" className={cn(noticeClass, 'text-destructive')}>
          Не вдалося. Спробуйте ще раз.
        </p>
      ) : null}
      <ul aria-label="Відкриті прапорці">
        {flags.map((flag) => (
          <li key={flag.id} className={itemClass}>
            <strong className="w-[150px] font-semibold">{flag.recordId}</strong>
            <span className="flex min-w-[200px] grow flex-col gap-0.5">
              <span className="text-muted-foreground">{flag.explanation}</span>
              <span className="flex flex-wrap items-center gap-2 text-xs text-subtle">
                <AgentTag author={flag.author} />
                {formatMoment(flag.at)}
              </span>
            </span>
            <Button size="sm" onClick={decide(flag, 'accept', 'Прийняти')}>
              Прийняти
            </Button>
            <Button size="sm" variant="secondary" onClick={decide(flag, 'reject', 'Відхилити')}>
              Відхилити
            </Button>
          </li>
        ))}
      </ul>
    </Block>
  );
}

function Reports({ reports, confirm }: { reports: readonly Report[]; confirm: Confirm }) {
  const resolve = useAdminWrite(adminApi.contentQueue.resolveReport);
  return (
    <Block title="Помилки в записах">
      {resolve.isError ? (
        <p role="alert" className={cn(noticeClass, 'text-destructive')}>
          Не вдалося. Спробуйте ще раз.
        </p>
      ) : null}
      <ul aria-label="Звіти">
        {reports.map((report) => (
          <ReportRow
            key={report.id}
            report={report}
            resolve={() => {
              confirm({
                title: `Позначити помилку в ${report.entryId} вирішеною? Звіт буде видалено.`,
                confirm: 'Вирішено',
                run: (reason) => resolve.mutateAsync({ id: report.id, reason }),
              });
            }}
          />
        ))}
      </ul>
    </Block>
  );
}

/**
 * One Mistake Report: what the reader said, who sent it (the email of a
 * signed-in reader, to thank them) and, opened, the whole Entry it names as
 * the content database keeps it now.
 */
function ReportRow({ report, resolve }: { report: Report; resolve: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-t border-border">
      <div className={cn(itemClass, 'border-t-0')}>
        <strong className="w-[150px] font-semibold">{report.entryId}</strong>
        <span className="flex min-w-[200px] grow flex-col gap-0.5">
          <span>{report.comment}</span>
          <span className="text-xs text-subtle">
            {MISTAKE_TYPES[report.type]} · {formatMoment(report.receivedAt)} · версія застосунку{' '}
            {report.appVersion} · версія контенту {report.contentVersion} ·{' '}
            {report.accountEmail === null ? (
              'анонімно'
            ) : (
              <a className="underline" href={`mailto:${report.accountEmail}`}>
                {report.accountEmail}
              </a>
            )}
          </span>
        </span>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={open}
          aria-label={`${open ? 'Сховати' : 'Показати'} запис ${report.entryId}`}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {open ? 'Сховати запис' : 'Показати запис'}
        </Button>
        <Button size="sm" variant="secondary" onClick={resolve}>
          Вирішено
        </Button>
      </div>
      {open ? <ReportedEntry report={report} /> : null}
    </li>
  );
}

/** The Entry a report names, every field the content database keeps of it, as «Перегляд» reads them. */
function ReportedEntry({ report }: { report: Report }) {
  const card = useQuery({
    queryKey: ['edition-card', report.editionId],
    queryFn: () => adminApi.editionCard({ editionId: report.editionId }),
  });
  const { entry } = report;
  if (entry === null) {
    return (
      <p className={cn(noticeClass, 'text-muted-foreground')}>Запису з таким id у виданні немає.</p>
    );
  }
  const categories = categoryOptionsOf(card.data);
  const fields = CONTENT_KINDS.find((editor) => editor.kind === entry.kind)?.fields ?? [];
  return (
    <article
      aria-label={`Запис ${report.entryId}`}
      className="mx-[18px] mb-3 flex flex-col gap-2 rounded-xl bg-sunk p-4"
    >
      {entry.retired ? <p className="text-xs text-destructive">Знято з використання</p> : null}
      <dl className="grid grid-cols-[minmax(120px,max-content)_1fr] gap-x-5 gap-y-2 text-[13px]">
        {fields.map((field) => {
          const text = readableField(field, entry.fields, categories);
          if (text === undefined) return null;
          return (
            <div key={field.name} className="contents">
              <dt className="text-muted-foreground">{field.label}</dt>
              <dd className="whitespace-pre-wrap">{text}</dd>
            </div>
          );
        })}
      </dl>
    </article>
  );
}
