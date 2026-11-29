import {
  MONTHLY_SERVER_MINUTES,
  RENDER_MAX_SECONDS,
  scenarioSeconds,
  type FreestyleRender,
  type Render,
  type RenderCallback,
  type RenderJob,
  type ScenarioRenderJob,
  type RenderRequest,
  type RenderState,
  type Size,
} from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, ne, or, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import {
  studioFreestyles,
  studioGenerations,
  studioMusic,
  studioRenders,
  studioSettings,
} from '../../database/schema';
import { freestyleVideoOf } from '../freestyle/video';
import type { StudioPorts } from '../studio-ports';

/** Where the finished videos sit in R2. */
export const RENDERS_FOLDER = 'studio/renders/';

/** A server render is tried this many times before the browser renders. */
export const RENDER_ATTEMPTS = 2;

/** This many failed Renders in a row turn the server render off until the owner turns it on. */
export const FAILURES_TO_LOCK = 3;

/** The ETA of one render before any was logged. */
export const DEFAULT_RENDER_SECONDS = 90;

/** How many of the last done server renders the ETA is the mean of. */
const ETA_SAMPLE = 10;

export const RENDER_ERRORS = {
  off: 'server render is off: render it in the browser',
  cap: 'the server minutes of this month are spent: render it in the browser',
  timeout: 'the server render took over 10 minutes',
} as const;

export interface RenderQueueDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly ports: Pick<StudioPorts, 'files' | 'messenger' | 'renderer'>;
  /** The URL `studio-render` reports progress and the outcome to. */
  readonly callbackUrl: string;
}

/** Why a Render could not be asked for. */
export type RequestRefusal = 'no-generation' | 'no-scenario' | 'no-freestyle';

type Row = typeof studioRenders.$inferSelect;
type Tx = Parameters<Parameters<Database['db']['transaction']>[0]>[0];

const videoKey = (renderId: string) => `${RENDERS_FOLDER}${renderId}.mp4`;

/** The first moment of the clock's month, in UTC. */
function monthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/**
 * The render queue of Студія Рупора (spec #2242, decision 10) over
 * `studio_renders`: one server render at a time, inside every guard. The
 * guards are checked on every call, so a client asking for its Render moves
 * the queue on: a render past 10 minutes is tried once more, then fails and
 * the browser renders it.
 */
export function createRenderQueue({
  database,
  clock,
  ports,
  callbackUrl,
}: RenderQueueDependencies) {
  const { db } = database;

  /** Every write of the queue runs one at a time, with the settings row there. */
  async function locked<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('studio_renders'))`);
      await tx.insert(studioSettings).values({ id: 1 }).onConflictDoNothing();
      return work(tx);
    });
  }

  async function settingsOf(tx: Tx) {
    const [settings] = await tx.select().from(studioSettings).where(eq(studioSettings.id, 1));
    if (settings === undefined) throw new Error('the studio settings row is missing');
    return settings;
  }

  /** The server milliseconds the renders of the clock's month took. */
  async function monthMs(tx: Tx | Database['db'], now: Date): Promise<number> {
    const [row] = await tx
      .select({ ms: sql<string | null>`sum(${studioRenders.durationMs})` })
      .from(studioRenders)
      .where(gte(studioRenders.createdAt, monthStart(now)));
    return Number(row?.ms ?? 0);
  }

  /** Why no server render may start now, or undefined when one may. */
  async function closedBecause(tx: Tx, now: Date): Promise<string | undefined> {
    const settings = await settingsOf(tx);
    if (ports.renderer === undefined || !settings.serverRender) return RENDER_ERRORS.off;
    if ((await monthMs(tx, now)) >= MONTHLY_SERVER_MINUTES * 60_000) return RENDER_ERRORS.cap;
    return undefined;
  }

  const tellOwner = (text: string) => ports.messenger.tellOwner(text).catch(() => false);

  /** Ends the current attempt of a rendering row with its server time logged. */
  function spent(row: Row, now: Date): number {
    const ms = row.startedAt === null ? 0 : Math.max(0, now.getTime() - row.startedAt.getTime());
    return (row.durationMs ?? 0) + ms;
  }

  /** One attempt failed: try once more, or fail the Render and count it. */
  async function failAttempt(tx: Tx, row: Row, error: string, now: Date): Promise<string[]> {
    const durationMs = spent(row, now);
    if (row.attempts < RENDER_ATTEMPTS) {
      await tx
        .update(studioRenders)
        .set({ status: 'queued', progress: 0, startedAt: null, durationMs, error })
        .where(eq(studioRenders.id, row.id));
      return [];
    }
    const failure = `the server render failed twice: ${error}`.slice(0, 600);
    await tx
      .update(studioRenders)
      .set({ status: 'failed', finishedAt: now, durationMs, error: failure })
      .where(eq(studioRenders.id, row.id));
    const settings = await settingsOf(tx);
    const inRow = settings.renderFailuresInRow + 1;
    const lock = inRow >= FAILURES_TO_LOCK && settings.serverRender;
    await tx
      .update(studioSettings)
      .set({ renderFailuresInRow: inRow, ...(lock ? { serverRender: false } : {}) })
      .where(eq(studioSettings.id, 1));
    const messages = [
      `Студія: рендер на сервері не вдався двічі (${error}). Відео зробить браузер.`,
    ];
    if (lock) {
      messages.push(
        `Студія: ${String(inRow)} рендери поспіль не вдалися, тож рендер на сервері вимкнено. Увімкни його в адмінці, коли полагодиш.`,
      );
    }
    return messages;
  }

  /** Fails, or retries, every render that ran past its time. */
  async function sweep(tx: Tx, now: Date): Promise<string[]> {
    const late = await tx
      .select()
      .from(studioRenders)
      .where(
        and(
          eq(studioRenders.status, 'rendering'),
          lt(studioRenders.startedAt, new Date(now.getTime() - RENDER_MAX_SECONDS * 1000)),
        ),
      );
    const messages: string[] = [];
    for (const row of late)
      messages.push(...(await failAttempt(tx, row, RENDER_ERRORS.timeout, now)));
    return messages;
  }

  async function jobOf(tx: Tx, row: Row): Promise<RenderJob> {
    if (row.freestyleId !== null) {
      const [freestyle] = await tx
        .select()
        .from(studioFreestyles)
        .where(eq(studioFreestyles.id, row.freestyleId));
      const video =
        freestyle === undefined
          ? undefined
          : await freestyleVideoOf({ db: tx }, ports.files, freestyle, row.size as Size);
      if (video === undefined) throw new Error(`the free-style video of Render ${row.id} is gone`);
      return {
        renderId: row.id,
        freestyle: video,
        uploadUrl: await ports.files.uploadUrl(videoKey(row.id)),
        callbackUrl,
      };
    }
    const [generation] = await tx
      .select({ scenarios: studioGenerations.scenarios })
      .from(studioGenerations)
      .where(eq(studioGenerations.id, row.generationId ?? ''));
    const scenario = generation?.scenarios[row.scenario];
    if (scenario === undefined) throw new Error(`the Scenario of Render ${row.id} is gone`);
    let music: ScenarioRenderJob['music'] = null;
    if (scenario.music !== null) {
      const [track] = await tx
        .select({ key: studioMusic.key })
        .from(studioMusic)
        .where(eq(studioMusic.id, scenario.music.trackId));
      if (track !== undefined) {
        const { from, to, volume } = scenario.music;
        music = { url: await ports.files.readUrl(track.key), from, to, volume };
      }
    }
    return {
      renderId: row.id,
      scenario,
      size: row.size as Size,
      music,
      uploadUrl: await ports.files.uploadUrl(videoKey(row.id)),
      callbackUrl,
    };
  }

  /**
   * Moves the queue on: sweeps the late renders, and starts the oldest queued
   * one when none is rendering. Every queued render fails over to the
   * browser while the server render is closed.
   */
  async function advance(): Promise<void> {
    for (;;) {
      const step = await locked(async (tx) => {
        const now = clock.now();
        const messages = await sweep(tx, now);
        const [busy] = await tx
          .select({ id: studioRenders.id })
          .from(studioRenders)
          .where(eq(studioRenders.status, 'rendering'))
          .limit(1);
        if (busy !== undefined) return { messages, started: undefined };
        const closed = await closedBecause(tx, now);
        if (closed !== undefined) {
          await tx
            .update(studioRenders)
            .set({ status: 'failed', finishedAt: now, error: closed })
            .where(eq(studioRenders.status, 'queued'));
          return { messages, started: undefined };
        }
        const [next] = await tx
          .select()
          .from(studioRenders)
          .where(eq(studioRenders.status, 'queued'))
          .orderBy(asc(studioRenders.createdAt), asc(studioRenders.id))
          .limit(1);
        if (next === undefined) return { messages, started: undefined };
        const [row] = await tx
          .update(studioRenders)
          .set({
            status: 'rendering',
            renderer: 'server',
            attempts: next.attempts + 1,
            startedAt: now,
            progress: 0,
          })
          .where(eq(studioRenders.id, next.id))
          .returning();
        if (row === undefined) throw new Error('the queued render is gone');
        return { messages, started: { row, job: await jobOf(tx, row) } };
      });
      for (const message of step.messages) await tellOwner(message);
      if (step.started === undefined || ports.renderer === undefined) return;
      try {
        await ports.renderer.start(step.started.job);
        return;
      } catch (cause) {
        const error = cause instanceof Error ? cause.message : String(cause);
        const messages = await locked(async (tx) => {
          const [row] = await tx
            .select()
            .from(studioRenders)
            .where(eq(studioRenders.id, step.started.row.id));
          if (row?.status !== 'rendering') return [];
          return failAttempt(tx, row, `studio-render did not take the job: ${error}`, clock.now());
        });
        for (const message of messages) await tellOwner(message);
      }
    }
  }

  /** The mean server seconds of the last done renders. */
  async function meanSeconds(): Promise<number> {
    const rows = await db
      .select({ ms: studioRenders.durationMs })
      .from(studioRenders)
      .where(
        and(
          eq(studioRenders.status, 'done'),
          eq(studioRenders.renderer, 'server'),
          isNotNull(studioRenders.durationMs),
        ),
      )
      .orderBy(desc(studioRenders.finishedAt))
      .limit(ETA_SAMPLE);
    if (rows.length === 0) return DEFAULT_RENDER_SECONDS;
    return rows.reduce((sum, { ms }) => sum + (ms ?? 0), 0) / rows.length / 1000;
  }

  async function stateOf(row: Row): Promise<RenderState> {
    const now = clock.now();
    switch (row.status) {
      case 'done':
        return {
          status: 'done',
          by: row.renderer === 'browser' ? 'browser' : 'server',
          url: await ports.files.readUrl(row.videoKey ?? videoKey(row.id)),
          seconds: row.videoSeconds ?? 0,
        };
      case 'failed':
        return { status: 'failed', error: row.error ?? RENDER_ERRORS.off };
      case 'rendering': {
        const mean = await meanSeconds();
        const elapsed =
          row.startedAt === null ? 0 : (now.getTime() - row.startedAt.getTime()) / 1000;
        return {
          status: 'rendering',
          progress: row.progress,
          etaSeconds: Math.max(0, Math.round(mean - elapsed)),
        };
      }
      default: {
        const mean = await meanSeconds();
        const [ahead] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(studioRenders)
          .where(
            and(
              eq(studioRenders.status, 'queued'),
              or(
                lt(studioRenders.createdAt, row.createdAt),
                and(eq(studioRenders.createdAt, row.createdAt), lt(studioRenders.id, row.id)),
              ),
            ),
          );
        const [current] = await db
          .select({ startedAt: studioRenders.startedAt })
          .from(studioRenders)
          .where(eq(studioRenders.status, 'rendering'))
          .limit(1);
        const startedAt = current?.startedAt;
        const left =
          startedAt === undefined || startedAt === null
            ? 0
            : Math.max(0, mean - (now.getTime() - startedAt.getTime()) / 1000);
        const position = (ahead?.count ?? 0) + 1;
        return {
          status: 'queued',
          position,
          etaSeconds: Math.round(left + position * mean),
        };
      }
    }
  }

  /** The Render of a Scenario; undefined for a free-style video's. */
  async function renderOf(row: Row): Promise<Render | undefined> {
    if (row.generationId === null) return undefined;
    return {
      id: row.id,
      generationId: row.generationId,
      scenario: row.scenario,
      size: row.size as Size,
      createdAt: row.createdAt.toISOString(),
      state: await stateOf(row),
    };
  }

  /** The Render of a free-style video; undefined for a Scenario's. */
  async function freestyleRenderOf(row: Row): Promise<FreestyleRender | undefined> {
    if (row.freestyleId === null) return undefined;
    return {
      id: row.id,
      freestyleId: row.freestyleId,
      size: row.size as Size,
      createdAt: row.createdAt.toISOString(),
      state: await stateOf(row),
    };
  }

  /** The seconds of the video a Render makes, from its Scenario or its free-style request. */
  async function videoSeconds(row: Row): Promise<number> {
    if (row.freestyleId !== null) {
      const [freestyle] = await db
        .select({ request: studioFreestyles.request })
        .from(studioFreestyles)
        .where(eq(studioFreestyles.id, row.freestyleId));
      return freestyle?.request.seconds ?? 0;
    }
    const [generation] = await db
      .select({ scenarios: studioGenerations.scenarios })
      .from(studioGenerations)
      .where(eq(studioGenerations.id, row.generationId ?? ''));
    const scenario = generation?.scenarios[row.scenario];
    return scenario === undefined ? 0 : scenarioSeconds(scenario);
  }

  /**
   * Keeps the MP4 the browser made for a Render that is not done, as made
   * in the browser. A server render still running for it is dropped.
   */
  async function keepBrowserVideo(id: string, bytes: Uint8Array): Promise<Row | undefined> {
    const [row] = await db.select().from(studioRenders).where(eq(studioRenders.id, id));
    if (row === undefined) return undefined;
    if (row.status === 'done') return row;
    const seconds = await videoSeconds(row);
    await ports.files.put(videoKey(id), { bytes, mime: 'video/mp4' });
    const now = clock.now();
    await locked((tx) =>
      tx
        .update(studioRenders)
        .set({
          status: 'done',
          renderer: 'browser',
          progress: 1,
          finishedAt: now,
          durationMs: row.status === 'rendering' ? spent(row, now) : row.durationMs,
          videoKey: videoKey(id),
          videoBytes: bytes.byteLength,
          videoSeconds: seconds,
        })
        .where(
          and(
            eq(studioRenders.id, id),
            inArray(studioRenders.status, ['queued', 'rendering', 'failed']),
          ),
        ),
    );
    await advance();
    return rowOf(id);
  }

  async function rowOf(id: string): Promise<Row | undefined> {
    const [row] = await db.select().from(studioRenders).where(eq(studioRenders.id, id));
    return row;
  }

  return {
    /**
     * Asks for a Render of a Scenario of a ready Generation in a size. The
     * stored Scenario is rendered as it is, so another size calls no model.
     * A Render of the same Scenario and size that has not failed is returned
     * as it is.
     */
    async request(
      generationId: string,
      { scenario, size }: RenderRequest,
    ): Promise<
      { ok: true; created: boolean; render: Render } | { ok: false; refusal: RequestRefusal }
    > {
      const made = await locked(async (tx) => {
        const [generation] = await tx
          .select({ status: studioGenerations.status, scenarios: studioGenerations.scenarios })
          .from(studioGenerations)
          .where(eq(studioGenerations.id, generationId));
        if (generation === undefined) return { ok: false, refusal: 'no-generation' } as const;
        if (generation.status !== 'ready' || generation.scenarios[scenario] === undefined)
          return { ok: false, refusal: 'no-scenario' } as const;
        const [kept] = await tx
          .select({ id: studioRenders.id })
          .from(studioRenders)
          .where(
            and(
              eq(studioRenders.generationId, generationId),
              eq(studioRenders.scenario, scenario),
              eq(studioRenders.size, size),
              ne(studioRenders.status, 'failed'),
            ),
          )
          .limit(1);
        if (kept !== undefined) return { ok: true, created: false, id: kept.id } as const;
        const [row] = await tx
          .insert(studioRenders)
          .values({ generationId, scenario, size, createdAt: clock.now(), status: 'queued' })
          .returning({ id: studioRenders.id });
        if (row === undefined) throw new Error('the render was not made');
        return { ok: true, created: true, id: row.id } as const;
      });
      if (!made.ok) return made;
      await advance();
      const row = await rowOf(made.id);
      const render = row === undefined ? undefined : await renderOf(row);
      if (render === undefined) throw new Error('the render is gone');
      return { ok: true, created: made.created, render };
    },

    /**
     * Asks for a Render of a ready free-style video (#2256) in a size, as
     * `request` does for a Scenario: the stored module, no model call.
     */
    async requestFreestyle(
      freestyleId: string,
      size: Size,
    ): Promise<
      | { ok: true; created: boolean; render: FreestyleRender }
      | { ok: false; refusal: RequestRefusal }
    > {
      const made = await locked(async (tx) => {
        const [freestyle] = await tx
          .select({ status: studioFreestyles.status })
          .from(studioFreestyles)
          .where(eq(studioFreestyles.id, freestyleId));
        if (freestyle?.status !== 'ready') return { ok: false, refusal: 'no-freestyle' } as const;
        const [kept] = await tx
          .select({ id: studioRenders.id })
          .from(studioRenders)
          .where(
            and(
              eq(studioRenders.freestyleId, freestyleId),
              eq(studioRenders.size, size),
              ne(studioRenders.status, 'failed'),
            ),
          )
          .limit(1);
        if (kept !== undefined) return { ok: true, created: false, id: kept.id } as const;
        const [row] = await tx
          .insert(studioRenders)
          .values({ freestyleId, scenario: 0, size, createdAt: clock.now(), status: 'queued' })
          .returning({ id: studioRenders.id });
        if (row === undefined) throw new Error('the render was not made');
        return { ok: true, created: true, id: row.id } as const;
      });
      if (!made.ok) return made;
      await advance();
      const row = await rowOf(made.id);
      const render = row === undefined ? undefined : await freestyleRenderOf(row);
      if (render === undefined) throw new Error('the render is gone');
      return { ok: true, created: made.created, render };
    },

    /** The Render with the id as it is now, the queue moved on first; undefined when none. */
    async get(id: string): Promise<Render | undefined> {
      await advance();
      const row = await rowOf(id);
      return row === undefined ? undefined : renderOf(row);
    },

    /** A free-style video's Render as it is now, the queue moved on first. */
    async getFreestyle(id: string): Promise<FreestyleRender | undefined> {
      await advance();
      const row = await rowOf(id);
      return row === undefined ? undefined : freestyleRenderOf(row);
    },

    /** Every Render of the free-style videos, as they are now, newest first. */
    async freestyleRenders(freestyleIds: readonly string[]): Promise<FreestyleRender[]> {
      if (freestyleIds.length === 0) return [];
      const rows = await db
        .select()
        .from(studioRenders)
        .where(inArray(studioRenders.freestyleId, [...freestyleIds]))
        .orderBy(desc(studioRenders.createdAt));
      const renders = await Promise.all(rows.map(freestyleRenderOf));
      return renders.flatMap((render) => (render === undefined ? [] : [render]));
    },

    /**
     * What `studio-render` reports. Only a rendering Render takes it: a
     * report on a Render that ended (late, or made in the browser) is dropped.
     */
    async report({ renderId, outcome }: RenderCallback): Promise<void> {
      const messages = await locked(async (tx) => {
        const [row] = await tx.select().from(studioRenders).where(eq(studioRenders.id, renderId));
        if (row?.status !== 'rendering') return [];
        const now = clock.now();
        switch (outcome.status) {
          case 'progress':
            await tx
              .update(studioRenders)
              .set({ progress: outcome.progress })
              .where(eq(studioRenders.id, renderId));
            return [];
          case 'failed':
            return failAttempt(tx, row, outcome.error, now);
          case 'done': {
            const before = await monthMs(tx, now);
            await tx
              .update(studioRenders)
              .set({
                status: 'done',
                renderer: 'server',
                progress: 1,
                finishedAt: now,
                durationMs: spent(row, now),
                videoKey: videoKey(row.id),
                videoBytes: outcome.bytes,
                videoSeconds: outcome.seconds,
                error: null,
              })
              .where(eq(studioRenders.id, renderId));
            await tx
              .update(studioSettings)
              .set({ renderFailuresInRow: 0 })
              .where(eq(studioSettings.id, 1));
            const cap = MONTHLY_SERVER_MINUTES * 60_000;
            const after = before + spent(row, now) - (row.durationMs ?? 0);
            return before < cap && after >= cap
              ? [
                  `Студія: ${String(MONTHLY_SERVER_MINUTES)} хвилин рендеру на сервері цього місяця вичерпано. До кінця місяця відео робить браузер.`,
                ]
              : [];
          }
        }
      });
      for (const message of messages) await tellOwner(message);
      await advance();
    },

    /**
     * Keeps the MP4 the browser made for a Render that is not done, as made
     * in the browser. A server render still running for it is dropped.
     */
    async browserVideo(id: string, bytes: Uint8Array): Promise<Render | undefined> {
      const row = await keepBrowserVideo(id, bytes);
      return row === undefined ? undefined : renderOf(row);
    },

    /** `browserVideo` for a free-style video's Render. */
    async browserFreestyleVideo(
      id: string,
      bytes: Uint8Array,
    ): Promise<FreestyleRender | undefined> {
      const row = await keepBrowserVideo(id, bytes);
      return row === undefined ? undefined : freestyleRenderOf(row);
    },

    /** The admin's «Студія» block (#2244): whether the server renders, and the failures in a row. */
    async serverRender(): Promise<{ serverRender: boolean; failuresInRow: number }> {
      return locked(async (tx) => {
        const settings = await settingsOf(tx);
        return { serverRender: settings.serverRender, failuresInRow: settings.renderFailuresInRow };
      });
    },

    /** The admin's button (#2244): the server renders again, the failures counted from 0. */
    async enableServerRender(): Promise<void> {
      await locked((tx) =>
        tx
          .update(studioSettings)
          .set({ serverRender: true, renderFailuresInRow: 0 })
          .where(eq(studioSettings.id, 1)),
      );
    },

    /** The server minutes of the clock's month, for «Витрачено». */
    async serverMinutesMonth(): Promise<number> {
      return (await monthMs(db, clock.now())) / 60_000;
    },
  };
}

export type RenderQueue = ReturnType<typeof createRenderQueue>;
