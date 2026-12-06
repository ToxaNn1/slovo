import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { adminApi } from '../../api';
import { formatMoment } from '../../format';
import { cn } from '../../lib/utils';
import { Stack } from '../charts';
import { CONTENT_KINDS, categoryOptionsOf, type EditorField } from '../content-editor/kinds';
import { RecordForm } from '../content-editor/record-form';
import { readableField } from '../content-review/readable';
import { useAdminWrite } from '../admin-write';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import {
  type Batch,
  type BatchRecord,
  batchesOf,
  CHANGES,
  type Confirm,
  type Filter,
  kindName,
  noticeClass,
  PartlyDone,
  RecordFilters,
  recordName,
  records,
  SelectAll,
  shownBy,
} from './batch-parts';

/** A Draft by its record, as the ticks and the publish name it. */
const keyOf = (record: Pick<BatchRecord, 'kind' | 'id'>) => `${record.kind} ${record.id}`;

/** The fields that make a Word's grammar line, in the order it reads them. */
const GRAMMAR = ['partOfSpeech', 'gender', 'aspect'];

const RETURN_TEXT = 'Усі записи пачки повернуться Агенту.';

const PUBLISH_TEXT = 'Вибрані записи зʼявляться в застосунку одразу. Невибрані повернуться Агенту.';

/** What one action over the ticked held Batches did. */
interface HeldBulkDone {
  readonly action: 'publish' | 'reject';
  readonly batches: number;
  readonly records: number;
  readonly skipped: number;
}

/**
 * One action over many held Batches, each written in turn with the one
 * reason: «publish» publishes every Draft of a Batch, «reject» returns them
 * all. `onDone` hears of each Batch written; a failure after some says how
 * many went through. The queue reloads however it ends.
 */
function useHeldBulk() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      action,
      batches,
      reason,
      onDone,
    }: {
      action: HeldBulkDone['action'];
      batches: readonly Batch[];
      reason: string;
      onDone: (batchId: string) => void;
    }): Promise<HeldBulkDone> => {
      let count = 0;
      let written = 0;
      let skipped = 0;
      try {
        for (const batch of batches) {
          if (action === 'publish') {
            const { records: drafts } = await adminApi.contentQueue.batchRecords({
              batchId: batch.id,
            });
            const output = await adminApi.contentQueue.publishBatch({
              batchId: batch.id,
              records: drafts.map(({ kind, id }) => ({ kind, id })),
              reason,
            });
            written += output.published.length;
            skipped += output.skipped.length;
          } else {
            const output = await adminApi.contentQueue.rejectBatch({ batchId: batch.id, reason });
            written += output.returned.length;
          }
          count += 1;
          onDone(batch.id);
        }
      } catch (error) {
        if (count === 0) throw error;
        const done = action === 'publish' ? 'Опубліковано' : 'Відхилено';
        throw new PartlyDone(
          `${done} ${batchesOf(count)} з ${String(batches.length)}; решта не вдалася. Спробуйте ще раз.`,
          { cause: error },
        );
      }
      return { action, batches: count, records: written, skipped };
    },
    onSettled: () => queryClient.invalidateQueries(),
  });
}

/** What a bulk action over held Batches did, in one line. */
const bulkText = (done: HeldBulkDone) =>
  done.action === 'publish'
    ? [
        `Опубліковано ${batchesOf(done.batches)}: ${records(done.records)}.`,
        done.skipped === 0 ? undefined : `Пропущено ${records(done.skipped)}.`,
      ]
        .filter((part) => part !== undefined)
        .join(' ')
    : `Відхилено ${batchesOf(done.batches)}: ${records(done.records)} повернуто Агенту.`;

/**
 * The Агент Batches held for the owner (ADR 0220), each its own card: a
 * Batch window publishes the ticked Drafts and returns the rest, «Відхилити»
 * returns them all. Ticked cards are published or rejected whole at once.
 */
export function HeldBatches({ batches, confirm }: { batches: readonly Batch[]; confirm: Confirm }) {
  const reject = useAdminWrite(adminApi.contentQueue.rejectBatch);
  const bulk = useHeldBulk();
  const [opened, setOpened] = useState<string>();
  const [done, setDone] = useState<string>();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const open = batches.find((batch) => batch.id === opened);
  const chosen = batches.filter((batch) => ticked.has(batch.id));
  const rejectRun = (batch: Batch) => async (reason: string) => {
    const output = await reject.mutateAsync({ batchId: batch.id, reason });
    setOpened(undefined);
    setDone(`Пачку відхилено: ${records(output.returned.length)} повернуто Агенту.`);
  };
  const rejectOf = (batch: Batch) => () => {
    confirm({
      title: 'Відхилити пачку?',
      text: RETURN_TEXT,
      confirm: 'Відхилити',
      danger: true,
      run: rejectRun(batch),
    });
  };
  const tick = (id: string) => {
    setTicked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };
  const runBulk = (action: HeldBulkDone['action']) => {
    // What this confirmation still has to write: a retry leaves out the Batches done.
    let left = chosen;
    return async (reason: string) => {
      const output = await bulk.mutateAsync({
        action,
        batches: left,
        reason,
        onDone: (batchId) => {
          left = left.filter((batch) => batch.id !== batchId);
          setTicked((current) => new Set([...current].filter((id) => id !== batchId)));
        },
      });
      setTicked(new Set());
      setDone(bulkText(output));
    };
  };
  if (batches.length === 0 && done === undefined) return null;
  return (
    <>
      {done === undefined ? null : (
        <p role="status" className={cn(noticeClass, 'silk-card rounded-[22px] px-5 py-3')}>
          {done}
        </p>
      )}
      {batches.length < 2 ? null : (
        <div
          aria-label="Дії з вибраними пачками"
          role="group"
          className="silk-card flex flex-wrap items-center gap-3 rounded-[22px] px-5 py-3"
        >
          <label className="flex grow items-center gap-2 text-[13px] text-muted-foreground">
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
            {`Вибрано ${String(chosen.length)} з ${String(batches.length)}`}
          </label>
          <Button
            size="sm"
            variant="danger"
            className="h-10 rounded-[13px]"
            disabled={chosen.length === 0}
            onClick={() => {
              confirm({
                title: `Відхилити ${batchesOf(chosen.length)}?`,
                text: 'Усі записи вибраних пачок повернуться Агенту.',
                confirm: 'Відхилити',
                danger: true,
                run: runBulk('reject'),
              });
            }}
          >
            {`Відхилити вибрані · ${String(chosen.length)}`}
          </Button>
          <Button
            size="sm"
            className="h-10 rounded-[13px] px-4"
            disabled={chosen.length === 0}
            onClick={() => {
              confirm({
                title: `Опублікувати ${batchesOf(chosen.length)}?`,
                text: 'Усі записи вибраних пачок зʼявляться в застосунку одразу.',
                confirm: 'Опублікувати',
                run: runBulk('publish'),
              });
            }}
          >
            {`Опублікувати вибрані · ${String(chosen.length)}`}
          </Button>
        </div>
      )}
      <ul aria-label="Пачки на розгляді" className="flex flex-col gap-4">
        {batches.map((batch) => (
          <li key={batch.id}>
            <HeldCard
              batch={batch}
              ticked={ticked.has(batch.id)}
              onTick={() => {
                tick(batch.id);
              }}
              onOpen={() => {
                setOpened(batch.id);
              }}
              onReject={rejectOf(batch)}
            />
          </li>
        ))}
      </ul>
      {open === undefined ? null : (
        <HeldWindow
          batch={open}
          confirm={confirm}
          onClose={() => {
            setOpened(undefined);
          }}
          onReject={rejectRun(open)}
          onPublished={(text) => {
            setOpened(undefined);
            setDone(text);
          }}
        />
      )}
    </>
  );
}

/** «понад поріг» (amber) over the alert limit of ADR 0090, else «готова» (green). */
function LimitTag({ overLimit }: { overLimit: boolean }) {
  return (
    <span
      className={cn(
        'rounded-full px-[9px] py-[3px] text-[11px] font-semibold',
        overLimit ? 'bg-warn-soft text-warn' : 'bg-ok-soft text-ok',
      )}
    >
      {overLimit ? 'понад поріг' : 'готова'}
    </span>
  );
}

/** One held Batch as the board draws it: its Агент, tag, description, date, new and changed records. */
function HeldCard({
  batch,
  ticked,
  onTick,
  onOpen,
  onReject,
}: {
  batch: Batch;
  ticked: boolean;
  onTick: () => void;
  onOpen: () => void;
  onReject: () => void;
}) {
  const name = `агент · ${batch.author}`;
  return (
    <article
      aria-label={`Пачка ${name}`}
      className="silk-card grid grid-cols-[minmax(0,1.4fr)_minmax(200px,1fr)_auto] items-center gap-5 rounded-[28px] px-[22px] py-5 max-[760px]:grid-cols-1 max-[760px]:gap-3 max-[760px]:rounded-[22px] max-[760px]:p-4"
    >
      <div className="flex min-w-0 items-start gap-3">
        <input
          type="checkbox"
          aria-label={`Вибрати пачку ${batch.description ?? name}`}
          className="mt-1.5 size-4 shrink-0 accent-primary"
          checked={ticked}
          onChange={onTick}
        />
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate font-mono text-base font-semibold">{name}</h2>
            <LimitTag overLimit={batch.overLimit} />
          </div>
          {batch.description === null ? null : (
            <p className="text-[13px] text-muted-foreground">{batch.description}</p>
          )}
          <span className="font-mono text-[11px] text-subtle">{formatMoment(batch.createdAt)}</span>
        </div>
      </div>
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
        <Button size="sm" variant="danger" className="h-10 rounded-[13px]" onClick={onReject}>
          Відхилити
        </Button>
        <Button size="sm" className="h-10 rounded-[13px] px-4" onClick={onOpen}>
          Переглянути слова
        </Button>
      </div>
    </article>
  );
}

/**
 * The Batch window of a held Batch: its Drafts, every one ticked at first,
 * one read in the right pane and editable there; the foot publishes the
 * ticked ones and returns the rest, or returns them all.
 */
function HeldWindow({
  batch,
  confirm,
  onClose,
  onReject,
  onPublished,
}: {
  batch: Batch;
  confirm: Confirm;
  onClose: () => void;
  onReject: (reason: string) => Promise<void>;
  onPublished: (text: string) => void;
}) {
  const titleId = useId();
  const publish = useAdminWrite(adminApi.contentQueue.publishBatch);
  const written = useQuery({
    queryKey: ['contentQueue', 'batchRecords', batch.id],
    queryFn: () => adminApi.contentQueue.batchRecords({ batchId: batch.id }),
    retry: false,
  });
  const [filter, setFilter] = useState<Filter>('all');
  const [picked, setPicked] = useState<string>();
  // Every Draft is ticked until the owner unticks it.
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const all = written.data?.records ?? [];
  const shown = shownBy(filter, all);
  const current = all.find((record) => keyOf(record) === picked) ?? shown[0];
  const ticked = all.filter((record) => !unticked.has(keyOf(record)));
  const toggle = (key: string) => {
    setUnticked((previous) => {
      const next = new Set(previous);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  };
  const everyTicked = ticked.length === all.length;
  const publishTicked = () => {
    const chosen = ticked;
    confirm({
      title: `Опублікувати ${records(chosen.length)}?`,
      text: PUBLISH_TEXT,
      confirm: 'Опублікувати',
      run: async (reason) => {
        const output = await publish.mutateAsync({
          batchId: batch.id,
          records: chosen.map(({ kind, id }) => ({ kind, id })),
          reason,
        });
        const label = (id: string) => {
          const record = all.find((each) => each.id === id);
          return record === undefined ? id : recordName(record);
        };
        onPublished(
          [
            `Опубліковано ${records(output.published.length)}.`,
            output.skipped.length === 0
              ? undefined
              : `Пропущено: ${output.skipped.map(label).join(', ')}.`,
            output.returned.length === 0
              ? undefined
              : `Повернуто Агенту: ${records(output.returned.length)}.`,
          ]
            .filter((part) => part !== undefined)
            .join(' '),
        );
      },
    });
  };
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
              {[batch.description, formatMoment(batch.createdAt)]
                .filter((part) => part !== null)
                .join(' · ')}
            </span>
          </div>
          <Button
            variant="bare"
            type="button"
            className="h-10 shrink-0 rounded-[14px] bg-sunk px-[18px] text-sm font-semibold outline-none hover:bg-row"
            onClick={onClose}
          >
            Закрити
          </Button>
        </div>
        <RecordFilters records={all} filter={filter} onChange={setFilter} />
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <span className="text-muted-foreground">{`Вибрано ${String(ticked.length)} з ${String(all.length)}`}</span>
          <Button
            size="sm"
            variant="secondary"
            disabled={all.length === 0}
            onClick={() => {
              setUnticked(everyTicked ? new Set(all.map(keyOf)) : new Set());
            }}
          >
            {everyTicked ? 'Зняти всі' : 'Вибрати всі'}
          </Button>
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
          ) : (
            <ul aria-label={`Записи пачки ${batch.author}`} className="flex flex-col gap-1">
              {shown.map((record) => {
                const key = keyOf(record);
                const change = CHANGES[record.change];
                const open = record === current;
                return (
                  <li
                    key={key}
                    className={cn(
                      'flex items-center gap-2.5 rounded-[14px] pl-3 hover:bg-row',
                      open && 'bg-primary-soft hover:bg-primary-soft',
                    )}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Публікувати ${recordName(record)}`}
                      className="size-4 shrink-0 accent-primary"
                      checked={!unticked.has(key)}
                      onChange={() => {
                        toggle(key);
                      }}
                    />
                    <Button
                      variant="bare"
                      type="button"
                      aria-current={open}
                      className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 py-2.5 pr-3 text-left"
                      onClick={() => {
                        setPicked(key);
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
                        <span className="truncate text-xs text-subtle">{record.line}</span>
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
          {current === undefined ? null : (
            <DraftPane
              key={keyOf(current)}
              batch={batch}
              record={current}
              ticked={!unticked.has(keyOf(current))}
              onToggle={() => {
                toggle(keyOf(current));
              }}
            />
          )}
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2.5 border-t border-foreground/5 px-6 py-3.5 max-[760px]:px-4">
        <span className="text-xs text-subtle">
          {`Показано ${String(shown.length)} з ${String(all.length)} записів пачки`}
        </span>
        <div className="flex flex-wrap gap-2 max-[760px]:grid max-[760px]:w-full">
          <Button
            variant="danger"
            className="h-[42px] rounded-[14px] px-4"
            onClick={() => {
              confirm({
                title: 'Відхилити всю пачку?',
                text: RETURN_TEXT,
                confirm: 'Відхилити все',
                danger: true,
                run: onReject,
              });
            }}
          >
            Відхилити все
          </Button>
          <Button
            className="h-[42px] rounded-[14px] px-[18px]"
            disabled={ticked.length === 0}
            onClick={publishTicked}
          >
            {`Опублікувати вибрані · ${String(ticked.length)}`}
          </Button>
        </div>
      </footer>
    </Dialog>
  );
}

/**
 * The right pane: a Draft read first (its word with the stressed letter
 * marked, its grammar, its fields, a changed one with the live value struck
 * out before the Draft's), «Редагувати» opening it in the record form.
 */
function DraftPane({
  batch,
  record,
  ticked,
  onToggle,
}: {
  batch: Batch;
  record: BatchRecord;
  ticked: boolean;
  onToggle: () => void;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const editor = CONTENT_KINDS.find((each) => each.kind === record.kind);
  const card = useQuery({
    queryKey: ['edition-card', batch.editionId],
    queryFn: () => adminApi.editionCard({ editionId: batch.editionId }),
  });
  const categories = categoryOptionsOf(card.data);
  const change = CHANGES[record.change];
  const fields = editor?.fields ?? [];
  const stress = fields.find((field) => field.control.type === 'stress');
  const stressOf = stress?.control.type === 'stress' ? stress.control.of : undefined;
  const stressText =
    stress === undefined ? undefined : readableField(stress, record.fields, categories);
  const grammar = GRAMMAR.flatMap((name) => {
    const field = fields.find((each) => each.name === name);
    const text = field === undefined ? undefined : readableField(field, record.fields, categories);
    return text === undefined ? [] : [text];
  });
  const shownFields = fields.filter(
    (field) => field !== stress && field.name !== stressOf && !GRAMMAR.includes(field.name),
  );
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="font-display text-[28px] font-bold break-words">
          <StressedLabel record={record} of={stressOf} />
        </h3>
        <span className={cn('rounded-full px-[11px] py-1 text-xs font-semibold', change.className)}>
          {change.label}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
        <span>{kindName(record.kind)}</span>
        {stressText === undefined ? null : (
          <span className="rounded-full bg-primary-soft px-[9px] py-[3px] text-xs font-semibold text-primary">
            {`Наголос: ${stressText}`}
          </span>
        )}
        {grammar.length === 0 ? null : <span>{grammar.join(' · ')}</span>}
      </div>
      {saved ? (
        <p role="status" className="text-sm">
          Чернетку збережено
        </p>
      ) : null}
      {editing && editor !== undefined ? (
        <RecordForm
          editionId={batch.editionId}
          editor={editor}
          fields={record.fields}
          record={{
            at: 'draft',
            batchId: batch.id,
            id: record.id,
            onSaved: () => {
              setEditing(false);
              setSaved(true);
              void queryClient.invalidateQueries({
                queryKey: ['contentQueue', 'batchRecords', batch.id],
              });
            },
            onCancel: () => {
              setEditing(false);
            },
          }}
        />
      ) : (
        <>
          <dl className="grid grid-cols-[minmax(120px,max-content)_1fr] gap-x-5 gap-y-2 text-[13px]">
            {shownFields.map((field) => (
              <DraftField key={field.name} field={field} record={record} categories={categories} />
            ))}
          </dl>
          <div className="flex flex-wrap gap-2.5">
            {record.change === 'retired' || editor === undefined ? null : (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setSaved(false);
                  setEditing(true);
                }}
              >
                Редагувати
              </Button>
            )}
            <Button type="button" variant={ticked ? 'ghost' : 'secondary'} onClick={onToggle}>
              {ticked ? 'Не публікувати цей запис' : 'Включити в публікацію'}
            </Button>
          </div>
        </>
      )}
    </>
  );
}

/** The record's label with its stressed letters coloured and underlined. */
function StressedLabel({ record, of }: { record: BatchRecord; of: string | undefined }) {
  const name = recordName(record);
  const stress = record.fields['stress'];
  if (of === undefined || record.fields[of] !== name || !Array.isArray(stress)) return name;
  return Array.from(name).map((letter, at) =>
    stress.includes(at) ? (
      <u key={at} className="text-primary decoration-2 underline-offset-4">
        {letter}
      </u>
    ) : (
      letter
    ),
  );
}

/** One field of a Draft as text; a changed one the live value struck out on pink, then the Draft's on green. */
function DraftField({
  field,
  record,
  categories,
}: {
  field: EditorField;
  record: BatchRecord;
  categories: ReturnType<typeof categoryOptionsOf>;
}) {
  const now = readableField(field, record.fields, categories);
  const before = record.before === null ? now : readableField(field, record.before, categories);
  if (now === undefined && before === undefined) return null;
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{field.label}</dt>
      {before === now ? (
        <dd className="whitespace-pre-wrap">{now}</dd>
      ) : (
        <dd className="flex flex-col items-start gap-1 whitespace-pre-wrap">
          {before === undefined ? null : (
            <del className="rounded-[6px] bg-destructive-soft px-1.5 text-destructive">
              {before}
            </del>
          )}
          {now === undefined ? null : (
            <ins className="rounded-[6px] bg-ok-soft px-1.5 text-ok no-underline">{now}</ins>
          )}
        </dd>
      )}
    </div>
  );
}
