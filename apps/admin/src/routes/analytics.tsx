import { ownValue } from '@slovo/contracts';
import {
  ALL_EDITIONS,
  type AnalyticsAudience,
  type AnalyticsCount,
  type AnalyticsOverview,
  type GameModeCounts,
  type ScreenTaps,
} from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { Fragment, useEffect, useRef } from 'react';
import { createFileRoute, Link, useSearch } from '@tanstack/react-router';

import { countText, countWord, type CountForms } from '../count';
import { controlName, featureName, pickModeName, screenName } from '../analytics-names';
import { adminApi } from '../api';
import { formatReadTime } from '../format';
import { analyticsOverviewQuery, postHogScopeOf, readerCountsQuery } from '../queries';
import { usePlatform, useReaders } from '../readers-filter';
import { DayArea, DayColumns, DonutLegend } from '../components/analytics-charts';
import { BarList } from '../components/bar-list';
import { Stack } from '../components/charts';
import { Panel } from '../components/panel';
import { NO_DATA, NoData } from '../components/no-data';
import { Loading, SkeletonCard, SkeletonCards } from '../components/ui/skeleton';
import { useHeroInfo } from '../hero-info';
import { CommunityCounters, countersCounted, QuestionnaireAnswers } from '../components/counters';
import { ContentUse } from '../components/content-use';
import { LandingVisits } from '../components/landing-visits';
import { ContentLists } from '../components/content-lists';
import { EntryUse } from '../components/entry-use';
import { WordsNotFound } from '../components/words-not-found';
import { NpsScores, OnboardingFunnel, SettingChoices } from '../components/onboarding-choices';
import { PickChoices } from '../components/pick-choices';
import { ReaderCounts } from '../components/reader-counts';
import { ReaderSnapshots } from '../components/reader-snapshots';
import { VariantResult } from '../components/variant-result';
import { cn } from '../lib/utils';
import {
  ANALYTICS_TABS,
  DEFAULT_PERIOD,
  KeptOnFilterChangeSchema,
  periodDays,
  type AnalyticsTab,
} from '../filters';

export const Route = createFileRoute('/analytics')({
  validateSearch: (search) => KeptOnFilterChangeSchema.parse(search),
  component: Analytics,
});

/** The name of each tab, as the Власник reads it. */
const TAB_NAMES: Readonly<Record<AnalyticsTab, string>> = {
  overview: 'Огляд',
  audience: 'Аудиторія',
  content: 'Вміст',
  habits: 'Звички й поступ',
  games: 'Ігри',
  screens: 'Екрани',
  onboarding: 'Онбординг і налаштування',
};

const [FIRST_TAB] = ANALYTICS_TABS;

/** A time without its empty parts: «53 с», «4 хв», «1 хв 32 с», «1 год 5 хв». */
function duration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const parts: [number, string][] = [
    [hours, 'год'],
    [Math.floor((seconds % 3600) / 60), 'хв'],
    // Past an hour the seconds say nothing.
    [hours > 0 ? 0 : seconds % 60, 'с'],
  ];
  const shown = parts.filter(([value]) => value > 0);
  return shown.length === 0
    ? '0 с'
    : shown.map(([value, unit]) => `${String(value)} ${unit}`).join(' ');
}

/** Minutes to a tenth, the Ukrainian way: «4,3». */
const minutes = (value: number) =>
  new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 }).format(value);

const ENTRY_FORMS: CountForms = { one: 'запис', few: 'записи', many: 'записів', other: 'запису' };

/** An average count of Entries to a tenth, with its Ukrainian form: «4 записи», «5,8 запису». */
const entries = (value: number) => {
  const shown = Math.round(value * 10) / 10;
  return `${minutes(shown)} ${countWord(shown, ENTRY_FORMS)}`;
};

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
const tapLine = (taps: ScreenTaps, categoryNames: ReadonlyMap<string, string>) =>
  taps.controls.map(({ key, count }, index) => {
    const name = controlName(key, categoryNames);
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
const QUARTER = 'col-span-12 min-[760px]:col-span-6 min-[1100px]:col-span-3';
const GRID = 'grid grid-cols-12 gap-[18px] max-[760px]:gap-3.5';

/**
 * The Edition and the days every tab reads, from the global filters, and the
 * scope of every PostHog read: those, the readers and the platform chosen.
 */
function useFilters() {
  const search = useSearch({ from: '__root__' });
  const readers = useReaders();
  const platform = usePlatform();
  const editionId = search.edition ?? ALL_EDITIONS;
  const days = periodDays(search.period ?? DEFAULT_PERIOD, new Date());
  return {
    edition: search.edition,
    editionId,
    days,
    readers,
    platform,
    scope: postHogScopeOf(editionId, days, readers, platform),
  };
}

/** Names in the hero when the tab's PostHog read was read. */
function useReadTime(fetchedAt: string | undefined) {
  useHeroInfo(
    fetchedAt === undefined ? {} : { status: `Останні дані за ${formatReadTime(fetchedAt)}` },
  );
}

const PostHogDown = () => <p className="text-sm text-destructive">PostHog недоступний</p>;

/** Each Game Mode: how many Games were started, finished against not finished, the rest. */
function Games({
  games,
  name,
}: {
  readonly games: readonly GameModeCounts[];
  readonly name: (mode: string) => string;
}) {
  if (games.length === 0) return <NoData />;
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
            label={name(game.mode)}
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

/** The Edition cards of the Editions read: their titles name the Game Modes and the answers. */
function useEditionCards(edition: string | undefined) {
  return useQuery({
    queryKey: ['editionCards', edition],
    queryFn: async () =>
      Promise.all(
        (await editionIdsOf(edition)).map((id) => adminApi.editionCard({ editionId: id })),
      ),
    retry: false,
  });
}

/** «Огляд»: the reader counts, the active people, the Відвідини and the time in the app. */
function OverviewTab() {
  const { editionId, days, scope } = useFilters();
  const overview = useQuery(analyticsOverviewQuery(scope));
  const readers = useQuery(readerCountsQuery(editionId, days));
  const data = overview.data;
  useReadTime(data?.fetchedAt);
  return (
    <>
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
      {overview.isError && <PostHogDown />}
      {overview.isPending && (
        <Loading className={GRID}>
          <SkeletonCard shape="chart" className={WIDE} />
          <SkeletonCard shape="chart" className={NARROW} />
          <SkeletonCard shape="chart" className="col-span-12" />
        </Loading>
      )}
      {data !== undefined && (
        <div className={GRID}>
          <Panel label="Активні за днями" meta="PostHog" className={WIDE}>
            <DayArea rows={data.activeByDay} gradient="violet" />
          </Panel>
          <Panel
            label="Відвідини"
            meta="PostHog"
            className={NARROW}
            note={
              data.visitsByDay.length === 0
                ? `Медіана відвідин: ${NO_DATA}`
                : `Медіана відвідин: ${duration(data.medianVisitSeconds)}`
            }
          >
            <DayColumns rows={data.visitsByDay} />
          </Panel>
          <Panel
            label="Час у застосунку"
            meta="хв за днями"
            className="col-span-12"
            note={
              data.minutesPerReader === null
                ? undefined
                : `У середньому ${minutes(data.minutesPerReader)} хв на активного читача за день`
            }
          >
            <DayArea rows={data.minutesByDay} gradient="sun" />
          </Panel>
          <Panel label="Утримання" meta="за тижнем перших відвідин" className={WIDE}>
            <RetentionTable cohorts={data.retention} />
          </Panel>
          <Panel
            label="Записи за одні відвідини"
            meta="середнє"
            className={NARROW}
            note={
              data.entriesPerVisit === null
                ? undefined
                : `У середньому ${entries(data.entriesPerVisit)} за одні відвідини`
            }
          >
            {data.entriesPerVisit === null ? (
              <NoData />
            ) : (
              <>
                <DayArea
                  rows={data.entriesPerVisitByDay.map(({ key, average }) => ({
                    key,
                    count: average,
                  }))}
                  gradient="mint"
                />
                <p className="text-xs text-subtle">
                  Середнє: переглянуті записи, поділені на відвідини, бо події не знають своїх
                  відвідин
                </p>
              </>
            )}
          </Panel>
          <BarList
            label="Звідки відкривають"
            meta="відкриття"
            rows={data.openings}
            keyLabel={(key) => ownValue(ENTRY_POINTS, key)}
            detail={(key) => openingShare(data.openings, key)}
            className="col-span-12"
          />
        </div>
      )}
    </>
  );
}

/** The name of each entry point the app is opened from, as the Власник reads it. */
const ENTRY_POINTS: Readonly<Record<string, string>> = {
  icon: 'Іконка',
  widget: 'Віджет',
  notification: 'Сповіщення',
  collectionLink: 'Посилання на добірку',
};

/** The share of the openings from one entry point, in whole percent. */
function openingShare(openings: AnalyticsOverview['openings'], key: string): string {
  const total = openings.reduce((sum, { count }) => sum + count, 0);
  const count = openings.find((row) => row.key === key)?.count ?? 0;
  return `${String(Math.round((count / total) * 100))} % відкриттів`;
}

/** A week's Monday `YYYY-MM-DD` as `DD.MM`. */
const shortWeek = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

/** A retention share, or nothing for a day not reached yet. */
const share = (percent: number | null) => (percent === null ? '' : `${String(percent)} %`);

/** The first-Visit weeks: the readers of each and the share active on day 1, 7 and 30. */
function RetentionTable({ cohorts }: { readonly cohorts: AnalyticsOverview['retention'] }) {
  if (cohorts.length === 0) return <NoData />;
  const head = 'px-2 pb-1 font-normal';
  const cell = 'px-2 py-1 font-mono';
  return (
    <table className="w-full text-left text-[13px]">
      <thead className="text-xs text-subtle">
        <tr>
          <th className={head}>Тиждень перших відвідин</th>
          <th className={head}>Читачі</th>
          <th className={head}>День 1</th>
          <th className={head}>День 7</th>
          <th className={head}>День 30</th>
        </tr>
      </thead>
      <tbody>
        {cohorts.map(({ week, readers, day1, day7, day30 }) => (
          <tr key={week}>
            <td className={cell}>{shortWeek(week)}</td>
            <td className={cell}>{readers}</td>
            <td className={cell}>{share(day1)}</td>
            <td className={cell}>{share(day7)}</td>
            <td className={cell}>{share(day30)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * «Аудиторія»: from PostHog the devices, app versions, countries (an estimate
 * from the time zones: the app sends no location, ADR 0068), languages, time
 * zones, OS versions, screen sizes, Sign-ins and notifications; and the
 * landing site's visits («Лендинг»).
 */
function AudienceTab() {
  const { days, scope } = useFilters();
  const audience = useQuery({
    queryKey: ['analyticsAudience', scope],
    queryFn: () => adminApi.analyticsAudience(scope),
    retry: false,
  });
  const data = audience.data;
  useReadTime(data?.fetchedAt);
  return (
    <>
      {audience.isError && <PostHogDown />}
      {audience.isPending && (
        <Loading className={GRID}>
          <SkeletonCard shape="donut" className={THIRD} />
          <SkeletonCard shape="donut" className={THIRD} />
          <SkeletonCard shape="text" className={THIRD} />
        </Loading>
      )}
      {data !== undefined && (
        <div className={GRID}>
          <Panel label="Пристрої" meta="платформи" className={THIRD}>
            <DonutLegend rows={data.devices} />
          </Panel>
          <Panel label="Версії застосунку" meta="активні" className={THIRD}>
            <DonutLegend rows={data.appVersions} palette={['sky', 'gray', 'violet', 'mint']} />
          </Panel>
          <BarList
            label="Країни"
            meta="читачі"
            rows={data.countries}
            note="Оцінка за часовим поясом"
            className={THIRD}
          />
          <BarList label="Мови" meta="читачі" rows={byLanguage(data.languages)} className={THIRD} />
          <BarList
            label="Часові пояси"
            meta="читачі"
            rows={data.timeZones}
            mono
            className={THIRD}
          />
          <BarList label="Версії системи" meta="читачі" rows={data.osVersions} className={THIRD} />
          <BarList
            label="Розміри екрана"
            meta="точки"
            rows={data.screenSizes}
            mono
            className={THIRD}
          />
          <BarList
            label="Входи"
            meta="за способом"
            rows={data.signIns}
            keyLabel={(key) => ownValue(SIGN_IN_METHODS, key)}
            className={THIRD}
          />
          <Panel label="Дозвіл на сповіщення" meta="читачі" className={THIRD}>
            <NotificationShare permission={data.notificationPermission} />
          </Panel>
          <BarList
            label="Відкриті сповіщення"
            meta="за видом"
            rows={data.notificationsOpened}
            keyLabel={(key) => ownValue(NOTIFICATION_KINDS, key)}
            className={THIRD}
          />
        </div>
      )}
      <LandingVisits days={days} />
    </>
  );
}

const languages = new Intl.DisplayNames(['uk'], { type: 'language' });

/** The phones' locales as languages, the most first: `uk-UA` and `uk-PL` are both «українська». */
function byLanguage(locales: readonly AnalyticsCount[]): AnalyticsCount[] {
  const counts = new Map<string, number>();
  for (const { key, count } of locales) {
    const name = languageName(key);
    counts.set(name, (counts.get(name) ?? 0) + count);
  }
  return [...counts]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, 'uk'));
}

/** A locale's language in Ukrainian, or the locale itself when it names none. */
function languageName(locale: string): string {
  try {
    return languages.of(locale.split(/[-_]/)[0] ?? locale) ?? locale;
  } catch {
    return locale;
  }
}

/** The name of each Sign-in method, as the Власник reads it. */
const SIGN_IN_METHODS: Readonly<Record<string, string>> = {
  signInCode: 'Код на пошту',
  google: 'Google',
  apple: 'Apple',
};

/** The name of each kind of notification, as the Власник reads it. */
const NOTIFICATION_KINDS: Readonly<Record<string, string>> = {
  word: 'Слово',
  evening: 'Вечірнє',
  farewell: 'Прощальне',
};

/** The share of the readers who allowed notifications among those who answered. */
function NotificationShare({
  permission,
}: {
  readonly permission: AnalyticsAudience['notificationPermission'];
}) {
  if (permission === null) return <NoData />;
  const { allowed, answered } = permission;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-3xl font-semibold tabular-nums">
        {`${String(Math.round((allowed / answered) * 100))} %`}
      </span>
      <span className="text-[13px] text-subtle">{`${String(allowed)} з ${String(answered)}, хто відповів`}</span>
    </div>
  );
}

/** «Вміст»: the Community Counters and the Words most counted, over the period. */
function ContentTab() {
  const { editionId, days, scope } = useFilters();
  const content = useQuery({
    queryKey: ['analyticsContent', editionId, days],
    queryFn: () => adminApi.analyticsContent({ editionId, ...days }),
    retry: false,
  });
  const use = useQuery({
    queryKey: ['analyticsContentUse', scope],
    queryFn: () => adminApi.analyticsContentUse(scope),
    retry: false,
  });
  useReadTime(use.data?.fetchedAt);
  return (
    <>
      {content.isPending && (
        <SkeletonCards shapes={['list', 'list']} className="min-[1100px]:grid-cols-2" />
      )}
      {content.data !== undefined && countersCounted(content.data) && (
        <CommunityCounters counters={content.data} from={days.from} />
      )}
      {/* An empty Counters card and the Words not found sit in the grid of the lists. */}
      {content.data === undefined ? (
        <WordsNotFound editionId={editionId} days={days} />
      ) : (
        <EntryUse
          content={content.data}
          lead={
            countersCounted(content.data) ? undefined : (
              <CommunityCounters counters={content.data} from={days.from} />
            )
          }
        >
          <WordsNotFound editionId={editionId} days={days} />
        </EntryUse>
      )}
      {content.isError && (
        <p className="text-sm text-destructive">Лічильники спільноти недоступні</p>
      )}
      {use.isError && <PostHogDown />}
      {use.isPending && (
        <SkeletonCards shapes={['list', 'list', 'list']} className="min-[1100px]:grid-cols-3" />
      )}
      {use.data !== undefined && <ContentUse use={use.data} />}
      <ContentLists editionId={editionId} days={days} />
    </>
  );
}

/** «Ігри»: the Games of each Game Mode, named by the Editions' titles. */
function GamesTab() {
  const { edition, scope } = useFilters();
  const games = useQuery({
    queryKey: ['analyticsGames', scope],
    queryFn: () => adminApi.analyticsGames(scope),
    retry: false,
  });
  const choices = useQuery({
    queryKey: ['analyticsPickChoices', scope],
    queryFn: () => adminApi.analyticsPickChoices(scope),
    retry: false,
  });
  const cards = useEditionCards(edition);
  const data = games.data;
  useReadTime(data?.fetchedAt);
  // A mode no Edition names keeps its id.
  const modeNames = new Map(
    (cards.data ?? []).flatMap(({ gameModes }) => gameModes.map(({ id, name }) => [id, name])),
  );
  return (
    <>
      {games.isError && <PostHogDown />}
      {games.isPending && (
        <Loading className={GRID}>
          <SkeletonCard shape="text" className="col-span-12" />
        </Loading>
      )}
      {data !== undefined && (
        <div className={GRID}>
          <Panel
            label="Ігри"
            meta="почали"
            className="col-span-12"
            note={data.games.length > 0 ? 'Число в рядку: скільки Ігор почали' : undefined}
          >
            <Games games={data.games} name={(mode) => modeNames.get(mode) ?? mode} />
          </Panel>
          {choices.data !== undefined && (
            <PickChoices
              choices={choices.data}
              name={(mode) => modeNames.get(mode) ?? pickModeName(mode) ?? mode}
            />
          )}
          {choices.isError && (
            <p className="col-span-12 text-sm text-destructive">Вибір відповіді недоступний</p>
          )}
        </div>
      )}
    </>
  );
}

/**
 * «Екрани»: the most viewed screens and features, the most tapped named
 * controls of each screen, each by its Ukrainian name or else its key, muted
 * (a tap names its screen and control only, ADR 0068), and the result of each
 * A/B Feature Switch.
 */
function ScreensTab() {
  const { edition, editionId, readers, platform, scope } = useFilters();
  const screens = useQuery({
    queryKey: ['analyticsScreens', scope],
    queryFn: () => adminApi.analyticsScreens(scope),
    retry: false,
  });
  const features = useQuery({
    queryKey: ['variantFeatures', edition],
    queryFn: () => variantFeatures(edition),
    retry: false,
  });
  const data = screens.data;
  useReadTime(data?.fetchedAt);
  const taps = new Map((data?.taps ?? []).map((screen) => [screen.screen, screen]));
  // A control tapped on a Category or a Game Mode keeps its name, so its rows tell apart.
  const cards = useEditionCards(edition);
  const categoryNames = new Map(
    (cards.data ?? []).flatMap(({ categories, correctionCategories, gameModes }) => [
      ...[...categories, ...correctionCategories].map(
        ({ id, displayName }) => [id, displayName] as const,
      ),
      ...gameModes.map(({ id, name }) => [id, name] as const),
    ]),
  );
  return (
    <>
      {screens.isError && <PostHogDown />}
      {screens.isPending && (
        <Loading className={GRID}>
          <SkeletonCard shape="text" className={THIRD} />
          <SkeletonCard shape="text" className={THIRD} />
          <SkeletonCard shape="text" className={THIRD} />
        </Loading>
      )}
      {data !== undefined && (
        <div className={GRID}>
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
              return tapped === undefined ? undefined : tapLine(tapped, categoryNames);
            }}
            note={
              data.taps.length > 0
                ? 'Число в рядку: дотики на екрані; під ним кнопки, які натискають найчастіше'
                : undefined
            }
          />
        </div>
      )}
      <section aria-label="Варіанти" className="flex flex-col gap-3.5">
        <h2 className="font-display text-[28px] font-bold tracking-[-0.02em]">Варіанти</h2>
        {features.isError && <p className="text-sm text-destructive">Варіанти недоступні</p>}
        {features.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Тут з’являться A/B-тести. Запустити: Перемикачі → правило з варіантами
          </p>
        )}
        {features.isPending && (
          <SkeletonCards
            shapes={['bars', 'bars']}
            className="grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))]"
          />
        )}
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(420px,100%),1fr))] gap-[18px]">
          {(features.data ?? []).map((feature) => (
            <VariantResult
              key={feature}
              editionId={editionId}
              readers={readers}
              platform={platform}
              feature={feature}
            />
          ))}
        </div>
      </section>
    </>
  );
}

/**
 * «Онбординг і налаштування»: the onboarding funnel, the settings chosen and
 * the NPS over the period, and the questionnaire answers, named by the
 * Editions' options.
 */
function OnboardingTab() {
  const { edition, editionId, days, scope } = useFilters();
  const onboarding = useQuery({
    queryKey: ['analyticsOnboarding', editionId, days],
    queryFn: () => adminApi.analyticsOnboarding({ editionId, ...days }),
    retry: false,
  });
  const choices = useQuery({
    queryKey: ['analyticsOnboardingChoices', scope],
    queryFn: () => adminApi.analyticsOnboardingChoices(scope),
    retry: false,
  });
  const cards = useEditionCards(edition);
  useReadTime(choices.data?.fetchedAt);
  return (
    <>
      {choices.isError && <PostHogDown />}
      {choices.isPending && (
        <Loading className={GRID}>
          <SkeletonCard shape="text" className={THIRD} />
          <SkeletonCard shape="text" className={THIRD} />
          <SkeletonCard shape="text" className={THIRD} />
        </Loading>
      )}
      {choices.data !== undefined && (
        <div className={GRID}>
          <OnboardingFunnel funnel={choices.data.funnel} className={THIRD} />
          <SettingChoices
            settings={choices.data.settings}
            cards={cards.data ?? []}
            className={THIRD}
          />
          <NpsScores nps={choices.data.nps} className={THIRD} />
          <Panel label="Час сповіщень" meta="зміни" className={THIRD}>
            {choices.data.notificationHours.length === 0 ? (
              <NoData />
            ) : (
              <ul aria-label="Години" className="flex flex-col gap-1.5 text-[13px] font-medium">
                {choices.data.notificationHours.map(({ hour, word, reminder }) => (
                  <li key={hour} className="flex justify-between gap-2.5 tabular-nums">
                    <span>{`${pad(hour)}:00`}</span>
                    <span className="text-muted-foreground">
                      {`Слово ${String(word)} · Нагадування ${String(reminder)}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
      {onboarding.isPending && <SkeletonCards shapes={['list', 'list']} />}
      {onboarding.data !== undefined && (
        <QuestionnaireAnswers
          answers={onboarding.data.answers}
          countedFrom={onboarding.data.countedFrom}
          from={days.from}
          cards={cards.data ?? []}
        />
      )}
      {onboarding.isError && (
        <p className="text-sm text-destructive">Відповіді анкети недоступні</p>
      )}
      {cards.isError && <p className="text-sm text-destructive">Назви відповідей недоступні</p>}
    </>
  );
}

/** A Daily Goal as the Власник reads it: «Без цілі» or «25 слів». */
function goalName(key: string): string {
  if (key === 'none') return 'Без цілі';
  return `${key} ${countWord(Number(key), { one: 'слово', few: 'слова', many: 'слів' })}`;
}

const MARKS: Readonly<Record<string, string>> = { known: 'Знаю', unknown: 'Не знаю' };

/** How many Quick Questions were answered, and the share right: «180 відповідей · правильних 72 %». */
function quickQuestionsLine({
  answered,
  rightPercent,
}: {
  answered: number;
  rightPercent: number;
}) {
  const answers = countText(answered, { one: 'відповідь', few: 'відповіді', many: 'відповідей' });
  return `${answers} · правильних ${String(rightPercent)} %`;
}

/** The middle half of the Daily Crossword's Solve times: «Половина розв’язків — від 1 хв 32 с до 4 хв 0 с · 24 розв’язки». */
function crosswordSpreadLine({
  solves,
  lowerSeconds,
  upperSeconds,
}: {
  solves: number;
  lowerSeconds: number;
  upperSeconds: number;
}) {
  const count = countText(solves, { one: 'розв’язок', few: 'розв’язки', many: 'розв’язків' });
  return `Половина розв’язків — від ${duration(lowerSeconds)} до ${duration(upperSeconds)} · ${count}`;
}

const pad = (hour: number) => String(hour).padStart(2, '0');

/**
 * «Звички й поступ»: the Daily Goals, the Streaks, the progress, the learning
 * and the Moods over the period, each card «Немає даних» while its event
 * never came.
 */
function HabitsTab() {
  const { scope } = useFilters();
  const habits = useQuery({
    queryKey: ['analyticsHabits', scope],
    queryFn: () => adminApi.analyticsHabits(scope),
    retry: false,
  });
  const data = habits.data;
  useReadTime(data?.fetchedAt);
  const byDay = (label: string, rows: readonly AnalyticsCount[]) => (
    <Panel label={label} meta="за днями" className={THIRD}>
      <DayColumns rows={rows} />
    </Panel>
  );
  return (
    <>
      {habits.isError && <PostHogDown />}
      {habits.isPending && (
        <Loading className={GRID}>
          <SkeletonCard shape="list" className={WIDE} />
          <SkeletonCard shape="text" className={NARROW} />
          <SkeletonCard shape="text" className={THIRD} />
          <SkeletonCard shape="text" className={THIRD} />
          <SkeletonCard shape="text" className={THIRD} />
        </Loading>
      )}
      {data !== undefined && (
        <div className={GRID}>
          <BarList
            label="Щоденна ціль"
            meta="читачі"
            rows={data.dailyGoalsChosen}
            keyLabel={goalName}
            className={WIDE}
          />
          <Panel label="Ціль виконано" meta="за днями" className={NARROW}>
            <DayColumns rows={data.dailyGoalsMetByDay} />
          </Panel>
          {byDay('Серію обірвано', data.streaksBrokenByDay)}
          {byDay('Заморозки використано', data.freezesUsedByDay)}
          {byDay('Перерви почато', data.breaksStartedByDay)}
          <BarList
            label="Рівні"
            meta="читачі"
            rows={data.levelsReached}
            keyLabel={(key) => `Рівень ${key}`}
            className={THIRD}
          />
          <BarList
            label="Значки"
            meta="читачі"
            rows={data.badgesEarned}
            keyLabel={() => undefined}
            className={THIRD}
          />
          {byDay('Кросворд дня розв’язано', data.dailyCrosswordsByDay)}
          <Panel label="Час кросворда дня" meta="розв’язки" className={THIRD}>
            {data.dailyCrosswordTime === null ? (
              <NoData />
            ) : (
              <div className="flex flex-col gap-1.5 text-[13px] font-medium tabular-nums">
                <p>{`Медіана ${duration(data.dailyCrosswordTime.medianSeconds)}`}</p>
                <p className="text-muted-foreground">
                  {crosswordSpreadLine(data.dailyCrosswordTime)}
                </p>
              </div>
            )}
          </Panel>
          <BarList
            label="Відповіді на повторення"
            meta="позначки"
            rows={data.reviewAnswers}
            keyLabel={(key) => ownValue(MARKS, key)}
            className={THIRD}
          />
          <Panel label="Швидкі питання" meta="відповіді" className={THIRD}>
            {data.quickQuestions === null ? (
              <NoData />
            ) : (
              <p className="text-[13px] font-medium tabular-nums">
                {quickQuestionsLine(data.quickQuestions)}
              </p>
            )}
          </Panel>
          <BarList
            label="Настрій обрано"
            meta="рази"
            rows={data.moodsChosen}
            keyLabel={() => undefined}
            className={THIRD}
          />
          {byDay('Настрій знято', data.moodsUnpickedByDay)}
          {byDay('Настрій пропущено', data.moodsSkippedByDay)}
          <ReaderSnapshots scope={scope} className={QUARTER} />
        </div>
      )}
    </>
  );
}

const TAB_BODIES: Readonly<Record<AnalyticsTab, () => React.JSX.Element>> = {
  overview: OverviewTab,
  audience: AudienceTab,
  content: ContentTab,
  habits: HabitsTab,
  games: GamesTab,
  screens: ScreensTab,
  onboarding: OnboardingTab,
};

/**
 * Аналітика in tabs, each reading only its own cards. The tab is in the URL
 * beside the Edition and the period, so a reload or a link keeps it.
 */
function Analytics() {
  const tab = Route.useSearch().tab ?? FIRST_TAB;
  const Body = TAB_BODIES[tab];
  const tabs = useRef<HTMLDivElement>(null);
  // On a phone the tab row scrolls sideways: the tab chosen, say from a link, comes into view.
  useEffect(() => {
    tabs.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tab]);
  return (
    <section aria-label="Аналітика" className="flex flex-col gap-5">
      <div
        ref={tabs}
        role="tablist"
        aria-label="Вкладки аналітики"
        className="flex flex-wrap gap-1 self-start rounded-[18px] border border-surface-line bg-surface p-[5px] text-[13px] font-medium backdrop-blur-[18px] max-[760px]:max-w-full max-[760px]:flex-nowrap max-[760px]:overflow-x-auto"
      >
        {ANALYTICS_TABS.map((each) => (
          <Link
            key={each}
            to="/analytics"
            role="tab"
            aria-selected={each === tab}
            search={(previous) => ({ ...previous, tab: each === FIRST_TAB ? undefined : each })}
            className={cn(
              'rounded-[13px] px-[15px] py-[9px] whitespace-nowrap no-underline',
              each === tab
                ? 'bg-surface-solid font-semibold text-foreground shadow-[0_6px_16px_rgb(106_69_232/0.12)]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {TAB_NAMES[each]}
          </Link>
        ))}
      </div>
      <div role="tabpanel" aria-label={TAB_NAMES[tab]} className="flex flex-col gap-5">
        <Body />
      </div>
    </section>
  );
}
