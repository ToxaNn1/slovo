import { ALL_EDITIONS, type MainCi, type QualityKpi } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { ciHistoryQuery, wallClockSeconds } from '../../ci';
import { DEFAULT_PERIOD, periodDays, qualityPeriod } from '../../filters';
import { formatReadTime } from '../../format';
import { useHeroInfo } from '../../hero-info';
import {
  analyticsOverviewQuery,
  postHogScopeOf,
  developmentQuery,
  latestAlertsQuery,
  qualityQuery,
  readerCountsQuery,
} from '../../queries';
import { useSignedInAdmin } from '../../session';
import { Columns, cssGradient, Gauge, type Gradient, Ring, SilkArea } from '../charts';
import { useQueueBatches } from '../content-queue/queries';
import { Loading, Skeleton, SkeletonBody } from '../ui/skeleton';

/** A time as `HH:mm` in Kyiv. */
const kyivTime = (iso: string) =>
  new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

/** A moment as `DD.MM · HH:mm` in Kyiv. */
const kyivDayTime = (iso: string) => {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    day: '2-digit',
    month: '2-digit',
  }).format(date);
  return `${day} · ${kyivTime(iso)}`;
};

const number = (value: number) => value.toLocaleString('uk-UA', { maximumFractionDigits: 1 });

/** A day `YYYY-MM-DD` as `DD.MM`. */
const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/** What a block shows of its source: still loading, unavailable, or read at a time. */
type Read =
  | { readonly state: 'pending' }
  | { readonly state: 'unavailable'; readonly text: string }
  | { readonly state: 'ok'; readonly fetchedAt?: string; readonly stale?: boolean };

function readOf(
  query: { readonly isPending: boolean; readonly isError: boolean },
  unavailable: string,
  fetchedAt?: string,
  stale = false,
): Read {
  if (query.isError) return { state: 'unavailable', text: unavailable };
  if (query.isPending) return { state: 'pending' };
  return fetchedAt === undefined ? { state: 'ok' } : { state: 'ok', fetchedAt, stale };
}

/** The mark of a source's last good answer, kept after its latest read failed. */
const STALE = 'застаріло';

/** How often Огляд reads its sources again while its tab is visible; the backend's caches spare the sources. */
const REFRESH_MS = 5 * 60 * 1000;
const live = { refetchInterval: REFRESH_MS } as const;

const Quiet = ({ children }: { readonly children: ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);

/** A figure while it loads: a silk bar of its height. */
const FIGURE = <Skeleton className="h-7 w-20" />;

/** The source's unavailable line, its silk placeholder while it loads, or the block's content once it is read. */
function Readout({
  read,
  loading = FIGURE,
  children,
}: {
  readonly read: Read;
  /** The placeholder in the shape of the content. */
  readonly loading?: ReactNode;
  readonly children: ReactNode;
}) {
  if (read.state === 'unavailable') {
    return (
      <p role="status" className="font-medium text-destructive">
        {read.text}
      </p>
    );
  }
  if (read.state === 'pending') return <Loading>{loading}</Loading>;
  return children;
}

/** «Останні дані за HH:mm» of a block's source, its day too when not today, and «застаріло» on a kept answer. */
function Fresh({ read, className = '' }: { readonly read: Read; readonly className?: string }) {
  if (read.state !== 'ok' || read.fetchedAt === undefined) return null;
  return (
    <span className={`font-mono text-[11px] text-subtle ${className}`}>
      Останні дані за {formatReadTime(read.fetchedAt)}
      {read.stale === true ? <span className="text-warn"> · {STALE}</span> : null}
    </span>
  );
}

const CARD =
  'silk-card silk-rise flex flex-col rounded-[32px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4';

/** A Sentry number: the value, or why there is none. */
function kpiText(kpi: QualityKpi, unit = ''): string {
  if (kpi.state === 'unavailable') return 'Sentry недоступний';
  if (kpi.value === null) return 'Немає даних';
  return `${number(kpi.value)}${kpi.atLeast ? '+' : ''}${unit}`;
}

/** One of the four tiles under the chart: a ring, its label, its figure and a note. */
function Tile({
  title,
  read,
  ring,
  gradient,
  children,
  note,
}: {
  readonly title: string;
  readonly read: Read;
  readonly ring: number;
  readonly gradient: Gradient;
  readonly children: ReactNode;
  readonly note: string;
}) {
  return (
    <li className="flex">
      <section
        aria-label={title}
        className="silk-card silk-rise flex flex-1 items-center gap-4 rounded-[28px] p-5 max-[760px]:rounded-[22px] max-[760px]:p-4"
      >
        <Ring percent={read.state === 'ok' ? ring : 0} gradient={gradient} />
        <div className="flex min-w-0 flex-col gap-[3px]">
          <h2 className="text-xs font-medium text-label">{title}</h2>
          <Readout read={read}>
            <span className="font-display text-[28px] leading-none font-bold">{children}</span>
            <span className="text-[11px] text-subtle">{note}</span>
          </Readout>
        </div>
      </section>
    </li>
  );
}

/** The CI badge of the design: green, red or still running. */
function CiPill({ ci }: { readonly ci: MainCi }) {
  const look = {
    success: ['успішно', 'bg-ok-soft text-ok'],
    failure: ['червоний', 'bg-destructive-soft text-destructive'],
    pending: ['триває', 'bg-warn-soft text-warn'],
    none: ['ще не запускався', 'bg-sunk text-muted-foreground'],
  } as const;
  const [label, tone] = look[ci.state];
  return (
    <span className={`rounded-full px-[11px] py-[5px] text-[11px] font-semibold ${tone}`}>
      {label}
    </span>
  );
}

/** The icon tile of an alert by its kind: a red «!», a violet «↑», an orange «↓». */
function alertIcon(kind: string): { readonly icon: string; readonly tone: string } {
  if (kind === 'batch-size') return { icon: '↑', tone: 'bg-primary-soft text-primary' };
  if (kind === 'activity-drop') return { icon: '↓', tone: 'bg-warn-soft text-warn' };
  if (kind === 'kill-switch') return { icon: '⏻', tone: 'bg-sunk text-foreground' };
  return { icon: '!', tone: 'bg-destructive-soft text-destructive' };
}

/** The alert's text as a title and the lines under it, its leading emoji left out. */
function alertLines(text: string): { readonly title: string; readonly body: string } {
  const [first = '', ...rest] = text.split('\n');
  return {
    title: first.replace(/^[^\p{L}\p{N}]+/u, ''),
    body: rest.join(' ').trim(),
  };
}

/**
 * Огляд: whether today is fine, for the global Edition and period, each block
 * from the procedure its section reads: PostHog and the reader counts of
 * Аналітика, Sentry and the CI history of Якість, CI on `main` of Розробка,
 * the open batches of the Content queue, and the latest alerts the owner was
 * told of (a Власник reads them).
 */
export function Overview() {
  const search = useSearch({ from: '__root__' });
  const period = search.period ?? DEFAULT_PERIOD;
  const editionId = search.edition ?? ALL_EDITIONS;
  const days = periodDays(period, new Date());
  const owner = useSignedInAdmin()?.role === 'owner';

  const analytics = useQuery({
    ...analyticsOverviewQuery(postHogScopeOf(editionId, days, 'all', 'all')),
    ...live,
  });
  const readers = useQuery({ ...readerCountsQuery(editionId, days), ...live });
  const quality = useQuery({
    ...qualityQuery({ editionId: search.edition, period: qualityPeriod(period) }),
    ...live,
  });
  const development = useQuery({ ...developmentQuery, ...live });
  const ciHistory = useQuery({ ...ciHistoryQuery('30d'), ...live });
  const batches = useQueueBatches(live);
  const alerts = useQuery({ ...latestAlertsQuery, enabled: owner, ...live });

  const posthog = readOf(analytics, 'PostHog недоступний', analytics.data?.fetchedAt);
  const activeByDay = analytics.data?.activeByDay ?? [];
  const visitsByDay = analytics.data?.visitsByDay ?? [];
  const newestActive = activeByDay.at(-1);
  const visits = visitsByDay.reduce((sum, { count }) => sum + count, 0);
  const active = new Map(activeByDay.map(({ key, count }) => [key, count]));
  const rows = visitsByDay.map(({ key, count }) => ({
    label: shortDay(key),
    visits: count,
    active: active.get(key) ?? 0,
    // The active people are a few against the visits: drawn five times as tall.
    activeShown: (active.get(key) ?? 0) * 5,
  }));

  const kpis = quality.data?.kpis;
  const sentry = (kpi: QualityKpi | undefined) =>
    kpi?.state === 'ok'
      ? readOf(quality, 'Sentry недоступний', kpi.fetchedAt, kpi.stale)
      : readOf(quality, 'Sentry недоступний');
  const crashFree = kpis?.crashFree;
  const crashFreeValue = crashFree?.state === 'ok' ? crashFree.value : null;
  const crashFreeUsers = kpis?.crashFreeUsers;

  const github = development.data?.github;
  const ci: Read =
    github === undefined
      ? readOf(development, 'GitHub недоступний')
      : github.state === 'ok'
        ? { state: 'ok' }
        : { state: 'unavailable', text: 'GitHub недоступний' };
  const runs = (ciHistory.data?.runs ?? [])
    .flatMap((run) => {
      const seconds = wallClockSeconds(run.jobs);
      return seconds === null ? [] : [{ runId: run.runId, minutes: seconds / 60 }];
    })
    .slice(-10);
  const longest = Math.max(0, ...runs.map((run) => run.minutes));
  const pending = github?.state === 'ok' && github.mainCi.state === 'pending';

  const latest = alerts.data?.alerts ?? [];
  const minutes = analytics.data?.minutesPerReader ?? null;

  const notes = [
    kpis?.crashes.state === 'ok' && kpis.crashes.value === 0 ? 'збоїв немає' : undefined,
    pending ? 'CI на main ще триває' : undefined,
    github?.state === 'ok' && github.mainCi.state === 'failure' ? 'CI на main червоний' : undefined,
  ].filter((note) => note !== undefined);
  useHeroInfo({
    ...(analytics.data === undefined
      ? {}
      : { status: `Останні дані за ${formatReadTime(analytics.data.fetchedAt)}` }),
    ...(notes.length === 0 ? {} : { note: notes.join(', ') }),
  });

  return (
    <section aria-label="Огляд" className="flex flex-col gap-[18px]">
      <div className="grid gap-[18px] lg:grid-cols-[minmax(0,2.1fr)_minmax(300px,1fr)]">
        <section aria-label="Відвідини" className={`${CARD} gap-3.5 px-7 pt-[26px] pb-5`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-wrap gap-[34px]">
              <div className="flex flex-col gap-1">
                <h2 className="text-[13px] font-medium text-label">Відвідини</h2>
                <Readout
                  read={posthog}
                  loading={<Skeleton className="h-[46px] w-32 max-[760px]:h-[30px]" />}
                >
                  <span className="font-display text-[46px] leading-none font-bold max-[760px]:text-[30px]">
                    {number(visits)}
                  </span>
                </Readout>
              </div>
              <section aria-label="Активні люди" className="flex flex-col gap-1">
                <h2 className="text-[13px] font-medium text-label">Активні люди</h2>
                <Readout
                  read={posthog}
                  loading={<Skeleton className="h-[46px] w-32 max-[760px]:h-[30px]" />}
                >
                  {newestActive === undefined ? (
                    <Quiet>Немає даних</Quiet>
                  ) : (
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-display text-[46px] leading-none font-bold max-[760px]:text-[30px]">
                        {number(newestActive.count)}
                      </span>
                      <span className="text-xs font-medium text-subtle">
                        за {shortDay(newestActive.key)}
                      </span>
                    </div>
                  )}
                </Readout>
              </section>
            </div>
            <div className="flex flex-col items-end gap-1.5 max-[760px]:items-start">
              <div className="flex gap-4 text-xs font-medium text-muted-foreground">
                <span className="flex items-center gap-[7px]">
                  <span
                    className="size-2.5 rounded"
                    style={{ background: cssGradient('spectrum', 135) }}
                  />
                  Відвідини
                </span>
                <span className="flex items-center gap-[7px]">
                  <span className="size-2.5 rounded bg-[#4fa8ff]" />
                  Активні ×5
                </span>
              </div>
              <Fresh read={posthog} />
            </div>
          </div>
          {posthog.state === 'pending' ? (
            <Loading>
              <SkeletonBody shape="chart" />
            </Loading>
          ) : rows.length === 0 ? null : (
            <SilkArea
              rows={rows}
              series={[
                { key: 'visits', name: 'Відвідини', gradient: 'spectrum' },
                {
                  key: 'activeShown',
                  name: 'Активні ×5',
                  gradient: 'sky',
                  dashed: true,
                  fill: false,
                },
              ]}
              tooltip={(label, values) =>
                `${label} · ${number(values['visits'] ?? 0)} відвідин · ${number((values['activeShown'] ?? 0) / 5)} людей`
              }
            />
          )}
        </section>

        <section
          aria-label="Здоровʼя"
          className="silk-deep silk-rise relative flex flex-col gap-3.5 overflow-hidden rounded-[32px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4"
        >
          <div
            aria-hidden
            className="absolute -right-[60px] -bottom-[60px] size-[220px] rounded-full bg-[radial-gradient(circle,#ffb19988,transparent_70%)]"
          />
          <div className="relative flex items-center justify-between">
            <h2 className="font-display text-base font-semibold">Здоровʼя</h2>
            <span className="font-mono text-[11px] text-[#d9d2ff]">
              Sentry · {qualityPeriod(period) === period ? '' : '30 дн · '}
              {crashFree?.state === 'ok'
                ? `${formatReadTime(crashFree.fetchedAt)}${crashFree.stale ? ` · ${STALE}` : ''}`
                : '—'}
            </span>
          </div>
          <div className="relative grid h-[170px] place-items-center">
            <Gauge percent={crashFreeValue ?? 0} size={240} />
            <div className="absolute bottom-1 flex flex-col items-center">
              <span className="font-display text-[40px] leading-none font-bold">
                {crashFree === undefined ? '—' : kpiText(crashFree, '%')}
              </span>
              <span className="text-xs text-[#e4deff]">сесії без збоїв</span>
            </div>
          </div>
          <ul className="relative grid grid-cols-3 gap-2">
            {(
              [
                ['Збої', kpis?.crashes, ''],
                ['Помилки', kpis?.errors, ''],
                ['p95 бекенду', kpis?.backendP95, ' мс'],
              ] as const
            ).map(([title, kpi, unit]) => (
              <li key={title} className="flex">
                <section
                  aria-label={title}
                  className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-2xl border border-white/15 bg-white/12 px-3 py-2.5"
                >
                  <h3 className="text-[11px] text-[#e4deff]">{title}</h3>
                  <Readout
                    read={sentry(kpi)}
                    loading={<Skeleton className="h-5 w-14 bg-white/20" />}
                  >
                    <span
                      className={
                        kpi?.state === 'ok' && kpi.value !== null
                          ? 'font-display text-lg font-bold'
                          : 'text-sm font-medium'
                      }
                    >
                      {kpi === undefined ? '' : kpiText(kpi, unit)}
                    </span>
                  </Readout>
                </section>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <ul
        aria-label="Блоки"
        className="grid gap-[18px] [grid-template-columns:repeat(auto-fit,minmax(230px,1fr))]"
      >
        <Tile
          title="Зареєстровані читачі"
          read={readOf(readers, 'Читачі недоступні')}
          ring={72}
          gradient="peach"
          note="в усіх виданнях"
        >
          {number(readers.data?.registered ?? 0)}
        </Tile>
        <Tile
          title="Відкриті пачки"
          read={readOf(batches, 'Черга контенту недоступна')}
          ring={72}
          gradient="violet"
          note="від Агентів"
        >
          {batches.data?.batches.length ?? 0}
        </Tile>
        <Tile
          title="Користувачі без збоїв"
          read={sentry(crashFreeUsers)}
          ring={crashFreeUsers?.state === 'ok' ? (crashFreeUsers.value ?? 0) : 0}
          gradient="sky"
          note="Sentry"
        >
          {crashFreeUsers === undefined ? '' : kpiText(crashFreeUsers, '%')}
        </Tile>
        <Tile
          title="Час на читача"
          read={posthog}
          ring={72}
          gradient="sun"
          note="у середньому за день"
        >
          {minutes === null ? 'Немає даних' : `${number(minutes)} хв`}
        </Tile>
      </ul>

      <div
        className={`grid gap-[18px] ${owner ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]' : ''}`}
      >
        <section aria-label="CI на main" className={`${CARD} gap-3.5`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold">CI на main</h2>
            {github?.state === 'ok' && github.stale ? (
              <span className="ml-auto text-[11px] font-medium text-warn">{STALE}</span>
            ) : null}
            {github?.state === 'ok' ? (
              github.mainCi.state === 'none' ? (
                <CiPill ci={github.mainCi} />
              ) : (
                <a href={github.mainCi.url} target="_blank" rel="noreferrer">
                  <CiPill ci={github.mainCi} />
                </a>
              )
            ) : null}
          </div>
          <Readout read={ci} loading={<SkeletonBody shape="bars" />}>
            {runs.length === 0 ? (
              <Quiet>Запусків із тривалістю ще немає</Quiet>
            ) : (
              <>
                <span className="text-xs text-subtle">
                  Тривалість {runs.length} останніх запусків, хв
                </span>
                <Columns
                  height={150}
                  columns={runs.map((run) => ({
                    label: String(run.runId),
                    value: run.minutes,
                    display: number(Math.round(run.minutes * 10) / 10),
                    // The longest run stands out in the warm gradient.
                    ...(run.minutes === longest ? { accent: 'sun' as const } : {}),
                  }))}
                />
              </>
            )}
          </Readout>
        </section>

        {owner ? (
          <section
            aria-label="Останні сповіщення"
            className={`${CARD} max-h-[330px] gap-3 max-[760px]:max-h-none`}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold">Останні сповіщення</h2>
              <Link
                to="/content/queue"
                search={(previous) => previous}
                className="text-[13px] font-semibold text-link"
              >
                До Черги контенту →
              </Link>
            </div>
            <Readout
              read={readOf(alerts, 'Сповіщення недоступні')}
              loading={<SkeletonBody shape="list" rows={3} />}
            >
              {latest.length === 0 ? (
                <Quiet>Сповіщень немає</Quiet>
              ) : (
                <ul className="silk-scroll flex flex-col gap-2">
                  {latest.slice(0, 5).map((alert) => {
                    const { icon, tone } = alertIcon(alert.kind);
                    const { title, body } = alertLines(alert.text);
                    return (
                      <li
                        key={alert.id}
                        className="grid grid-cols-[38px_minmax(0,1fr)_auto] items-center gap-3 rounded-[18px] bg-row p-2.5 max-[760px]:grid-cols-[38px_minmax(0,1fr)]"
                      >
                        <span
                          aria-hidden
                          className={`grid size-[38px] place-items-center rounded-[13px] font-display text-[15px] font-bold ${tone}`}
                        >
                          {icon}
                        </span>
                        <span className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-[13px] font-semibold">{title}</span>
                          <span className="text-xs text-muted-foreground">
                            {body}
                            {alert.sentAt === null ? `${body === '' ? '' : ' · '}не надіслано` : ''}
                          </span>
                        </span>
                        <span className="font-mono text-[11px] whitespace-nowrap text-subtle max-[760px]:col-start-2">
                          {kyivDayTime(alert.at)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Readout>
          </section>
        ) : null}
      </div>
    </section>
  );
}
