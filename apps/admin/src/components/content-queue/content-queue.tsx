import type { AdminApiOutputs } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { gameModeName } from '../../account-records';
import { adminApi } from '../../api';
import { cn } from '../../lib/utils';
import { ConfirmDialog, type PendingWrite } from '../confirm-dialog';
import { CONTENT_KINDS, categoryOptionsOf } from '../content-editor/kinds';
import { readableField } from '../content-review/readable';
import { useAdminWrite } from '../admin-write';
import { Button } from '../ui/button';
import { formatMoment } from '../../format';
import { type Batch, type Confirm, noticeClass, PartlyDone } from './batch-parts';
import { HeldBatches } from './held-batches';
import { useQueueBatches, useQueueFlags, useQueueReports } from './queries';
import { SkeletonCards } from '../ui/skeleton';

type Flag = AdminApiOutputs['contentQueue']['flags']['flags'][number];
type Report = AdminApiOutputs['contentQueue']['reports']['reports'][number];

const MISTAKE_TYPES: Readonly<Record<Report['type'], string>> = {
  typo: 'одрук',
  stress: 'наголос',
  definition: 'визначення',
  other: 'інше',
  options: 'варіанти гри',
};

const itemClass =
  'flex flex-wrap items-center gap-3 border-t border-foreground/5 px-1 py-3 text-[13px]';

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

/** Черга контенту (ADR 0090, 0220): the Агент batches, the open flags and the Mistake Reports. */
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
          <HeldBatches batches={batches.data?.batches ?? []} confirm={setPending} />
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
        >
          {pending.text === undefined ? null : (
            <p className="text-sm text-muted-foreground">{pending.text}</p>
          )}
        </ConfirmDialog>
      )}
    </section>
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
          {report.round === null ? null : <ReportedRound round={report.round} />}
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

/**
 * The pick Round a report of type `options` is about, as the reader saw it:
 * its Game Mode and every option in order, the right one and the reader's
 * own marked.
 */
function ReportedRound({ round }: { round: NonNullable<Report['round']> }) {
  return (
    <span className="flex flex-col gap-0.5 text-xs">
      <span className="text-subtle">{gameModeName(round.mode)}</span>
      <ol aria-label="Варіанти раунду" className="flex flex-wrap gap-x-3 gap-y-0.5">
        {round.options.map(({ key, text }) => (
          <li key={key} className={cn(key === round.right && 'font-semibold')}>
            {text}
            {key === round.right ? ' (правильний)' : ''}
            {key === round.chosen ? ' (обрано)' : ''}
          </li>
        ))}
      </ol>
    </span>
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
