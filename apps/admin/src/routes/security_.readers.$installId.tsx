import {
  ANONYMOUS_READER_VISITS_PAGE_SIZE,
  type AnonymousReaderDetail,
} from '@slovo/contracts/admin-api';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';

import { controlName, eventName, featureName, screenName } from '../analytics-names';
import { adminApi } from '../api';
import { NO_DATA } from '../components/no-data';
import { Pager } from '../components/pager';
import { Loading, SkeletonCard } from '../components/ui/skeleton';
import { formatDay, formatMoment } from '../format';
import { useSignedInAdmin } from '../session';

export const Route = createFileRoute('/security_/readers/$installId')({
  component: ReaderPage,
});

/** A glass card of the design «Шовк», as Безпека draws its blocks. */
const CARD =
  'silk-card silk-rise flex min-w-0 flex-col gap-3.5 rounded-[28px] p-[22px] max-[760px]:rounded-[22px] max-[760px]:p-4';
const HEAD_CELL = 'px-2 pb-1 font-medium';
const CELL = 'px-2 py-1';

/** How long a Visit lasted: «15 хв», «1 хв 15 с», «40 с». */
function lasted(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${String(rest)} с`;
  return rest === 0 ? `${String(minutes)} хв` : `${String(minutes)} хв ${String(rest)} с`;
}

/** A name as it came, muted, for one Аналітика has no Ukrainian name of. */
const Unknown = ({ children }: { children: string }) => (
  <span className="font-mono text-muted-foreground">{children}</span>
);

/** A name Аналітика reads, or the name as it came, muted. */
const named = (name: string | undefined, raw: string): ReactNode =>
  name ?? <Unknown>{raw}</Unknown>;

/** One anonymous reader on its own page, read only, by the Install id; a Власник only. */
function ReaderPage() {
  const admin = useSignedInAdmin();
  if (admin?.role !== 'owner') {
    return <p className="text-sm text-muted-foreground">Безпека відкрита лише Власнику.</p>;
  }
  return <OwnerReaderPage />;
}

function OwnerReaderPage() {
  const { installId } = Route.useParams();
  const [page, setPage] = useState(1);
  const opened = useQuery({
    queryKey: ['anonymous-reader', installId, page],
    queryFn: () => adminApi.anonymousReader(page === 1 ? { installId } : { installId, page }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  return (
    <div className="flex flex-col gap-6">
      <Link
        to="/security"
        className="silk-card self-start rounded-[16px] px-4 py-2.5 text-[13px] font-semibold text-foreground no-underline hover:brightness-105"
      >
        ← Безпека
      </Link>
      {opened.isError ? (
        <p role="alert" className="text-sm text-destructive">
          PostHog недоступний
        </p>
      ) : null}
      {opened.isPending ? (
        <Loading className="flex flex-col gap-4">
          <SkeletonCard shape="text" rows={3} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SkeletonCard shape="list" rows={3} />
            <SkeletonCard shape="list" rows={3} />
          </div>
        </Loading>
      ) : null}
      {opened.data === undefined ? null : opened.data.reader === null ? (
        <p className="text-sm text-muted-foreground">Такого читача немає</p>
      ) : (
        <Reader reader={opened.data.reader} page={page} onPage={setPage} />
      )}
    </div>
  );
}

function Reader({
  reader,
  page,
  onPage,
}: {
  reader: AnonymousReaderDetail;
  page: number;
  onPage: (page: number) => void;
}) {
  // The Edition cards name the Game Modes; a mode no Edition names keeps its id.
  const cards = useQuery({
    queryKey: ['edition-cards', reader.editionIds],
    queryFn: () =>
      Promise.all(reader.editionIds.map((editionId) => adminApi.editionCard({ editionId }))),
    retry: false,
  });
  const modeNames = new Map(
    (cards.data ?? []).flatMap(({ gameModes }) => gameModes.map(({ id, name }) => [id, name])),
  );
  // A control tapped on a Category keeps the Category's name, so its rows tell apart.
  const categoryNames = new Map(
    (cards.data ?? []).flatMap(({ categories, correctionCategories }) =>
      [...categories, ...correctionCategories].map(({ id, displayName }) => [id, displayName]),
    ),
  );
  const editionNames = reader.editionIds.map(
    (editionId) => cards.data?.find(({ id }) => id === editionId)?.displayName ?? editionId,
  );
  return (
    <section aria-label="Анонімний читач" className="flex flex-col gap-4">
      <div className={CARD}>
        <h2 className="font-display text-lg font-semibold">
          Читач №{reader.installId.slice(0, 8)}
        </h2>
        <p className="text-[13px] text-muted-foreground">{`Видання: ${editionNames.join(', ')}`}</p>
        <p className="text-[13px] text-muted-foreground">
          {`Уперше ${formatMoment(reader.firstSeenAt)}`}
        </p>
        <p className="text-[13px] text-muted-foreground">
          {`Востаннє ${formatMoment(reader.lastSeenAt)}`}
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="Відвідини" empty={reader.visitPage.total === 0}>
          <ul className="flex flex-col gap-0.5 text-[13px]">
            {reader.visitPage.visits.map(({ beganAt, seconds }, index) => (
              <li key={`${beganAt} ${String(index)}`}>
                {`${formatMoment(beganAt)} · ${lasted(seconds)}`}
              </li>
            ))}
          </ul>
          <Pager
            label="Сторінки відвідин"
            page={page}
            pageSize={ANONYMOUS_READER_VISITS_PAGE_SIZE}
            total={reader.visitPage.total}
            onPage={onPage}
          />
        </Card>
        <Card title="Екрани" empty={reader.screens.length === 0}>
          <Counts
            rows={reader.screens.map(({ screen, count }) => ({
              key: screen,
              name: named(screenName(screen), screen),
              count,
            }))}
          />
        </Card>
        <Card title="Натискання" empty={reader.taps.length === 0}>
          <Counts
            rows={reader.taps.map(({ screen, control, count }) => {
              const screenLabel = screenName(screen);
              const controlLabel = controlName(control, categoryNames);
              return {
                key: `${screen} ${control}`,
                name:
                  screenLabel !== undefined && controlLabel !== undefined ? (
                    `${screenLabel} · ${controlLabel}`
                  ) : (
                    <>
                      {named(screenLabel, screen)} · {named(controlLabel, control)}
                    </>
                  ),
                count,
              };
            })}
          />
        </Card>
        <Card title="Ігри" empty={reader.games.length === 0}>
          <Table
            head={['Режим', 'Почато', 'Завершено', 'Виграно']}
            rows={reader.games.map(({ mode, started, finished, won }) => ({
              key: mode,
              cells: [
                named(modeNames.get(mode), mode),
                String(started),
                String(finished),
                String(won),
              ],
            }))}
          />
        </Card>
        <Card title="Події за днями" empty={reader.eventsByDay.length === 0}>
          <Table
            head={['День', 'Подія', 'Скільки']}
            rows={reader.eventsByDay.map(({ day, event, count }) => ({
              key: `${day} ${event}`,
              cells: [formatDay(day), named(eventName(event), event), String(count)],
            }))}
          />
        </Card>
        <Card title="Пристрій" empty={reader.device === null}>
          {reader.device === null ? null : <Device device={reader.device} />}
        </Card>
        <Card title="Варіанти" empty={reader.variants.length === 0}>
          <Table
            head={['Функція', 'Варіант']}
            rows={reader.variants.map(({ feature, variant }) => ({
              key: feature,
              cells: [named(featureName(feature), feature), variant],
            }))}
          />
        </Card>
      </div>
    </section>
  );
}

/** One card of the reader's page, «Немає даних» while it has no event. */
function Card({ title, empty, children }: { title: string; empty: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className={CARD}>
      <h3 className="font-display text-base font-semibold">{title}</h3>
      {empty ? <p className="text-[13px] text-muted-foreground">{NO_DATA}</p> : children}
    </section>
  );
}

/** Names, each with its count. */
function Counts({ rows }: { rows: { key: string; name: ReactNode; count: number }[] }) {
  return (
    <ul className="flex flex-col gap-0.5 text-[13px]">
      {rows.map(({ key, name, count }) => (
        <li key={key} className="flex min-w-0 justify-between gap-3">
          <span className="min-w-0 break-words">{name}</span>
          <span className="font-semibold">{count}</span>
        </li>
      ))}
    </ul>
  );
}

function Table({ head, rows }: { head: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead className="text-xs text-subtle">
          <tr>
            {head.map((title) => (
              <th key={title} className={HEAD_CELL}>
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, cells }) => (
            <tr key={key}>
              {cells.map((cell, index) => (
                <td key={index} className={CELL}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DEVICE_FACTS = [
  ['device', 'Пристрій'],
  ['osVersion', 'Версія ОС'],
  ['appVersion', 'Версія застосунку'],
  ['language', 'Мова'],
  ['timeZone', 'Часовий пояс'],
  ['screenSize', 'Розмір екрана'],
] as const;

/** The facts of the reader's newest event; a fact it lacked reads «—». */
function Device({ device }: { device: NonNullable<AnonymousReaderDetail['device']> }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-[13px]">
      {DEVICE_FACTS.map(([fact, label]) => (
        <div key={fact} className="flex min-w-0 justify-between gap-3">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words text-right font-semibold">{device[fact] ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
