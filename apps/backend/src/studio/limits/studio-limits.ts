import { MONTHLY_SERVER_MINUTES, type Spend } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { and, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import {
  studioModelCalls,
  studioOwnerAlerts,
  studioRenders,
  studioSettings,
} from '../../database/schema';
import { KINDS_OF_THE_DAY, type ModelCallGuard } from '../model-calls';
import type { StudioMessenger } from '../studio-ports';

/**
 * The Studio Limits (spec #2242): the month's dollars, the day's
 * Generations, the month's server minutes and the server-render lock, kept in
 * the one row of `studio_settings`, counted on Kyiv days and months, and the
 * owner's alerts of them, told once a period.
 */

/** This many failed Renders in a row turn the server render off until the owner turns it on. */
export const FAILURES_TO_LOCK = 3;

/** The one row of `studio_settings`. */
const SETTINGS_ID = 1;

/** The day and the month of the caps are Kyiv's. */
const ZONE = 'Europe/Kyiv';

/** A transaction of the database. */
export type Tx = Parameters<Parameters<Database['db']['transaction']>[0]>[0];

/** The database, or a transaction of it. */
type Db = Database['db'] | Tx;

/** Why the studio refuses a model call now. */
export type SpendRefusal = 'DAILY_LIMIT' | 'MONTHLY_BUDGET';

/** Why no server render may start: turned off, or the month's minutes are spent. */
export type ServerRenderClosed = 'off' | 'cap';

/** A problem of the studio the owner hears of; normal work is never one. */
export type StudioProblem =
  | { readonly kind: 'month-budget'; readonly spentUsd: number; readonly capUsd: number }
  | { readonly kind: 'day-cap'; readonly generations: number; readonly cap: number }
  | { readonly kind: 'render-failed'; readonly word: string; readonly error: string }
  | { readonly kind: 'server-render-locked'; readonly failuresInRow: number }
  | {
      readonly kind: 'server-minutes-cap';
      readonly minutes: number;
      readonly capMinutes: number;
    };

/** The admin's view of the limits: the server-render lock and the monthly cap. */
export interface LimitSettingsState {
  readonly serverRender: boolean;
  readonly failuresInRow: number;
  readonly monthlyUsd: number;
}

/** The limits the owner sets in the admin; they need no clock and tell no one. */
export interface LimitSettings {
  state(): Promise<LimitSettingsState>;
  /** The admin's button (#2244): the server renders again, the failures counted from 0. */
  enableServerRender(): Promise<void>;
  /** The in-app monthly cap of the model's spend, in dollars. */
  setMonthlyUsd(monthlyUsd: number): Promise<void>;
}

/** The server render's limits, inside the render queue's transaction. */
export interface ServerRenderLimits {
  /** Why no server render may start now, or undefined when one may. */
  closed(): Promise<ServerRenderClosed | undefined>;
  /** A Render failed: counted, and the render locked at the third in a row. */
  failed(): Promise<StudioProblem[]>;
  /**
   * A server Render is done and logged with its `durationMs` at `finishedAt`:
   * the failures count from 0, and the problem when it spent the last minutes
   * of the month it finished in.
   */
  done(durationMs: number, finishedAt: Date): Promise<StudioProblem[]>;
}

export interface StudioLimits {
  /** «Витрачено»: what the studio spent this Kyiv day and month, against its caps. */
  spend(): Promise<Spend>;
  /**
   * Whether a model call may begin now, while what it counts toward has
   * room; a refusal is told to the owner once a period.
   */
  admitModelCall(guard: ModelCallGuard): Promise<SpendRefusal | undefined>;
  /** Tells the owner, unless this kind of problem was already told this period; true when sent now. */
  tell(problem: StudioProblem): Promise<boolean>;
  serverRender(tx: Tx): ServerRenderLimits;
}

/** The owner's message about a problem. */
function problemText(problem: StudioProblem): string {
  switch (problem.kind) {
    case 'month-budget':
      return `Студія: бюджет місяця вичерпано — $${problem.spentUsd.toFixed(2)} з $${String(problem.capUsd)}. Нові генерації стануть доступні наступного місяця або коли ти піднімеш ліміт в адмінці.`;
    case 'day-cap':
      return `Студія: ліміт дня вичерпано — ${String(problem.generations)} з ${String(problem.cap)} генерацій. Завтра лічильник почнеться знову.`;
    case 'render-failed':
      return `Студія: серверний рендер не вдався («${problem.word}»): ${problem.error}`;
    case 'server-render-locked':
      return `Студія: серверний рендер вимкнено після ${String(problem.failuresInRow)} збоїв поспіль. Відео робляться в браузері, доки ти не ввімкнеш його в адмінці.`;
    case 'server-minutes-cap':
      return `Студія: місячний ліміт хвилин серверного рендеру вичерпано (${String(problem.minutes)} з ${String(problem.capMinutes)} хв). До кінця місяця відео робляться в браузері.`;
  }
}

/** When the Kyiv day and month that hold `now` began, and their names (`2026-11-29`, `2026-11`). */
async function periods(db: Db, now: Date) {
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

/** The settings' row, made with its defaults when none is kept yet; locked for the transaction when asked. */
async function settingsOf(db: Db, lock = false) {
  await db.insert(studioSettings).values({ id: SETTINGS_ID }).onConflictDoNothing();
  const query = db.select().from(studioSettings).where(eq(studioSettings.id, SETTINGS_ID));
  const [settings] = await (lock ? query.for('update') : query);
  if (settings === undefined) throw new Error('the studio settings row is missing');
  return settings;
}

/**
 * The server milliseconds of the Kyiv month that holds `now`: the server
 * renders that finished in it. «Витрачено» shows it and the cap closes on it.
 */
async function serverMonthMs(db: Db, now: Date): Promise<number> {
  const { monthStart } = await periods(db, now);
  const [row] = await db
    .select({ ms: sql<number>`coalesce(sum(${studioRenders.durationMs}), 0)::float8` })
    .from(studioRenders)
    .where(
      and(
        eq(studioRenders.renderer, 'server'),
        isNotNull(studioRenders.finishedAt),
        gte(studioRenders.finishedAt, monthStart),
      ),
    );
  return row?.ms ?? 0;
}

const CAP_MS = MONTHLY_SERVER_MINUTES * 60_000;

export function createLimitSettings({ db }: Database): LimitSettings {
  const write = async (
    set: { serverRender: boolean; renderFailuresInRow: number } | { monthlyUsd: number },
  ) => {
    await db
      .insert(studioSettings)
      .values({ id: SETTINGS_ID, ...set })
      .onConflictDoUpdate({ target: studioSettings.id, set });
  };
  return {
    async state() {
      const settings = await settingsOf(db);
      return {
        serverRender: settings.serverRender,
        failuresInRow: settings.renderFailuresInRow,
        monthlyUsd: settings.monthlyUsd,
      };
    },
    enableServerRender: () => write({ serverRender: true, renderFailuresInRow: 0 }),
    setMonthlyUsd: (monthlyUsd) => write({ monthlyUsd }),
  };
}

export function createStudioLimits({
  database,
  clock,
  messenger,
}: {
  readonly database: Database;
  readonly clock: Clock;
  readonly messenger: Pick<StudioMessenger, 'tellOwner'>;
}): StudioLimits {
  const { db } = database;

  async function spend(): Promise<Spend> {
    const now = clock.now();
    const { dayStart, monthStart } = await periods(db, now);
    const settings = await settingsOf(db);
    const [calls] = await db
      .select({
        today: sql<number>`count(*) filter (where ${studioModelCalls.at} >= ${dayStart} and ${inArray(studioModelCalls.kind, [...KINDS_OF_THE_DAY])})::int`,
        month: sql<number>`coalesce(sum(${studioModelCalls.costUsd}), 0)::float8`,
      })
      .from(studioModelCalls)
      .where(gte(studioModelCalls.at, monthStart < dayStart ? monthStart : dayStart));
    return {
      monthUsd: Math.round((calls?.month ?? 0) * 10_000) / 10_000,
      monthCapUsd: settings.monthlyUsd,
      generationsToday: calls?.today ?? 0,
      dailyCap: settings.dailyGenerations,
      serverMinutesMonth: Math.round((await serverMonthMs(db, now)) / 600) / 100,
      serverMinutesCap: MONTHLY_SERVER_MINUTES,
    };
  }

  /**
   * One message per kind of problem per Kyiv day (the month budget: per Kyiv
   * month), claimed in `studio_owner_alerts` under `<kind>:<period>` so a
   * restart or a second replica does not repeat it. A message Telegram did
   * not take gives its claim back, so the next report of that problem tries
   * again.
   */
  async function tell(problem: StudioProblem): Promise<boolean> {
    const at = clock.now();
    const { day, month } = await periods(db, at);
    const key = `${problem.kind}:${problem.kind === 'month-budget' ? month : day}`;
    const claimed = await db
      .insert(studioOwnerAlerts)
      .values({ key, sentAt: at })
      .onConflictDoNothing()
      .returning({ key: studioOwnerAlerts.key });
    if (claimed.length === 0) return false;
    const sent = await messenger.tellOwner(problemText(problem)).catch(() => false);
    if (!sent) await db.delete(studioOwnerAlerts).where(eq(studioOwnerAlerts.key, key));
    return sent;
  }

  return {
    spend,
    tell,

    async admitModelCall(guard) {
      const spent = await spend();
      if (spent.monthUsd >= spent.monthCapUsd) {
        await tell({ kind: 'month-budget', spentUsd: spent.monthUsd, capUsd: spent.monthCapUsd });
        return 'MONTHLY_BUDGET';
      }
      if (guard === 'day-and-month' && spent.generationsToday >= spent.dailyCap) {
        await tell({ kind: 'day-cap', generations: spent.generationsToday, cap: spent.dailyCap });
        return 'DAILY_LIMIT';
      }
      return undefined;
    },

    serverRender(tx) {
      return {
        async closed() {
          if (!(await settingsOf(tx)).serverRender) return 'off';
          return (await serverMonthMs(tx, clock.now())) >= CAP_MS ? 'cap' : undefined;
        },

        async failed() {
          const settings = await settingsOf(tx, true);
          const inRow = settings.renderFailuresInRow + 1;
          const lock = inRow >= FAILURES_TO_LOCK && settings.serverRender;
          await tx
            .update(studioSettings)
            .set({ renderFailuresInRow: inRow, ...(lock ? { serverRender: false } : {}) })
            .where(eq(studioSettings.id, SETTINGS_ID));
          return lock ? [{ kind: 'server-render-locked', failuresInRow: inRow }] : [];
        },

        async done(durationMs, finishedAt) {
          await settingsOf(tx, true);
          await tx
            .update(studioSettings)
            .set({ renderFailuresInRow: 0 })
            .where(eq(studioSettings.id, SETTINGS_ID));
          const after = await serverMonthMs(tx, finishedAt);
          return after - durationMs < CAP_MS && after >= CAP_MS
            ? [
                {
                  kind: 'server-minutes-cap',
                  minutes: Math.round(after / 60_000),
                  capMinutes: MONTHLY_SERVER_MINUTES,
                },
              ]
            : [];
        },
      };
    },
  };
}
