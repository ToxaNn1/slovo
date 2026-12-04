import {
  MONTHLY_SERVER_MINUTES,
  RENDER_MAX_SECONDS,
  type RenderCallback,
  type RenderState,
  SIZES,
  type Size,
} from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, ne, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioRenders, studioSettings } from '../../database/schema';
import type { GroupPostOutcome, StudioPorts } from '../studio-ports';
import { groupPost } from '../telegram/group-post';
import type { StudioOwnerAlerts, StudioProblem } from '../telegram/owner-alerts';
import {
  type RenderableSubject,
  type RenderBase,
  type RenderRow as Row,
  type RenderSubject,
  renderSubjects,
  sizeOf,
  type Tx,
} from './render-subjects';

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
  scenario: 'a Scenario is no longer rendered: make its video as a free-style video',
} as const;

export interface RenderQueueDependencies {
  readonly database: Database;
  readonly clock: Clock;
  /** The writer writes a free-style video's caption for its group post. */
  readonly ports: Pick<StudioPorts, 'files' | 'renderer' | 'messenger' | 'writer'>;
  /** The owner hears of a failed render, the lock and the month's minutes, once a Kyiv day each. */
  readonly alerts: StudioOwnerAlerts;
  /** The URL `studio-render` reports progress and the outcome to. */
  readonly callbackUrl: string;
  /** A page of the studio by its path, `/generations/<id>` say, for the group post's link. */
  readonly studioUrl: (path: string) => string;
  /**
   * The build of the free-style runtime this deploy renders with
   * (`readRuntimeBuild`): part of a free-style Render's revision, so a
   * runtime fix renders anew instead of handing back an old video.
   */
  readonly freestyleRuntime: string;
}

/** Why a done Render could not be posted to the group again. */
export type PostAgainRefusal = 'no-render' | 'not-done';

/** What a report changed: the owner's problems, and whether the Render just finished. */
interface Reported {
  readonly problems: StudioProblem[];
  readonly finished: boolean;
}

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
  alerts,
  callbackUrl,
  studioUrl,
  freestyleRuntime,
}: RenderQueueDependencies) {
  const { db } = database;
  const subjects = renderSubjects({ database, clock, ports, studioUrl, freestyleRuntime });
  /** The kinds the queue still renders; a Scenario's Render is only shown and posted again. */
  const renderable = [subjects.overlay, subjects.freestyle] as const;
  const subjectOf = (row: Row) =>
    [...renderable, subjects.scenario].find((subject) => subject.idOf(row) !== null);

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

  const tell = async (problems: readonly StudioProblem[]) => {
    for (const problem of problems) await alerts.report(problem);
  };

  /** Ends the current attempt of a rendering row with its server time logged. */
  function spent(row: Row, now: Date): number {
    const ms = row.startedAt === null ? 0 : Math.max(0, now.getTime() - row.startedAt.getTime());
    return (row.durationMs ?? 0) + ms;
  }

  /** One attempt failed: try once more, or fail the Render and count it. */
  async function failAttempt(tx: Tx, row: Row, error: string, now: Date): Promise<StudioProblem[]> {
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
    const problems: StudioProblem[] = [
      // No Render of a Generation renders any more: the owner reads the error alone.
      { kind: 'render-failed', word: '', error },
    ];
    if (lock) problems.push({ kind: 'server-render-locked', failuresInRow: inRow });
    return problems;
  }

  /** Fails, or retries, every render that ran past its time. */
  async function sweep(tx: Tx, now: Date): Promise<StudioProblem[]> {
    const late = await tx
      .select()
      .from(studioRenders)
      .where(
        and(
          eq(studioRenders.status, 'rendering'),
          lt(studioRenders.startedAt, new Date(now.getTime() - RENDER_MAX_SECONDS * 1000)),
        ),
      );
    const problems: StudioProblem[] = [];
    for (const row of late)
      problems.push(...(await failAttempt(tx, row, RENDER_ERRORS.timeout, now)));
    return problems;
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
        let next: Row | undefined;
        let subject: RenderableSubject<never, unknown> | undefined;
        for (;;) {
          [next] = await tx
            .select()
            .from(studioRenders)
            .where(eq(studioRenders.status, 'queued'))
            .orderBy(asc(studioRenders.createdAt), asc(studioRenders.id))
            .limit(1);
          if (next === undefined) return { messages, started: undefined };
          const of = next;
          subject = renderable.find((kind) => kind.idOf(of) !== null);
          if (subject !== undefined) break;
          // A Scenario's Render queued before #2365: the server no longer makes one.
          await tx
            .update(studioRenders)
            .set({ status: 'failed', finishedAt: now, error: RENDER_ERRORS.scenario })
            .where(eq(studioRenders.id, next.id));
        }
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
        const job = {
          ...(await subject.job(tx, row)),
          renderId: row.id,
          uploadUrl: await ports.files.uploadUrl(videoKey(row.id)),
          callbackUrl,
        };
        return { messages, started: { row, job } };
      });
      await tell(step.messages);
      if (step.started === undefined || ports.renderer === undefined) return;
      try {
        await ports.renderer.start(step.started.job);
        return;
      } catch (cause) {
        const error = cause instanceof Error ? cause.message : String(cause);
        const problems = await locked(async (tx): Promise<StudioProblem[]> => {
          const [row] = await tx
            .select()
            .from(studioRenders)
            .where(eq(studioRenders.id, step.started.row.id));
          if (row?.status !== 'rendering') return [];
          return failAttempt(tx, row, `studio-render did not take the job: ${error}`, clock.now());
        });
        await tell(problems);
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

  /**
   * The one drawing of Renders' states from their rows: a queued one with its
   * place and ETA, a rendering one with its progress and ETA, a done one with
   * its video, a failed one with its error. A done Render whose video the
   * cleanup deleted has none: undefined.
   */
  async function statesOf(rows: readonly Row[]): Promise<(RenderState | undefined)[]> {
    const waiting = rows.some(({ status }) => status === 'queued' || status === 'rendering');
    const [mean, queue, current] = waiting
      ? await Promise.all([
          meanSeconds(),
          db
            .select({ id: studioRenders.id })
            .from(studioRenders)
            .where(eq(studioRenders.status, 'queued'))
            .orderBy(asc(studioRenders.createdAt), asc(studioRenders.id)),
          db
            .select({ startedAt: studioRenders.startedAt })
            .from(studioRenders)
            .where(eq(studioRenders.status, 'rendering'))
            .limit(1),
        ])
      : [DEFAULT_RENDER_SECONDS, [], []];
    const positions = new Map(queue.map(({ id }, index) => [id, index + 1]));
    const now = clock.now();
    const since = (at: Date | null | undefined) =>
      at === null || at === undefined ? undefined : (now.getTime() - at.getTime()) / 1000;
    const runningSince = since(current[0]?.startedAt);
    const left = runningSince === undefined ? 0 : Math.max(0, mean - runningSince);
    return Promise.all(
      rows.map(async (row): Promise<RenderState | undefined> => {
        switch (row.status) {
          case 'done':
            if (row.videoKey === null) return undefined;
            return {
              status: 'done',
              by: row.renderer === 'browser' ? 'browser' : 'server',
              url: await ports.files.readUrl(row.videoKey),
              seconds: row.videoSeconds ?? 0,
              // Every done row has it: set as it finishes, and `off` on rows done before it.
              group: row.groupPost ?? 'off',
            };
          case 'failed':
            return { status: 'failed', error: row.error ?? RENDER_ERRORS.off };
          case 'rendering':
            return {
              status: 'rendering',
              progress: row.progress,
              etaSeconds: Math.max(0, Math.round(mean - (since(row.startedAt) ?? 0))),
            };
          default: {
            const position = positions.get(row.id) ?? 1;
            return { status: 'queued', position, etaSeconds: Math.round(left + position * mean) };
          }
        }
      }),
    );
  }

  /** The Renders of the rows as the API shows them: a row of another kind or with no state is left out. */
  async function shownOf<Shown>(
    subject: RenderSubject<Shown>,
    rows: readonly Row[],
  ): Promise<Shown[]> {
    const states = await statesOf(rows);
    const shown = await Promise.all(
      rows.map(async (row, index) => {
        const state = states[index];
        if (subject.idOf(row) === null || state === undefined) return undefined;
        const base: RenderBase = {
          id: row.id,
          size: sizeOf(row.size),
          createdAt: row.createdAt.toISOString(),
          state,
        };
        return subject.shown(row, base);
      }),
    );
    return shown.filter((render) => render !== undefined);
  }

  async function rowOf(id: string): Promise<Row | undefined> {
    const [row] = await db.select().from(studioRenders).where(eq(studioRenders.id, id));
    return row;
  }

  async function shownById<Shown>(
    subject: RenderSubject<Shown>,
    id: string,
  ): Promise<Shown | undefined> {
    const row = await rowOf(id);
    if (row === undefined) return undefined;
    const [render] = await shownOf(subject, [row]);
    return render;
  }

  /**
   * Posts a done Render, a Scenario's, an overlay's or a free-style video's,
   * to the shared group (spec #2242, decision 7) and records how it ended.
   * A post that fails leaves the Render done: the studio offers «Надіслати
   * ще раз», and the video is downloaded from the studio all the same.
   */
  async function postToGroup(row: Row): Promise<GroupPostOutcome> {
    let outcome: GroupPostOutcome = 'failed';
    try {
      const posted = await subjectOf(row)?.posted(row);
      const video =
        posted === undefined || row.videoKey === null
          ? undefined
          : await ports.files.get(row.videoKey);
      if (posted !== undefined && video !== undefined)
        outcome = await ports.messenger.postToGroup(
          groupPost({ ...posted, size: SIZES.find((size) => size === row.size) ?? '9:16', video }),
        );
    } catch {
      // Telegram or R2 failing is a failed post; the Render stays as it is.
    }
    await db
      .update(studioRenders)
      .set({ groupPost: outcome })
      .where(and(eq(studioRenders.id, row.id), eq(studioRenders.status, 'done')));
    return outcome;
  }

  /** Posts a Render that has just finished, as `postToGroup` does. */
  async function postFinished(renderId: string): Promise<void> {
    const row = await rowOf(renderId);
    if (row !== undefined) await postToGroup(row);
  }

  /** Keeps the browser's MP4 of a row that is not done, as made in the browser. */
  async function keepBrowserVideo(
    subject: RenderableSubject<never, unknown>,
    row: Row,
    bytes: Uint8Array,
  ): Promise<void> {
    if (row.status === 'done') return;
    const seconds = await subject.seconds(row);
    await ports.files.put(videoKey(row.id), { bytes, mime: 'video/mp4' });
    const now = clock.now();
    const finished = await locked((tx) =>
      tx
        .update(studioRenders)
        .set({
          status: 'done',
          renderer: 'browser',
          progress: 1,
          finishedAt: now,
          groupPost: 'pending',
          durationMs: row.status === 'rendering' ? spent(row, now) : row.durationMs,
          videoKey: videoKey(row.id),
          videoBytes: bytes.byteLength,
          videoSeconds: seconds,
        })
        .where(
          and(
            eq(studioRenders.id, row.id),
            inArray(studioRenders.status, ['queued', 'rendering', 'failed']),
          ),
        )
        .returning({ id: studioRenders.id }),
    );
    if (finished.length > 0) await postFinished(row.id);
    await advance();
  }

  /**
   * One interface for every kind the queue renders: asks for a Render of a
   * subject in a size, follows it, lists them and keeps the browser's MP4.
   */
  function rendersOf<Ask, Shown>(subject: RenderableSubject<Ask, Shown>) {
    return {
      /**
       * Asks for a Render of the subject in a size. A Render of the same
       * subject and size that has not failed is returned as it is.
       */
      async request(
        ask: Ask,
        size: Size,
      ): Promise<{ ok: true; created: boolean; render: Shown } | { ok: false }> {
        const made = await locked(async (tx) => {
          const found = await subject.find(tx, ask);
          if (found === undefined) return { ok: false } as const;
          const [kept] = await tx
            .select({ id: studioRenders.id })
            .from(studioRenders)
            .where(
              and(found.same, eq(studioRenders.size, size), ne(studioRenders.status, 'failed')),
            )
            .limit(1);
          if (kept !== undefined) return { ok: true, created: false, id: kept.id } as const;
          const [row] = await tx
            .insert(studioRenders)
            .values({ ...found.values, size, createdAt: clock.now(), status: 'queued' })
            .returning({ id: studioRenders.id });
          if (row === undefined) throw new Error('the render was not made');
          return { ok: true, created: true, id: row.id } as const;
        });
        if (!made.ok) return made;
        await advance();
        const render = await shownById(subject, made.id);
        if (render === undefined) throw new Error('the render is gone');
        return { ok: true, created: made.created, render };
      },

      /** The Render with the id as it is now, the queue moved on first; undefined when none of this kind. */
      async get(id: string): Promise<Shown | undefined> {
        await advance();
        return shownById(subject, id);
      },

      list: (filter: ListFilter) => listOf(subject, filter),

      /**
       * Keeps the MP4 the browser made for a Render that is not done, as
       * made in the browser. A server render still running for it is dropped.
       */
      async browserVideo(id: string, bytes: Uint8Array): Promise<Shown | undefined> {
        const row = await rowOf(id);
        if (row === undefined || subject.idOf(row) === null) return undefined;
        await keepBrowserVideo(subject, row, bytes);
        return shownById(subject, id);
      },
    };
  }

  /** The Renders of a kind as they are now, newest first, the queue moved on first. */
  async function listOf<Shown>(
    subject: RenderSubject<Shown>,
    { subjects: ids, limit }: ListFilter,
  ): Promise<Shown[]> {
    if (ids?.length === 0) return [];
    await advance();
    const query = db
      .select()
      .from(studioRenders)
      .where(ids === undefined ? isNotNull(subject.column) : inArray(subject.column, [...ids]))
      .orderBy(desc(studioRenders.createdAt), desc(studioRenders.id));
    return shownOf(subject, await (limit === undefined ? query : query.limit(limit)));
  }

  return {
    /** The Renders of each kind the queue renders, behind one interface. */
    renders: {
      overlay: rendersOf(subjects.overlay),
      freestyle: rendersOf(subjects.freestyle),
      /** A Scenario's Renders, made before #2365: only listed, for the history. */
      scenario: { list: (filter: ListFilter) => listOf(subjects.scenario, filter) },
    },

    /**
     * What `studio-render` reports. Only a rendering Render takes it: a
     * report on a Render that ended (late, or made in the browser) is dropped.
     */
    async report({ renderId, outcome }: RenderCallback): Promise<void> {
      const { problems, finished } = await locked(async (tx): Promise<Reported> => {
        const [row] = await tx.select().from(studioRenders).where(eq(studioRenders.id, renderId));
        if (row?.status !== 'rendering') return { problems: [], finished: false };
        const now = clock.now();
        switch (outcome.status) {
          case 'progress':
            await tx
              .update(studioRenders)
              .set({ progress: outcome.progress })
              .where(eq(studioRenders.id, renderId));
            return { problems: [], finished: false };
          case 'failed':
            return { problems: await failAttempt(tx, row, outcome.error, now), finished: false };
          case 'done': {
            const before = await monthMs(tx, now);
            await tx
              .update(studioRenders)
              .set({
                status: 'done',
                renderer: 'server',
                progress: 1,
                finishedAt: now,
                groupPost: 'pending',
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
            const problems: StudioProblem[] =
              before < cap && after >= cap
                ? [
                    {
                      kind: 'server-minutes-cap',
                      minutes: Math.round(after / 60_000),
                      capMinutes: MONTHLY_SERVER_MINUTES,
                    },
                  ]
                : [];
            return { problems, finished: true };
          }
        }
      });
      await tell(problems);
      if (finished) await postFinished(renderId);
      await advance();
    },

    /**
     * «Надіслати ще раз»: posts a done Render of any kind to the group again
     * and records how it ended.
     */
    async postAgain(
      id: string,
    ): Promise<{ ok: true; outcome: GroupPostOutcome } | { ok: false; refusal: PostAgainRefusal }> {
      const row = await rowOf(id);
      if (row === undefined) return { ok: false, refusal: 'no-render' };
      if (row.status !== 'done') return { ok: false, refusal: 'not-done' };
      await db
        .update(studioRenders)
        .set({ groupPost: 'pending' })
        .where(eq(studioRenders.id, row.id));
      return { ok: true, outcome: await postToGroup(row) };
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

/** Which Renders of a kind a list holds: those of the subjects named, or the newest up to a limit. */
export interface ListFilter {
  readonly subjects?: readonly string[];
  readonly limit?: number;
}

export type RenderQueue = ReturnType<typeof createRenderQueue>;
