import { ALL_EDITIONS, type GameModeCounts, type ScreenTaps } from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { Fragment } from 'react';
import { createFileRoute, useSearch } from '@tanstack/react-router';

import { controlName, featureName, screenName } from '../analytics-names';
import { adminApi } from '../api';
import { analyticsQuery, readerCountsQuery } from '../queries';
import { BarList } from '../components/bar-list';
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

/** A day `YYYY-MM-DD` as `DD.MM`. */
const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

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
  // The Editions' own titles name the Game Modes; a mode none names keeps its id.
  const modeNames = new Map(
    (cards.data ?? []).flatMap(({ gameModes }) => gameModes.map(({ id, name }) => [id, name])),
  );
  const games = new Map((data?.games ?? []).map((game) => [game.mode, game]));
  const taps = new Map((data?.taps ?? []).map((screen) => [screen.screen, screen]));
  return (
    <section aria-label="Аналітика" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        {data !== undefined && (
          <p className="text-sm text-muted-foreground">
            Останні дані за {kyivTime(data.fetchedAt)}
          </p>
        )}
      </div>
      {readers.data !== undefined && <ReaderCounts counts={readers.data} />}
      {readers.isError && <p className="text-sm text-destructive">Кількість читачів недоступна</p>}
      {overview.isError && <p className="text-sm text-destructive">PostHog недоступний</p>}
      {overview.isPending && <p className="text-sm text-muted-foreground">Завантаження…</p>}
      {data !== undefined && (
        <div className="grid gap-4 md:grid-cols-2">
          <BarList label="Активні за днями" rows={data.activeByDay} keyLabel={shortDay} />
          <BarList
            label="Відвідини"
            rows={data.visitsByDay}
            keyLabel={shortDay}
            note={`Медіана відвідин: ${duration(data.medianVisitSeconds)}`}
          />
          <BarList label="Країни" rows={[]} />
          <BarList label="Пристрої" rows={data.devices} />
          <BarList label="Версії застосунку" rows={data.appVersions} />
          <BarList
            label="Час у застосунку"
            rows={data.minutesByDay}
            keyLabel={shortDay}
            note={
              data.minutesPerReader === null
                ? undefined
                : `У середньому ${minutes(data.minutesPerReader)} хв на активного читача за день`
            }
          />
          <BarList
            label="Ігри"
            rows={data.games.map(({ mode, started }) => ({ key: mode, count: started }))}
            keyLabel={(mode) => modeNames.get(mode) ?? mode}
            detail={(mode) => {
              const game = games.get(mode);
              return game === undefined ? undefined : gameLine(game);
            }}
            note={data.games.length > 0 ? 'Число в рядку: скільки Ігор почали' : undefined}
          />
          <BarList label="Екрани" rows={data.screens} keyLabel={screenName} />
          <BarList label="Функції" rows={data.features} keyLabel={featureName} />
          <BarList
            label="Дотики"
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
      {counters.data !== undefined && (
        <CommunityCounters counters={counters.data} cards={cards.data ?? []} />
      )}
      {counters.isError && (
        <p className="text-sm text-destructive">Лічильники спільноти недоступні</p>
      )}
      {cards.isError && <p className="text-sm text-destructive">Назви відповідей недоступні</p>}
      <div className="flex flex-col gap-3">
        <h2 className="font-display text-[15px] font-medium">Варіанти</h2>
        {features.isError && <p className="text-sm text-destructive">Варіанти недоступні</p>}
        {features.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">Немає A/B-тестів</p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          {(features.data ?? []).map((feature) => (
            <VariantResult key={feature} editionId={editionId} feature={feature} />
          ))}
        </div>
      </div>
    </section>
  );
}
