import { ALL_EDITIONS, type GameModeCounts, type ScreenTaps } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { Fragment } from 'react';
import { createFileRoute, useSearch } from '@tanstack/react-router';

import { controlName, featureName, screenName } from '../analytics-names';
import { adminApi } from '../api';
import { analyticsQuery, readerCountsQuery } from '../queries';
import { DayArea, DayColumns, DonutLegend, HatchedNone } from '../components/analytics-charts';
import { BarList } from '../components/bar-list';
import { Stack } from '../components/charts';
import { Panel } from '../components/panel';
import { Loading, SkeletonCard, SkeletonCards } from '../components/ui/skeleton';
import { useHeroInfo } from '../hero-info';
import { CommunityCounters } from '../components/counters';
import { LandingVisits } from '../components/landing-visits';
import { ReaderCounts } from '../components/reader-counts';
import { VariantResult } from '../components/variant-result';
import { DEFAULT_PERIOD, periodDays } from '../filters';

export const Route = createFileRoute('/analytics')({
  component: Analytics,
});

/** A time as `HH:mm` in Kyiv. */
const kyivTime = (iso: string) =>
  new Intl.DateTimeFormat('uk-UA', {
    timeZone: 'Europe/Kyiv',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

const duration = (seconds: number) =>
  `${String(Math.floor(seconds / 60))} хв ${String(seconds % 60)} с`;

/** Minutes to a tenth, the Ukrainian way: «4,3». */
const minutes = (value: number) =>
  new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 }).format(value);

/** The rest of a Game Mode's numbers, past how many Games were started. */
function gameLine(game: GameModeCounts): string {
  const parts = [`завершено ${String(game.finished)}`, `не завершено ${String(game.unfinished)}`];
  if (game.wonPercent !== null) parts.push(`виграно ${String(game.wonPercent)} %`);
  if (game.medianSeconds !== null) parts.push(`медіана ${duration(game.medianSeconds)}`);
  if (game.totalSeconds > 0) parts.push(`разом ${duration(game.totalSeconds)}`);
  if (game.abandonedSeconds > 0) parts.push(`у покинутих ${duration(game.abandonedSeconds)}`);
  return parts.join(' · ');
}

/**
 * A screen's most tapped controls, each by its Ukrainian name or else its
 * test ID in code type, with how many taps each.
 */
const tapLine = (taps: ScreenTaps) =>
  taps.controls.map(({ key, count }, index) => {
    const name = controlName(key);
    return (
      <Fragment key={key}>
        {index > 0 && ' · '}
        {name ?? <span className="font-mono">{key}</span>} {String(count)}
      </Fragment>
    );
  });

/** The spans of the cards on the 12-column grid: full on phones, halves on tablets. */
const WIDE = 'col-span-12 min-[1100px]:col-span-7';
const NARROW = 'col-span-12 min-[1100px]:col-span-5';
const THIRD = 'col-span-12 min-[760px]:col-span-6 min-[1100px]:col-span-4';
const COUNTRIES = 'col-span-12 min-[1100px]:col-span-4';

/** Each Game Mode: how many Games were started, finished against not finished, the rest. */
function Games({
  games,
  name,
}: {
  readonly games: readonly GameModeCounts[];
  readonly name: (mode: string) => string;
}) {
  if (games.length === 0) {
    return (
      <p data-empty className="text-[13px] text-subtle">
        Немає даних
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-3.5">
      {games.map((game) => (
        <li key={game.mode} className="flex flex-col gap-1.5">
          <span className="flex justify-between gap-2.5 text-[13px] font-medium">
            <span className="truncate">{name(game.mode)}</span>
            <span className="font-mono text-xs text-muted-foreground tabular-nums">
              {game.started}
            </span>
          </span>
          <Stack
            parts={[
              { label: 'завершено', value: game.finished, gradient: 'mint' },
              { label: 'не завершено', value: game.unfinished, gradient: 'peach' },
            ]}
          />
          <span className="text-[11px] text-subtle">{gameLine(game)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The ids of the Editions read: the one chosen, or every Edition. */
async function editionIdsOf(edition: string | undefined): Promise<string[]> {
  return edition === undefined
    ? (await adminApi.editions()).editions.map(({ id }) => id)
    : [edition];
}

/** The A/B Feature Switches of the Editions read: those with a Rule of Variants. */
async function variantFeatures(edition: string | undefined): Promise<string[]> {
  const editionIds = await editionIdsOf(edition);
  const switches = await Promise.all(
    editionIds.map((editionId) => adminApi.switches({ editionId })),
  );
  const features = switches.flatMap(({ rules }) =>
    rules.filter(({ verdict }) => typeof verdict === 'object').map(({ feature }) => feature),
  );
  return [...new Set(features)];
}

/**
 * Аналітика: the reader counts, the Edition's aggregates from PostHog over
 * the period (time in the app, Games of each Game Mode, the most viewed screens and
 * features among them, the most tapped named controls of each screen), the Community
 * Counters, the landing site's visits («Лендинг»), and the result of each A/B
 * Feature Switch. A screen, Feature Switch or named control shows its Ukrainian
 * name, an unknown one its key, muted. Countries stay «Немає даних»: the app
 * sends no location; a tap names its screen and control only (ADR 0068).
 */
function Analytics() {
  const search = useSearch({ from: '__root__' });
  const editionId = search.edition ?? ALL_EDITIONS;
  const days = periodDays(search.period ?? DEFAULT_PERIOD, new Date());
  const overview = useQuery(analyticsQuery(editionId, days));
  const readers = useQuery(readerCountsQuery(editionId, days));
  const counters = useQuery({
    queryKey: ['counters', editionId],
    queryFn: () => adminApi.counters({ editionId }),
    retry: false,
  });
  // The Editions' questionnaire options name the counted answers.
  const cards = useQuery({
    queryKey: ['editionCards', search.edition],
    queryFn: async () =>
      Promise.all(
        (await editionIdsOf(search.edition)).map((id) => adminApi.editionCard({ editionId: id })),
      ),
    retry: false,
  });
  const features = useQuery({
    queryKey: ['variantFeatures', search.edition],
    queryFn: () => variantFeatures(search.edition),
    retry: false,
  });
  const data = overview.data;
  useHeroInfo(data === undefined ? {} : { status: `Останні дані за ${kyivTime(data.fetchedAt)}` });
  // The Editions' own titles name the Game Modes; a mode none names keeps its id.
  const modeNames = new Map(
    (cards.data ?? []).flatMap(({ gameModes }) => gameModes.map(({ id, name }) => [id, name])),
  );
  const taps = new Map((data?.taps ?? []).map((screen) => [screen.screen, screen]));
  return (
    <section aria-label="Аналітика" className="flex flex-col gap-5">
      {readers.isPending && (
        <Loading className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-[18px]">
          <SkeletonCard shape="figure" />
          <SkeletonCard shape="figure" />
          <SkeletonCard shape="figure" />
          <SkeletonCard shape="figure" />
        </Loading>
      )}
      {readers.data !== undefined && <ReaderCounts counts={readers.data} />}
      {readers.isError && <p className="text-sm text-destructive">Кількість читачів недоступна</p>}
      {overview.isError && <p className="text-sm text-destructive">PostHog недоступний</p>}
      {overview.isPending && (
        <Loading className="grid grid-cols-12 gap-[18px] max-[760px]:gap-3.5">
          <SkeletonCard shape="chart" className={WIDE} />
          <SkeletonCard shape="chart" className={NARROW} />
          <SkeletonCard shape="donut" className={THIRD} />
          <SkeletonCard shape="donut" className={THIRD} />
          <SkeletonCard shape="text" className={THIRD} />
        </Loading>
      )}
      {data !== undefined && (
        <div className="grid grid-cols-12 gap-[18px] max-[760px]:gap-3.5">
          <Panel label="Активні за днями" meta="PostHog" className={WIDE}>
            <DayArea rows={data.activeByDay} gradient="violet" />
          </Panel>
          <Panel
            label="Відвідини"
            meta="PostHog"
            className={NARROW}
            note={`Медіана відвідин: ${duration(data.medianVisitSeconds)}`}
          >
            <DayColumns rows={data.visitsByDay} />
          </Panel>
          <Panel label="Пристрої" meta="платформи" className={THIRD}>
            <DonutLegend rows={data.devices} />
          </Panel>
          <Panel label="Версії застосунку" meta="активні" className={THIRD}>
            <DonutLegend rows={data.appVersions} palette={['sky', 'gray', 'violet', 'mint']} />
          </Panel>
          <Panel
            label="Країни"
            meta="PostHog"
            className={COUNTRIES}
            note="Застосунок не надсилає локацію"
          >
            <HatchedNone />
          </Panel>
          <Panel
            label="Час у застосунку"
            meta="хв за днями"
            className={WIDE}
            note={
              data.minutesPerReader === null
                ? undefined
                : `У середньому ${minutes(data.minutesPerReader)} хв на активного читача за день`
            }
          >
            <DayArea rows={data.minutesByDay} gradient="sun" />
          </Panel>
          <Panel
            label="Ігри"
            meta="почали"
            className={NARROW}
            note={data.games.length > 0 ? 'Число в рядку: скільки Ігор почали' : undefined}
          >
            <Games games={data.games} name={(mode) => modeNames.get(mode) ?? mode} />
          </Panel>
          <BarList
            label="Екрани"
            meta="перегляди"
            className={THIRD}
            rows={data.screens}
            keyLabel={screenName}
          />
          <BarList
            label="Функції"
            meta="Feature Switches"
            className={THIRD}
            gradient="sky"
            rows={data.features}
            keyLabel={featureName}
          />
          <BarList
            label="Дотики"
            meta="екран · кнопки"
            className={THIRD}
            gradient="peach"
            rows={data.taps.map(({ screen, count }) => ({ key: screen, count }))}
            keyLabel={screenName}
            detail={(screen) => {
              const tapped = taps.get(screen);
              return tapped === undefined ? undefined : tapLine(tapped);
            }}
            note={
              data.taps.length > 0
                ? 'Число в рядку: дотики на екрані; під ним кнопки, які натискають найчастіше'
                : undefined
            }
          />
        </div>
      )}
      <LandingVisits days={days} />
      {counters.isPending && (
        <SkeletonCards shapes={['list', 'list']} className="min-[1100px]:grid-cols-2" />
      )}
      {counters.data !== undefined && (
        <CommunityCounters counters={counters.data} cards={cards.data ?? []} />
      )}
      {counters.isError && (
        <p className="text-sm text-destructive">Лічильники спільноти недоступні</p>
      )}
      {cards.isError && <p className="text-sm text-destructive">Назви відповідей недоступні</p>}
      <section aria-label="Варіанти" className="flex flex-col gap-3.5">
        <h2 className="font-display text-[28px] font-bold tracking-[-0.02em]">Варіанти</h2>
        {features.isError && <p className="text-sm text-destructive">Варіанти недоступні</p>}
        {features.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">Немає A/B-тестів</p>
        )}
        {features.isPending && (
          <SkeletonCards
            shapes={['bars', 'bars']}
            className="grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))]"
          />
        )}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] gap-[18px]">
          {(features.data ?? []).map((feature) => (
            <VariantResult key={feature} editionId={editionId} feature={feature} />
          ))}
        </div>
      </section>
    </section>
  );
}
