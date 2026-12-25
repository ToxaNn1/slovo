import { useQuery } from '@tanstack/react-query';
import { Link, useMatchRoute, useNavigate, useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import {
  DEFAULT_PERIOD,
  FILTERS_OFF_HINT,
  FiltersSchema,
  KeptOnFilterChangeSchema,
  PERIOD_LABELS,
  PERIODS,
  PLATFORM_LABELS,
  PLATFORMS,
  QUALITY_CAP_HINT,
  QUALITY_DAY_LABEL,
  qualityPeriod,
  READERS,
  READERS_LABELS,
} from '../filters';
import { usePlatform, useReaders } from '../readers-filter';
import { editionsQuery } from '../queries';
import { useWide } from '../screen-width';
import { sectionsOf } from '../sections';
import { useQueueBatches } from './content-queue/queries';
import { Button } from './ui/button';
import { SilkSelect } from './ui/silk-select';

const ALL_EDITIONS = '';

/** Writes a change of the global filters to the URL. */
function useChooseFilters() {
  const navigate = useNavigate();
  return (patch: Record<string, string | undefined>) =>
    void navigate({
      to: '.',
      search: (previous) => ({
        ...KeptOnFilterChangeSchema.parse(previous),
        ...FiltersSchema.parse({ ...previous, ...patch }),
      }),
    });
}

const WORDMARK =
  'inline-block -skew-x-6 font-word text-[22px] leading-none font-black tracking-[-0.03em]';

/**
 * The admin's mark: the SLOVO wordmark of the site, a link to Огляд in the
 * top bar and plain text where there is no router (the sign-in screen).
 */
export function Logo({ link = true }: { readonly link?: boolean }) {
  if (!link) {
    return <span className={`${WORDMARK} flex-none`}>SLOVO</span>;
  }
  return (
    <Link
      to="/"
      search={(previous) => FiltersSchema.parse(previous)}
      aria-label="SLOVO — Огляд"
      className={`${WORDMARK} mr-2 flex-none px-1.5 text-foreground no-underline`}
    >
      SLOVO
    </Link>
  );
}

/**
 * The sections of the role as pills; a link keeps the global filters of the
 * URL. Контент counts the Агент batches not reviewed yet for the Edition filter.
 */
function SectionNav({ role }: { readonly role: 'owner' | 'admin' }) {
  const open = useQueueBatches().data?.batches.length ?? 0;
  return (
    <nav
      aria-label="Розділи"
      className="flex flex-1 gap-0.5 overflow-x-auto [scrollbar-width:none] max-[760px]:order-5 max-[760px]:basis-full"
    >
      {sectionsOf(role).map((section) => (
        <Link
          key={section.path}
          to={section.path}
          search={(previous) => FiltersSchema.parse(previous)}
          activeOptions={{ exact: section.path === '/', includeSearch: false }}
          className="flex items-center gap-1.5 rounded-[14px] px-3.5 py-[9px] text-[13px] font-medium whitespace-nowrap text-muted-foreground hover:bg-row hover:text-foreground data-[status=active]:bg-ink data-[status=active]:font-semibold data-[status=active]:text-ink-foreground"
        >
          {section.title}
          {section.path === '/content' && open > 0 ? (
            <span
              title="Пачки Агента, не перевірені"
              className="font-mono text-[10px] font-semibold text-[#ff7a59]"
            >
              {open}
            </span>
          ) : null}
        </Link>
      ))}
    </nav>
  );
}

/** The global Edition filter in the header, written to the URL. */
function EditionPicker() {
  const search = useSearch({ from: '__root__' });
  const choose = useChooseFilters();
  const matchRoute = useMatchRoute();
  // GitHub, EAS and the owner's own sessions belong to no Edition.
  const off = Boolean(matchRoute({ to: '/development' }) || matchRoute({ to: '/sessions' }));
  const editions = useQuery(editionsQuery);
  return (
    <div
      className={`max-[760px]:flex-1 ${off ? 'opacity-40' : ''}`}
      title={off ? FILTERS_OFF_HINT : undefined}
    >
      <SilkSelect
        label="Edition"
        disabled={off}
        align="right"
        prefix={<span className="text-subtle">Edition</span>}
        value={search.edition ?? ALL_EDITIONS}
        options={[
          { value: ALL_EDITIONS, label: 'Усі Editions' },
          ...(editions.data?.editions.map((edition) => ({
            value: edition.id,
            label: edition.displayName,
          })) ?? []),
        ]}
        onChange={(next) => {
          choose({ edition: next === ALL_EDITIONS ? undefined : next });
        }}
        className="h-10 rounded-[14px] bg-row px-3.5 text-[13px] font-semibold text-foreground max-[760px]:justify-center [&>span:first-child]:font-medium"
      />
    </div>
  );
}

/** The look of a segment in the hero, and of its pressed button. */
const SEGMENT =
  'flex h-12 items-center rounded-[18px] border border-surface-line bg-surface p-[5px] text-[13px] font-medium backdrop-blur-[18px] max-[760px]:max-w-full max-[760px]:overflow-x-auto';
const SEGMENT_BUTTON =
  'flex h-[38px] items-center rounded-[14px] px-3.5 whitespace-nowrap text-muted-foreground aria-pressed:bg-[linear-gradient(135deg,#ff8a65,#b061ff_60%,#4fa8ff)] aria-pressed:px-4 aria-pressed:font-semibold aria-pressed:text-white aria-pressed:shadow-[0_8px_20px_#b061ff55]';

/** Аналітика's readers filter beside the period: «Усі», signed in or not, written to the URL. */
function ReadersSegment() {
  const readers = useReaders();
  const navigate = useNavigate();
  return (
    <div role="group" aria-label="Читачі" className={SEGMENT}>
      {READERS.map((option) => (
        <Button
          variant="bare"
          key={option}
          type="button"
          aria-pressed={readers === option}
          onClick={() => {
            void navigate({
              to: '/analytics',
              search: (previous) => ({
                ...previous,
                readers: option === 'all' ? undefined : option,
              }),
            });
          }}
          className={SEGMENT_BUTTON}
        >
          {READERS_LABELS[option]}
        </Button>
      ))}
    </div>
  );
}

/** Аналітика's platform filter beside the readers: «Усі», iOS or Android, written to the URL. */
function PlatformSegment() {
  const platform = usePlatform();
  const navigate = useNavigate();
  return (
    <div role="group" aria-label="Платформа" className={SEGMENT}>
      {PLATFORMS.map((option) => (
        <Button
          variant="bare"
          key={option}
          type="button"
          aria-pressed={platform === option}
          onClick={() => {
            void navigate({
              to: '/analytics',
              search: (previous) => ({
                ...previous,
                platform: option === 'all' ? undefined : option,
              }),
            });
          }}
          className={SEGMENT_BUTTON}
        >
          {PLATFORM_LABELS[option]}
        </Button>
      ))}
    </div>
  );
}

/**
 * The global period filter as the hero's segment; Якість caps it at Sentry's
 * 30 days. Аналітика has its readers and platform filters beside it.
 */
export function PeriodSegment() {
  const search = useSearch({ from: '__root__' });
  const choose = useChooseFilters();
  const matchRoute = useMatchRoute();
  const onQuality = Boolean(matchRoute({ to: '/quality' }));
  const onAnalytics = Boolean(matchRoute({ to: '/analytics' }));
  // GitHub and EAS keep their own windows: Розробка shows the segment switched off.
  const off = Boolean(matchRoute({ to: '/development' }));
  const chosen = search.period ?? DEFAULT_PERIOD;
  const period = onQuality ? qualityPeriod(chosen) : chosen;
  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {onQuality ? (
        <span className="text-xs font-medium text-subtle">{QUALITY_CAP_HINT}</span>
      ) : null}
      {onAnalytics ? <ReadersSegment /> : null}
      {onAnalytics ? <PlatformSegment /> : null}
      <div
        role="group"
        aria-label="Період"
        title={off ? FILTERS_OFF_HINT : undefined}
        className={`${SEGMENT} ${off ? 'opacity-45' : ''}`}
      >
        {PERIODS.map((option) => {
          const capped = onQuality && qualityPeriod(option) !== option;
          return (
            <Button
              variant="bare"
              key={option}
              type="button"
              aria-pressed={period === option}
              disabled={capped || off}
              title={capped ? QUALITY_CAP_HINT : undefined}
              onClick={() => {
                choose({ period: option });
              }}
              className={`${SEGMENT_BUTTON} ${capped ? 'opacity-35' : ''}`}
            >
              {onQuality && option === '1d' ? QUALITY_DAY_LABEL : PERIOD_LABELS[option]}
            </Button>
          );
        })}
      </div>
      {off ? <span className="text-xs font-semibold text-label">{FILTERS_OFF_HINT}</span> : null}
    </div>
  );
}

/** The sticky glass header: the mark, the sections, the Edition filter and the account. */
export function TopBar({
  role,
  account,
}: {
  readonly role: 'owner' | 'admin';
  readonly account: ReactNode;
}) {
  return (
    <header className="sticky top-4 z-20 flex [view-transition-name:admin-top-bar] items-center gap-3.5 rounded-[24px] border border-surface-line bg-surface py-2 pr-2 pl-3 shadow-[0_20px_50px_rgb(106_69_232/0.1)] backdrop-blur-[26px] backdrop-saturate-[160%] max-[760px]:top-2 max-[760px]:flex-wrap max-[760px]:gap-2 max-[760px]:rounded-[20px] max-[760px]:p-2">
      <Logo />
      <SectionNav role={role} />
      <EditionPicker />
      {account}
    </header>
  );
}

/** Контент's three tabs as the hero's segment; «Черга контенту» counts the open batches. */
export function ContentTabs() {
  const open = useQueueBatches().data?.batches.length ?? 0;
  return (
    <HeroTabs label="Контент">
      <Link
        to="/content"
        search={(previous) => previous}
        activeOptions={{ exact: true, includeSearch: false }}
        className={HERO_TAB}
      >
        Записи
      </Link>
      <Link
        to="/content/review"
        search={(previous) => previous}
        activeOptions={{ includeSearch: false }}
        className={HERO_TAB}
      >
        Перегляд
      </Link>
      <Link
        to="/content/queue"
        search={(previous) => previous}
        activeOptions={{ includeSearch: false }}
        className={HERO_TAB}
      >
        Черга контенту
        {open > 0 ? (
          <span className="font-mono text-[10px] font-semibold text-[#ff7a59]">{open}</span>
        ) : null}
      </Link>
    </HeroTabs>
  );
}

/** Свічі's three tabs in the hero; a phone opens only the Kill switch, from its bottom tabs. */
export function SwitchesTabs() {
  const wide = useWide();
  if (!wide) return null;
  return (
    <HeroTabs label="Свічі">
      <Link
        to="/switches"
        search={(previous) => previous}
        activeOptions={{ exact: true, includeSearch: false }}
        className={HERO_TAB}
      >
        Feature Switch
      </Link>
      <Link
        to="/switches/rule"
        search={(previous) => previous}
        activeOptions={{ includeSearch: false }}
        className={HERO_TAB}
      >
        Правило
      </Link>
      <Link
        to="/switches/kill"
        search={(previous) => previous}
        activeOptions={{ includeSearch: false }}
        className={HERO_TAB}
      >
        Аварійний вимикач
      </Link>
    </HeroTabs>
  );
}

const HERO_TAB =
  'flex h-[38px] items-center gap-1.5 rounded-[14px] px-4 whitespace-nowrap text-muted-foreground hover:text-foreground data-[status=active]:bg-surface-solid data-[status=active]:font-semibold data-[status=active]:text-foreground data-[status=active]:shadow-[0_6px_16px_rgb(106_69_232/0.12)]';

/** The glass segment of a page's tabs, beside its heading. */
function HeroTabs({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <nav
      aria-label={label}
      className="flex h-12 items-center rounded-[18px] border border-surface-line bg-surface p-[5px] text-[13px] font-medium backdrop-blur-[18px] max-[760px]:max-w-full max-[760px]:overflow-x-auto"
    >
      {children}
    </nav>
  );
}

/** The page's hero: the status line, the heading, the line under it and its segment. */
export function Hero({
  title,
  hero,
  subtitle,
  status,
  aside,
}: {
  readonly title: string;
  readonly hero?: readonly [string, string] | undefined;
  readonly subtitle: string;
  readonly status?: string;
  readonly aside?: ReactNode;
}) {
  return (
    <section className="flex flex-wrap items-end justify-between gap-5 px-1.5 pt-11 pb-2.5 max-[760px]:gap-3.5 max-[760px]:px-0.5 max-[760px]:pt-3">
      <div className="flex max-w-[760px] flex-col gap-3">
        {status === undefined ? null : (
          <span className="inline-flex items-center gap-2 self-start rounded-full bg-row px-3 py-1.5 text-xs font-medium text-muted-foreground">
            <span className="size-[7px] rounded-full bg-[#22c55e] shadow-[0_0_0_4px_#22c55e22]" />
            {status}
          </span>
        )}
        <h1 className="font-display text-[64px] leading-[0.98] font-bold tracking-[-0.035em] text-balance max-[760px]:text-[34px]">
          {hero === undefined ? (
            title
          ) : (
            <>
              {hero[0]} <span className="silk-gradient-text">{hero[1]}</span>
            </>
          )}
        </h1>
        {subtitle === '' ? null : (
          <span className="text-base text-muted-foreground">{subtitle}</span>
        )}
      </div>
      {aside}
    </section>
  );
}
