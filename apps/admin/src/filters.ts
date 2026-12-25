import {
  ADMIN_PERIODS,
  ANALYTICS_PLATFORMS,
  ANALYTICS_READERS,
  AnalyticsPlatformSchema,
  AnalyticsReadersSchema,
  EditionIdSchema,
  PERIOD_DAYS,
  type AdminPeriod,
  type AnalyticsPlatform,
  type AnalyticsReaders,
} from '@slovo/contracts/admin-api';
import { z } from 'zod';

/** The periods of the global period filter, shortest first. */
export const PERIODS = ADMIN_PERIODS;

export type PeriodId = AdminPeriod;

/**
 * The label of each period. Аналітика reads whole Kyiv days up to today, so
 * '1d' is today since Kyiv midnight, not the last 24 hours.
 */
export const PERIOD_LABELS: Readonly<Record<PeriodId, string>> = {
  '1d': 'Сьогодні',
  '7d': '7 днів',
  '30d': '30 днів',
  '90d': '90 днів',
};

/** The label of '1d' on Якість: Sentry and the CI history count the last 24 hours, not since Kyiv midnight. */
export const QUALITY_DAY_LABEL = '24 год';

/** The period a section reads while the URL names none. */
export const DEFAULT_PERIOD: PeriodId = '7d';

/**
 * The global filters, kept in the URL so every section and a copied link read
 * the same choice. No `edition` is «Усі Editions»; a value the URL can't hold
 * falls back to the default instead of failing the page.
 */
export const FiltersSchema = z.object({
  edition: EditionIdSchema.optional().catch(undefined),
  period: z.enum(PERIODS).optional().catch(undefined),
});

/** The tabs of Аналітика, in their order; no `tab` in the URL is the first. */
export const ANALYTICS_TABS = [
  'overview',
  'audience',
  'content',
  'habits',
  'games',
  'screens',
  'onboarding',
] as const;

export type AnalyticsTab = (typeof ANALYTICS_TABS)[number];

/** The values of Аналітика's readers filter, «Усі» first. */
export const READERS = ANALYTICS_READERS;

/** The label of each value of the readers filter. */
export const READERS_LABELS: Readonly<Record<AnalyticsReaders, string>> = {
  all: 'Усі',
  signedIn: 'Увійшли',
  signedOut: 'Не увійшли',
};

/** The values of Аналітика's platform filter, «Усі» first. */
export const PLATFORMS = ANALYTICS_PLATFORMS;

/** The label of each value of the platform filter. */
export const PLATFORM_LABELS: Readonly<Record<AnalyticsPlatform, string>> = {
  all: 'Усі',
  ios: 'iOS',
  android: 'Android',
};

/** What a card of the backend's own tables says while the readers filter is not «Усі». */
export const READERS_OFF_HINT = 'Рахує всіх читачів: фільтр «Читачі» тут не діє';

/** What a card of the backend's own tables says while only the platform filter is not «Усі». */
export const PLATFORM_OFF_HINT = 'Рахує обидві платформи: фільтр «Платформа» тут не діє';

/** What a card of the backend's own tables says while neither filter is «Усі». */
export const FILTERS_PEOPLE_OFF_HINT =
  'Рахує всіх читачів обох платформ: фільтри «Читачі» і «Платформа» тут не діють';

/**
 * The search keys a change of the global filters keeps: the Аналітика tab,
 * which names a part of the page, and its readers and platform filters,
 * which hold for every Edition and period. No `readers` or `platform` is
 * «Усі».
 */
export const KeptOnFilterChangeSchema = z.object({
  tab: z.enum(ANALYTICS_TABS).optional().catch(undefined),
  readers: AnalyticsReadersSchema.exclude(['all']).optional().catch(undefined),
  platform: AnalyticsPlatformSchema.exclude(['all']).optional().catch(undefined),
});

/** The longest period Якість reads: Sentry keeps 30 days. */
const QUALITY_MAX_DAYS = 30;

/** The hint of a period Якість cuts. */
export const QUALITY_CAP_HINT = 'Sentry зберігає дані 30 днів';

/** The hint of a page that reads neither filter: Розробка and Мої сесії. */
export const FILTERS_OFF_HINT = 'Фільтри тут не діють';

/** The period Якість reads for the one chosen: one over 30 days reads as 30 days. */
export function qualityPeriod(period: PeriodId): PeriodId {
  return PERIOD_DAYS[period] > QUALITY_MAX_DAYS ? '30d' : period;
}

/** A day as `YYYY-MM-DD` in Kyiv, where the owner reads the admin. */
const kyivDay = (instant: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(instant);

/** The first and the last day of a period that ends today in Kyiv, both included. */
export function periodDays(period: PeriodId, now: Date): { from: string; to: string } {
  const to = kyivDay(now);
  const first = new Date(`${to}T12:00:00.000Z`);
  first.setUTCDate(first.getUTCDate() - (PERIOD_DAYS[period] - 1));
  return { from: first.toISOString().slice(0, 10), to };
}
