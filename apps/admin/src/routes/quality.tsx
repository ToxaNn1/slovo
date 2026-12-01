import type { AdminApiOutputs, QualityKpi } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { ciHistoryQuery, type CiRun, wallClockSeconds } from '../ci';
import { Columns, type Gradient, Meter, Ring, SilkArea } from '../components/charts';
import { Panel } from '../components/panel';
import { Loading, SkeletonCard } from '../components/ui/skeleton';
import { qualityQuery } from '../queries';
import { DEFAULT_PERIOD, qualityPeriod } from '../filters';
import { formatReadTime } from '../format';
import { useHeroInfo } from '../hero-info';

export const Route = createFileRoute('/quality')({
  component: Quality,
});

type Kpis = AdminApiOutputs['quality']['kpis'];
type KpiKey = keyof Kpis;

/** The two shares of the deep card «Без збоїв», each with its ring's gradient. */
const CRASH_FREE: readonly { key: KpiKey; title: string; gradient: Gradient }[] = [
  { key: 'crashFree', title: 'Сесії без збоїв', gradient: 'dawn' },
  { key: 'crashFreeUsers', title: 'Користувачі без збоїв', gradient: 'ice' },
];

/** The white tiles beside it, in order: each with its title and unit. */
const TILES: readonly { key: KpiKey; title: string; unit: string }[] = [
  { key: 'crashes', title: 'Збої', unit: '' },
  { key: 'errors', title: 'Помилки', unit: '' },
  { key: 'newIssues', title: 'Нові помилки', unit: '' },
  { key: 'backendP95', title: 'p95 бекенду', unit: ' мс' },
  { key: 'appStart', title: 'Запуск застосунку', unit: ' мс' },
];

const NO_DATA = 'Немає даних';

const number = (value: number) => value.toLocaleString('uk-UA', { maximumFractionDigits: 1 });

/** A run's moment as «29.11 15:01» in Kyiv. */
const shortMoment = (iso: string) => {
  const parts = new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? '';
  return `${part('day')}.${part('month')} ${part('hour')}:${part('minute')}`;
};

/** The change against the day before, signed; `null` when there is none to show. */
function delta(kpi: QualityKpi): { text: string; worse: boolean } | null {
  if (kpi.state !== 'ok' || kpi.value === null || kpi.yesterday === null || kpi.atLeast)
    return null;
  const change = kpi.value - kpi.yesterday;
  const sign = change > 0 ? '+' : change < 0 ? '−' : '±';
  return { text: `${sign}${number(Math.abs(change))} проти вчора`, worse: change > 0 };
}

/** What a tile reads, or the line that stands in for a number. */
function reading(kpi: QualityKpi, unit: string, key: KpiKey): { text: string; isNumber: boolean } {
  if (kpi.state === 'unavailable') return { text: 'Sentry недоступний', isNumber: false };
  if (kpi.value === null) return { text: NO_DATA, isNumber: false };
  if (key === 'newIssues' && kpi.value === 0)
    return { text: 'Нових помилок немає', isNumber: false };
  // Only a floor: Sentry has more than the backend counted.
  return { text: `${number(kpi.value)}${kpi.atLeast ? '+' : ''}${unit}`, isNumber: true };
}

/** Якість: the Sentry numbers of the period, and the CI history of `main`. */
function Quality() {
  const search = useSearch({ from: '__root__' });
  const period = qualityPeriod(search.period ?? DEFAULT_PERIOD);
  const quality = useQuery(qualityQuery({ editionId: search.edition, period }));
  const ci = useQuery(ciHistoryQuery(period));
  const fetched = quality.data ? freshness(quality.data.kpis) : undefined;
  useHeroInfo(
    fetched === undefined
      ? {}
      : {
          status: `Останні дані за ${formatReadTime(fetched.at)}${fetched.stale ? ` · ${STALE}` : ''}`,
        },
  );

  return (
    <section aria-label="Якість" className="flex flex-col gap-[18px]">
      {/* Neither the app nor the backend tags an Edition in Sentry. */}
      <p className="px-1 text-xs font-medium text-subtle">Фільтр Edition на числа Sentry не діє</p>
      {quality.isError ? <Notice>Sentry недоступний</Notice> : null}
      {quality.isPending ? (
        <Loading className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-[18px] max-[760px]:grid-cols-1">
          <SkeletonCard shape="donut" className="row-span-2" />
          <SkeletonCard shape="figure" />
          <SkeletonCard shape="figure" />
          <SkeletonCard shape="figure" />
          <SkeletonCard shape="figure" />
        </Loading>
      ) : null}
      {quality.data ? <KpiGrid kpis={quality.data.kpis} /> : null}
      {ci.isError ? <Notice>Історія CI недоступна</Notice> : null}
      {ci.isPending ? (
        <Loading className="grid gap-[18px] min-[1100px]:grid-cols-2">
          <SkeletonCard shape="chart" />
          <SkeletonCard shape="bars" />
        </Loading>
      ) : null}
      {ci.data ? <CiCharts runs={ci.data.runs} coverage={ci.data.coverage} /> : null}
    </section>
  );
}

/** When the oldest number shown was read of Sentry, and whether any is a kept one after a failed read. */
function freshness(kpis: Kpis): { at: string; stale: boolean } | undefined {
  const read = Object.values(kpis).flatMap((kpi) => (kpi.state === 'ok' ? [kpi] : []));
  const at = read.map((kpi) => kpi.fetchedAt).sort()[0];
  return at === undefined ? undefined : { at, stale: read.some((kpi) => kpi.stale) };
}

/** The mark of a number Sentry failed to read again: the last good one stands. */
const STALE = 'застаріло';

function StaleMark({ kpi, className }: { readonly kpi: QualityKpi; readonly className: string }) {
  return kpi.state === 'ok' && kpi.stale ? (
    <span className={`text-[11px] font-medium ${className}`}>{STALE}</span>
  ) : null;
}

function Notice({ children }: { readonly children: ReactNode }) {
  return (
    <p role="status" className="silk-card rounded-[22px] px-4 py-3 text-sm">
      {children}
    </p>
  );
}

/** The deep card «Без збоїв» and the tiles around it; the last tile takes the whole row. */
function KpiGrid({ kpis }: { readonly kpis: Kpis }) {
  return (
    <ul
      aria-label="Показники"
      className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-[18px] max-[760px]:grid-cols-1"
    >
      <li className="silk-deep silk-rise relative row-span-2 flex flex-col gap-3.5 overflow-hidden rounded-[32px] p-6 max-[760px]:rounded-[22px] max-[760px]:p-4">
        <div
          aria-hidden
          className="absolute -right-[60px] -bottom-[60px] size-[220px] rounded-full bg-[radial-gradient(circle,#ffb19988,transparent_70%)]"
        />
        <h2 className="relative font-display text-base font-semibold">Без збоїв</h2>
        <ul className="relative grid grid-cols-2 gap-3.5">
          {CRASH_FREE.map(({ key, title, gradient }) => {
            const kpi = kpis[key];
            const shown = reading(kpi, '%', key);
            const change = delta(kpi);
            return (
              <li key={key} aria-label={title} className="flex flex-col items-center gap-2">
                <div className="relative grid size-[132px] place-items-center">
                  <div className="absolute inset-0">
                    <Ring
                      percent={kpi.state === 'ok' && kpi.value !== null ? kpi.value : 0}
                      gradient={gradient}
                      size={132}
                      track="rgb(255 255 255 / 0.16)"
                    />
                  </div>
                  <span
                    className={
                      shown.isNumber
                        ? 'relative font-display text-[26px] font-bold max-[760px]:text-[22px]'
                        : 'relative px-4 text-center text-xs font-medium'
                    }
                  >
                    {shown.text}
                  </span>
                </div>
                <span className="text-center text-[13px] font-medium text-[#e4deff]">{title}</span>
                {change === null ? null : (
                  <span className="font-mono text-[11px] text-[#d9d2ff]">{change.text}</span>
                )}
                <StaleMark kpi={kpi} className="text-[#ffd7a8]" />
              </li>
            );
          })}
        </ul>
      </li>
      {TILES.map((tile, index) => (
        <Tile
          key={tile.key}
          id={tile.key}
          title={tile.title}
          unit={tile.unit}
          kpi={kpis[tile.key]}
          wide={index === TILES.length - 1}
        />
      ))}
    </ul>
  );
}

function Tile({
  id,
  title,
  unit,
  kpi,
  wide,
}: {
  readonly id: KpiKey;
  readonly title: string;
  readonly unit: string;
  readonly kpi: QualityKpi;
  readonly wide: boolean;
}) {
  const shown = reading(kpi, unit, id);
  const change = delta(kpi);
  // Every tile counts trouble: more than yesterday is the worse way.
  return (
    <li
      aria-label={title}
      className={`silk-card silk-rise flex flex-col gap-2.5 rounded-[28px] p-5 max-[760px]:rounded-[22px] max-[760px]:p-4 ${wide ? 'col-[1/-1]' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-label">{title}</span>
        <span
          className={`rounded-lg px-2 py-[3px] font-mono text-[11px] font-medium ${
            change?.worse === true
              ? 'bg-[#ffe4e6] text-[#be123c] dark:bg-[#4c0519] dark:text-[#fda4af]'
              : 'bg-[#e7f9ee] text-[#15803d] dark:bg-[#052e16] dark:text-[#86efac]'
          }`}
        >
          {change?.text ?? '—'}
        </span>
      </div>
      <span
        className={
          shown.isNumber
            ? 'font-display text-4xl leading-[1.1] font-bold max-[760px]:text-[28px]'
            : 'font-display text-[22px] leading-[1.1] font-bold text-muted-foreground'
        }
      >
        {shown.text}
      </span>
      <StaleMark kpi={kpi} className="text-warn" />
    </li>
  );
}

/** A package's line coverage, in the design's colours: below 80 peach, below 90 sun. */
const coverageGradient = (lines: number): Gradient =>
  lines < 80 ? 'peach' : lines < 90 ? 'sun' : 'violet';

type PackageCoverage = AdminApiOutputs['ciHistory']['coverage'][number];

/**
 * «Покриття» of each package from its newest run that measured it, and
 * «Нестабільні тести» and «Тривалість CI» of the CI runs of the period.
 */
function CiCharts({
  runs,
  coverage,
}: {
  readonly runs: readonly CiRun[];
  readonly coverage: readonly PackageCoverage[];
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(360px,1fr))] gap-[18px] max-[760px]:grid-cols-1">
      <Coverage packages={coverage} />
      <Flaky runs={runs} />
      <Durations runs={runs} />
    </div>
  );
}

function Coverage({ packages }: { readonly packages: readonly PackageCoverage[] }) {
  if (packages.length === 0)
    return (
      <Panel label="Покриття">
        <p className="text-sm text-muted-foreground">{NO_DATA}</p>
      </Panel>
    );
  const average = packages.reduce((total, item) => total + item.lines, 0) / packages.length;
  const lowest = [...packages].sort((a, b) => a.lines - b.lines).slice(0, 2);
  return (
    <Panel label="Покриття" meta={`середнє ${number(average)}%`} className="max-h-[620px]">
      <div className="flex max-h-[540px] flex-col gap-3.5">
        <div className="grid grid-cols-[120px_minmax(0,1fr)] items-center gap-4">
          <div className="relative grid size-[120px] place-items-center">
            <div className="absolute inset-0">
              <Ring percent={average} gradient="spectrum" size={120} />
            </div>
            <span className="relative font-display text-xl font-bold">{number(average)}%</span>
          </div>
          <span className="text-[13px] leading-normal text-muted-foreground">
            {packages.length} пакетів. Найнижче:{' '}
            {lowest.map((item) => `${item.package} ${number(item.lines)}%`).join(' і ')}.
          </span>
        </div>
        <ul className="silk-scroll -mr-3 flex min-h-0 flex-col gap-2.5 overflow-y-auto pr-4 [scrollbar-gutter:stable]">
          {packages.map((item) => (
            <li key={item.package} aria-label={item.package} className="flex flex-col gap-1.5">
              <span className="flex justify-between gap-2 text-xs">
                <span className="font-medium">{item.package}</span>
                <span className="font-mono text-muted-foreground">{number(item.lines)}%</span>
              </span>
              <Meter
                percent={item.lines}
                gradient={coverageGradient(item.lines)}
                label={item.package}
              />
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

function Flaky({ runs }: { readonly runs: readonly CiRun[] }) {
  const flaky = new Map<string, number>();
  for (const run of runs)
    for (const test of run.flakyTests) flaky.set(test, (flaky.get(test) ?? 0) + 1);
  return (
    <Panel label="Нестабільні тести">
      {runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">{NO_DATA}</p>
      ) : flaky.size === 0 ? (
        <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-[22px] bg-[linear-gradient(160deg,#e7f9ee,#e0f2fe)] p-5 text-center dark:bg-[linear-gradient(160deg,#052e1666,#0c4a6e66)]">
          <Ring percent={100} gradient="mint" size={84} />
          <span className="text-[15px] font-semibold">Нестабільних тестів немає</span>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {[...flaky].map(([test, count]) => (
            <li
              key={test}
              aria-label={test}
              className="flex justify-between gap-3 rounded-[14px] bg-row px-3 py-2 text-[13px]"
            >
              <span className="min-w-0 break-words">{test}</span>
              <span className="font-mono text-xs text-muted-foreground">× {count}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Durations({ runs }: { readonly runs: readonly CiRun[] }) {
  const durations = runs.flatMap((run) => {
    const seconds = wallClockSeconds(run.jobs);
    return seconds === null
      ? []
      : [
          {
            sha: run.sha.slice(0, 7),
            at: run.at,
            minutes: seconds / 60,
            runnerMinutes: run.jobs.reduce((total, job) => total + job.seconds, 0) / 60,
          },
        ];
  });
  if (durations.length === 0)
    return (
      <Panel label="Тривалість CI">
        <p className="text-sm text-muted-foreground">{NO_DATA}</p>
      </Panel>
    );
  const longest = Math.max(...durations.map((run) => run.minutes));
  return (
    <Panel label="Тривалість CI" meta="хв · раннери">
      <div className="flex flex-col gap-3.5">
        <Columns
          height={180}
          columns={durations.map((run) => ({
            label: run.sha,
            value: run.minutes,
            display: number(run.minutes),
            ...(run.minutes === longest && durations.length > 1 ? { accent: 'peach' } : {}),
          }))}
        />
        <SilkArea
          height={70}
          axis={false}
          rows={durations.map((run) => ({ label: run.sha, runners: run.runnerMinutes }))}
          series={[{ key: 'runners', name: 'Раннери', gradient: 'sky' }]}
          tooltip={(label, values) => `${label} · раннери ${number(values['runners'] ?? 0)} хв`}
        />
        <ul className="flex max-h-[200px] flex-col overflow-y-auto">
          {[...durations].reverse().map((run) => (
            <li
              key={`${run.sha}${run.at}`}
              aria-label={run.sha}
              className="flex justify-between gap-2.5 border-t border-grid-line py-2 font-mono text-xs text-muted-foreground"
            >
              <span className="text-foreground">{run.sha}</span>
              <span>{shortMoment(run.at)}</span>
              <span>
                {number(run.minutes)} хв · раннери {number(run.runnerMinutes)} хв
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
