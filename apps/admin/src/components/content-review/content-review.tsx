import { adminApiContract } from '@slovo/contracts/admin-api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { adminApi } from '../../api';
import { KindTabs } from '../content-editor/kind-tabs';
import { refusalOf } from '../../refusal';
import { refusalText } from '../../session';
import { ConfirmDialog } from '../confirm-dialog';
import { CONTENT_KINDS, categoryOptionsOf, type KindEditor } from '../content-editor/kinds';
import { RecordForm } from '../content-editor/record-form';
import { Button } from '../ui/button';
import { readableField } from './readable';
import { Input } from '../ui/input';
import { Loading, Skeleton, SkeletonBody } from '../ui/skeleton';

interface Reviewed {
  readonly id: string;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly recordVersion: number;
}

/** What the card shows under it: the three keys, the retire reason, or the record form in its place. */
type Mode = 'keys' | 'retire' | 'edit';

/**
 * A record shown here, so «Назад» can show it again: one passed by with «Далі»
 * still waits for an answer; a retired one can be brought back into use.
 */
type Step =
  | { readonly id: string; readonly outcome: 'skipped' }
  | { readonly id: string; readonly outcome: 'checked' }
  | { readonly id: string; readonly outcome: 'retired' };

const RESTORE_REASON = 'Повернуто з перегляду';

/**
 * «Перегляд»: per kind, the records no Admin user has checked since their last
 * change, one at a time as a card to read. «Так» (key 1) checks it,
 * «Ні» (key 2) retires it with an optional reason, «Редагувати» (key 3) opens
 * the record form, whose save checks it at its new version; each shows the next.
 * «Далі» (key 4 or →) shows the next with no answer, the record left unchecked.
 * «Назад» (←) shows the records shown here again, newest first: one passed by
 * to answer now, a reviewed one to edit or to bring back into use.
 * «Позначити перевіреними всі (N)» checks every unchecked one of the kind at
 * one confirmation with a reason.
 */
export function ContentReview({ editionId }: { readonly editionId: string }) {
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<KindEditor>(CONTENT_KINDS[0] ?? never());
  const [mode, setMode] = useState<Mode>('keys');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [history, setHistory] = useState<readonly Step[]>([]);
  /** The place in `history` shown again, or none while the queue is shown. */
  const [back, setBack] = useState<number>();
  const [checkingAll, setCheckingAll] = useState(false);
  const kind = editor.kind;
  /** The records of the queue passed by with «Далі»: they lead it, so the one shown comes after them. */
  const skipped = history.filter((each) => each.outcome === 'skipped').length;
  const unchecked = useQuery({
    queryKey: ['content', 'unchecked', editionId, kind, skipped],
    queryFn: () => adminApi.content.unchecked({ editionId, kind, skip: skipped }),
  });
  const card = useQuery({
    queryKey: ['edition-card', editionId],
    queryFn: () => adminApi.editionCard({ editionId }),
  });
  const categories = categoryOptionsOf(card.data);
  const step = back === undefined ? undefined : history[back];
  const earlier = useQuery({
    queryKey: ['content', 'record', editionId, kind, step?.id],
    queryFn: () => adminApi.content.record({ editionId, kind, id: step?.id ?? '' }),
    enabled: step !== undefined,
  });
  const record: Reviewed | undefined =
    step === undefined ? unchecked.data?.record : earlier.data && { id: step.id, ...earlier.data };
  /** Whether the record shown waits for «Так», «Ні» or «Редагувати». */
  const unanswered = step === undefined || step.outcome === 'skipped';
  const total = unchecked.data?.total ?? 0;
  const lastInQueue = step === undefined && total - skipped <= 1;

  /** Runs one write, then shows the next record of the queue, or the reviewed one again. */
  const write = async (run: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await run();
      setMode('keys');
      setReason('');
    } catch (refusal) {
      setError(refusalText(refusal));
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: ['content'] });
    }
  };
  /** Answers the record shown, of the queue or passed by, and shows the queue's next one. */
  const act = (run: (shown: Reviewed) => Promise<Step>) =>
    write(async () => {
      if (record === undefined || !unanswered) return;
      const reviewed = await run(record);
      setHistory((steps) =>
        back === undefined
          ? [...steps, reviewed]
          : steps.map((each, at) => (at === back ? reviewed : each)),
      );
      setBack(undefined);
    });

  const check = async (shown: Reviewed, recordVersion = shown.recordVersion): Promise<Step> => {
    await adminApi.content.check({ editionId, kind, id: shown.id, recordVersion });
    return { id: shown.id, outcome: 'checked' };
  };

  const retire = async (shown: Reviewed): Promise<Step> => {
    const { batchId } = await adminApi.content.openBatch({ editionId });
    const typed = reason.trim();
    await adminApi.content.retire({
      editionId,
      kind,
      id: shown.id,
      batchId,
      recordVersion: shown.recordVersion,
      ...(typed === '' ? {} : { reason: typed }),
    });
    return { id: shown.id, outcome: 'retired' };
  };

  /**
   * Brings a retired record back into use, as the record form does: an edit of
   * its saved fields with `retired: false`, published at once.
   */
  const restore = (retired: Reviewed) =>
    write(async () => {
      const { batchId } = await adminApi.content.openBatch({ editionId });
      await adminApi.content.edit({
        editionId,
        kind,
        id: retired.id,
        batchId,
        recordVersion: retired.recordVersion,
        fields: { ...retired.fields, retired: false },
        reason: RESTORE_REASON,
      });
    });

  const goBack = () => {
    if (history.length === 0 || back === 0) return;
    setBack(back === undefined ? history.length - 1 : back - 1);
    setMode('keys');
    setError(undefined);
  };
  const goForward = () => {
    if (back === undefined) {
      if (record === undefined || lastInQueue) return;
      setHistory((steps) => [...steps, { id: record.id, outcome: 'skipped' }]);
    } else setBack(back + 1 < history.length ? back + 1 : undefined);
    setMode('keys');
    setError(undefined);
  };

  // The keys 1, 2 and 3, while no field takes the typing; listened anew each render, with its state.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (typing || mode !== 'keys' || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowLeft') goBack();
      if (event.key === 'ArrowRight' || event.key === '4') goForward();
      if (event.key === '3') setMode('edit');
      if (!unanswered) return;
      if (event.key === '1') void act((shown) => check(shown));
      if (event.key === '2') setMode('retire');
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  return (
    <div className="flex flex-col gap-5">
      <KindTabs
        kind={kind}
        onPick={(each) => {
          setEditor(each);
          setHistory([]);
          setBack(undefined);
          setMode('keys');
          setError(undefined);
        }}
      />

      {total > 0 && (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          disabled={busy || mode !== 'keys'}
          onClick={() => {
            setCheckingAll(true);
          }}
        >
          Позначити перевіреними всі ({String(total)})
        </Button>
      )}

      {checkingAll && (
        <ConfirmDialog
          title={`Позначити перевіреними всі неперевірені записи «${editor.name}»: ${String(total)}?`}
          confirmLabel={`Позначити перевіреними (${String(total)})`}
          onConfirm={async (typed) => {
            await adminApi.content.checkAll({ editionId, kind, total, reason: typed });
            setHistory([]);
            setBack(undefined);
            await queryClient.invalidateQueries({ queryKey: ['content'] });
          }}
          onClose={() => {
            setCheckingAll(false);
          }}
          refusalText={checkAllRefusal}
        >
          <p>
            Кожен запис стане перевіреним на своїй теперішній версії, сам запис не зміниться. Журнал
            дій збереже рядок на кожен запис.
          </p>
        </ConfirmDialog>
      )}

      {step === undefined && unchecked.isPending && (
        <Loading className="silk-card flex max-w-[760px] flex-col gap-4 rounded-[28px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4">
          <div className="flex gap-3">
            <Skeleton className="h-11 w-24 rounded-[14px]" />
            <Skeleton className="h-11 w-24 rounded-[14px]" />
          </div>
          <Skeleton className="h-9 w-1/2" />
          <SkeletonBody shape="text" rows={4} />
        </Loading>
      )}

      {step === undefined && unchecked.data !== undefined && record === undefined && (
        <p className="silk-card rounded-[28px] p-12 text-center font-display text-lg font-semibold">
          Усе переглянуто
        </p>
      )}

      {record !== undefined && (
        <div className="silk-card flex max-w-[760px] flex-col gap-4 rounded-[28px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={history.length === 0 || back === 0 || mode !== 'keys'}
              onClick={goBack}
            >
              ← Назад
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={lastInQueue || mode !== 'keys'}
              onClick={goForward}
            >
              Далі → <kbd className="text-[11px] opacity-70">4</kbd>
            </Button>
            <p className="text-[13px] text-muted-foreground tabular-nums">
              {step === undefined
                ? `${String(history.length + 1)} з ${String(history.length - skipped + total)}`
                : step.outcome === 'skipped'
                  ? 'Не переглянуто'
                  : `Уже переглянуто: ${pastOutcome(step, earlier.data?.retired === true)}`}
            </p>
          </div>
          {mode !== 'edit' && (
            <article
              aria-label="Запис на перегляді"
              className="flex flex-col gap-3 rounded-[20px] bg-row p-5 max-[760px]:p-4"
            >
              <dl className="grid grid-cols-[minmax(120px,max-content)_1fr] gap-x-5 gap-y-2.5 text-[14px] max-[760px]:grid-cols-1 max-[760px]:gap-y-1">
                {editor.fields.map((field) => {
                  const text = readableField(field, record.fields, categories);
                  if (text === undefined) return null;
                  return (
                    <div key={field.name} className="contents">
                      <dt className="text-muted-foreground max-[760px]:mt-1.5 max-[760px]:text-xs">
                        {field.label}
                      </dt>
                      <dd className="whitespace-pre-wrap">{text}</dd>
                    </div>
                  );
                })}
              </dl>
            </article>
          )}

          {error !== undefined && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          {mode === 'keys' && !unanswered && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setMode('edit');
                }}
              >
                Редагувати <kbd className="text-[11px] opacity-70">3</kbd>
              </Button>
              {step.outcome === 'retired' && earlier.data?.retired === true && (
                <Button type="button" disabled={busy} onClick={() => void restore(record)}>
                  Повернути в ужиток
                </Button>
              )}
            </div>
          )}

          {mode === 'keys' && unanswered && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={busy}
                onClick={() => void act((shown) => check(shown))}
              >
                Так <kbd className="text-[11px] opacity-70">1</kbd>
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={busy}
                onClick={() => {
                  setMode('retire');
                }}
              >
                Ні <kbd className="text-[11px] opacity-70">2</kbd>
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setMode('edit');
                }}
              >
                Редагувати <kbd className="text-[11px] opacity-70">3</kbd>
              </Button>
            </div>
          )}

          {mode === 'retire' && (
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void act(retire);
              }}
            >
              <label htmlFor="review-retire-reason" className="text-[13px]">
                Причина (необовʼязково)
              </label>
              <Input
                id="review-retire-reason"
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                }}
                className="h-11 text-[15px]"
              />
              <div className="flex gap-2">
                <Button type="submit" variant="danger" disabled={busy}>
                  Вивести з ужитку
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setMode('keys');
                    setReason('');
                  }}
                >
                  Скасувати
                </Button>
              </div>
            </form>
          )}

          {mode === 'edit' && (
            <div className="flex flex-col gap-3">
              <RecordForm
                key={`${kind}:${record.id}:${String(record.recordVersion)}`}
                editionId={editionId}
                editor={editor}
                fields={record.fields}
                record={{ at: 'edit', id: record.id, recordVersion: record.recordVersion }}
                onWritten={(written) => {
                  if (unanswered) void act((shown) => check(shown, written.recordVersion));
                  else void write(() => check(record, written.recordVersion));
                }}
              />
              <Button
                type="button"
                variant="ghost"
                className="self-start"
                onClick={() => {
                  setMode('keys');
                }}
              >
                Скасувати
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** A refused «Позначити перевіреними всі»: the count changed since the dialog named it. */
function checkAllRefusal(error: unknown): string {
  const refusal = refusalOf(adminApiContract.content.checkAll, error);
  if (refusal?.code !== 'CHANGED') return refusalText(error);
  const total = String(refusal.data.total);
  return `Записи змінилися, неперевірених тепер ${total}. Скасуйте й натисніть кнопку знову.`;
}

/** What became of a record reviewed here, as it stands now. */
function pastOutcome(step: Step & { outcome: 'checked' | 'retired' }, retired: boolean): string {
  if (retired) return 'виведено з ужитку';
  return step.outcome === 'retired' ? 'повернуто в ужиток' : 'перевірено';
}

function never(): never {
  throw new Error('no kind of record');
}
