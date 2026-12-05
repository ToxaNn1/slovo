import {
  ALL_EDITIONS,
  type AnalyticsAudience,
  type GameModeCounts,
  type ScreenTaps,
} from '@slovo/contracts/admin-api';
import { useQuery } from '@tanstack/react-query';
import { Fragment } from 'react';
import { createFileRoute, Link, useSearch } from '@tanstack/react-router';

import { controlName, featureName, screenName } from '../analytics-names';
import { adminApi } from '../api';
import { formatReadTime } from '../format';
import { analyticsOverviewQuery, readerCountsQuery } from '../queries';
import { DayArea, DayColumns, DonutLegend } from '../components/analytics-charts';
import { BarList } from '../components/bar-list';
import { Stack } from '../components/charts';
import { Panel } from '../components/panel';
import { NoData } from '../components/no-data';
import { Loading, SkeletonCard, SkeletonCards } from '../components/ui/skeleton';
import { useHeroInfo } from '../hero-info';
import { CommunityCounters, QuestionnaireAnswers } from '../components/counters';
import { LandingVisits } from '../components/landing-visits';
import { ReaderCounts } from '../components/reader-counts';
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
  games: 'Ігри',
  screens: 'Екрани',
  onboarding: 'Онбординг і налаштування',
};

const [FIRST_TAB] = ANALYTICS_TABS;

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
const GRID = 'grid grid-cols-12 gap-[18px] max-[760px]:gap-3.5';

/** The Edition and the days every tab reads, from the global filters. */
function useFilters() {
  const search = useSearch({ from: '__root__' });
  return {
    edition: search.edition,
    editionId: search.edition ?? ALL_EDITIONS,
    days: periodDays(search.period ?? DEFAULT_PERIOD, new Date()),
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
  const { editionId, days } = useFilters();
  const overview = useQuery(analyticsOverviewQuery(editionId, days));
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
                ? undefined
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
        </div>
      )}
    </>
  );
}

/**
 * «Аудиторія»: from PostHog the devices, app versions, countries (an estimate
 * from the time zones: the app sends no location, ADR 0068), languages, time
 * zones, OS versions, screen sizes, Sign-ins and notifications; and the
 * landing site's visits («Лендинг»).
 */
function AudienceTab() {
  const { editionId, days } = useFilters();
  const audience = useQuery({
    queryKey: ['analyticsAudience', editionId, days],
    queryFn: () => adminApi.analyticsAudience({ editionId, ...days }),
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
          <BarList label="Мови" meta="читачі" rows={data.languages} className={THIRD} />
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
            keyLabel={(key) => SIGN_IN_METHODS[key]}
            className={THIRD}
          />
          <Panel label="Дозвіл на сповіщення" meta="читачі" className={THIRD}>
            <NotificationShare permission={data.notificationPermission} />
          </Panel>
          <BarList
            label="Відкриті сповіщення"
            meta="за видом"
            rows={data.notificationsOpened}
            keyLabel={(key) => NOTIFICATION_KINDS[key]}
            className={THIRD}
          />
        </div>
      )}
      <LandingVisits days={days} />
    </>
  );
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

/** «Вміст»: the Community Counters and the Words most counted, of all time. */
function ContentTab() {
  const { editionId } = useFilters();
  const content = useQuery({
    queryKey: ['analyticsContent', editionId],
    queryFn: () => adminApi.analyticsContent({ editionId }),
    retry: false,
  });
  return (
    <>
      {content.isPending && (
        <SkeletonCards shapes={['list', 'list']} className="min-[1100px]:grid-cols-2" />
      )}
      {content.data !== undefined && <CommunityCounters counters={content.data} />}
      {content.isError && (
        <p className="text-sm text-destructive">Лічильники спільноти недоступні</p>
      )}
    </>
  );
}

/** «Ігри»: the Games of each Game Mode, named by the Editions' titles. */
function GamesTab() {
  const { edition, editionId, days } = useFilters();
  const games = useQuery({
    queryKey: ['analyticsGames', editionId, days],
    queryFn: () => adminApi.analyticsGames({ editionId, ...days }),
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
  const { edition, editionId, days } = useFilters();
  const screens = useQuery({
    queryKey: ['analyticsScreens', editionId, days],
    queryFn: () => adminApi.analyticsScreens({ editionId, ...days }),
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
            <VariantResult key={feature} editionId={editionId} feature={feature} />
          ))}
        </div>
      </section>
    </>
  );
}

/** «Онбординг і налаштування»: the questionnaire answers, named by the Editions' options. */
function OnboardingTab() {
  const { edition, editionId } = useFilters();
  const onboarding = useQuery({
    queryKey: ['analyticsOnboarding', editionId],
    queryFn: () => adminApi.analyticsOnboarding({ editionId }),
    retry: false,
  });
  const cards = useEditionCards(edition);
  return (
    <>
      {onboarding.isPending && <SkeletonCards shapes={['list', 'list']} />}
      {onboarding.data !== undefined && (
        <QuestionnaireAnswers answers={onboarding.data.answers} cards={cards.data ?? []} />
      )}
      {onboarding.isError && (
        <p className="text-sm text-destructive">Відповіді анкети недоступні</p>
      )}
      {cards.isError && <p className="text-sm text-destructive">Назви відповідей недоступні</p>}
    </>
  );
}

const TAB_BODIES: Readonly<Record<AnalyticsTab, () => React.JSX.Element>> = {
  overview: OverviewTab,
  audience: AudienceTab,
  content: ContentTab,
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
  return (
    <section aria-label="Аналітика" className="flex flex-col gap-5">
      <div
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
