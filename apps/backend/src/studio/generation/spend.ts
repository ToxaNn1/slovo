import {
  DAILY_GENERATIONS,
  MONTHLY_SERVER_MINUTES,
  MONTHLY_USD,
  type Spend,
} from '@slovo/contracts/studio';
import { and, eq, gte, isNotNull, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import {
  studioModelCalls,
  studioOwnerAlerts,
  studioRenders,
  studioSettings,
} from '../../database/schema';
import type { StudioMessenger } from '../studio-ports';

/** The day and the month of the caps are Kyiv's. */
const ZONE = 'Europe/Kyiv';

/** When the Kyiv day and month that hold `now` began, and their names (`2026-11-29`, `2026-11`). */
async function periods({ db }: Database, now: Date) {
  const result = await db.execute<{
    day: string;
    month: string;
    day_start: Date;
    month_start: Date;
  }>(sql`
    select
      to_char(${now}::timestamptz at time zone ${ZONE}, 'YYYY-MM-DD') as day,
      to_char(${now}::timestamptz at time zone ${ZONE}, 'YYYY-MM') as month,
      date_trunc('day', ${now}::timestamptz at time zone ${ZONE}) at time zone ${ZONE} as day_start,
      date_trunc('month', ${now}::timestamptz at time zone ${ZONE}) at time zone ${ZONE} as month_start
  `);
  const row = result.rows[0];
  if (row === undefined) throw new Error('the database named no period');
  return {
    day: row.day,
    month: row.month,
    dayStart: new Date(row.day_start),
    monthStart: new Date(row.month_start),
  };
}

/** What the studio spent in the Kyiv day and month of `now`, against its caps. */
export async function readSpend(database: Database, now: Date): Promise<Spend> {
  const { db } = database;
  const { dayStart, monthStart } = await periods(database, now);
  const [settings] = await db.select().from(studioSettings).where(eq(studioSettings.id, 1));
  const [calls] = await db
    .select({
      // A group post's caption is no generation: it counts toward the month only.
      today: sql<number>`count(*) filter (where ${studioModelCalls.at} >= ${dayStart} and ${studioModelCalls.kind} <> 'caption')::int`,
      month: sql<number>`coalesce(sum(${studioModelCalls.costUsd}), 0)::float8`,
    })
    .from(studioModelCalls)
    .where(gte(studioModelCalls.at, monthStart < dayStart ? monthStart : dayStart));
  const [renders] = await db
    .select({ ms: sql<number>`coalesce(sum(${studioRenders.durationMs}), 0)::float8` })
    .from(studioRenders)
    .where(
      and(
        eq(studioRenders.renderer, 'server'),
        isNotNull(studioRenders.finishedAt),
        gte(studioRenders.finishedAt, monthStart),
      ),
    );
  return {
    monthUsd: Math.round((calls?.month ?? 0) * 10_000) / 10_000,
    monthCapUsd: settings?.monthlyUsd ?? MONTHLY_USD,
    generationsToday: calls?.today ?? 0,
    dailyCap: settings?.dailyGenerations ?? DAILY_GENERATIONS,
    serverMinutesMonth: Math.round((renders?.ms ?? 0) / 600) / 100,
    serverMinutesCap: MONTHLY_SERVER_MINUTES,
  };
}

/** Why the studio refuses a model call now. */
export type SpendRefusal = 'DAILY_LIMIT' | 'MONTHLY_BUDGET';

/**
 * Whether another model call fits the caps. When it does not, the owner is
 * told once per cap and period: the first refusal of the day or month.
 */
export async function guardSpend(
  database: Database,
  messenger: StudioMessenger,
  now: Date,
): Promise<{ readonly refused: SpendRefusal | undefined; readonly spend: Spend }> {
  const spend = await readSpend(database, now);
  const refused: SpendRefusal | undefined =
    spend.monthUsd >= spend.monthCapUsd
      ? 'MONTHLY_BUDGET'
      : spend.generationsToday >= spend.dailyCap
        ? 'DAILY_LIMIT'
        : undefined;
  if (refused === undefined) return { refused, spend };

  const { day, month } = await periods(database, now);
  const key = refused === 'MONTHLY_BUDGET' ? `month:${month}` : `day:${day}`;
  const inserted = await database.db
    .insert(studioOwnerAlerts)
    .values({ key, sentAt: now })
    .onConflictDoNothing()
    .returning({ key: studioOwnerAlerts.key });
  if (inserted.length > 0) {
    const text =
      refused === 'MONTHLY_BUDGET'
        ? `Студія: бюджет місяця вичерпано — $${spend.monthUsd.toFixed(2)} з $${String(spend.monthCapUsd)}. Нові генерації стануть доступні наступного місяця або коли ти піднімеш ліміт в адмінці.`
        : `Студія: ліміт дня вичерпано — ${String(spend.generationsToday)} з ${String(spend.dailyCap)} генерацій. Завтра лічильник почнеться знову.`;
    // A message that fails to go is not the studio's error: the refusal stands either way.
    await messenger.tellOwner(text).catch(() => false);
  }
  return { refused, spend };
}
