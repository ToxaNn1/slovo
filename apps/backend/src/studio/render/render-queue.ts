import {
  MONTHLY_SERVER_MINUTES,
  type Overlay,
  type OverlayRender,
  type OverlayRenderRequest,
  overlaySeconds,
  RENDER_MAX_SECONDS,
  type Source,
  scenarioSeconds,
  type FreestyleRender,
  type Render,
  type RenderCallback,
  type RenderJob,
  type RenderRequest,
  type RenderState,
  type Scenario,
  SIZES,
  type Size,
} from '@slovo/contracts/studio';
import { createHash } from 'node:crypto';

import type { Clock } from '@slovo/server-core';
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, ne, or, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import {
  studioFreestyles,
  studioGenerations,
  studioMusic,
  studioRenders,
  studioSettings,
  studioSources,
} from '../../database/schema';
import { freestyleVideoOf } from '../freestyle/video';
import type { GroupPostOutcome, StudioPorts } from '../studio-ports';
import { type FinishedRender, groupPost, plainCaption, sourceTitle } from '../telegram/group-post';
import type { StudioOwnerAlerts, StudioProblem } from '../telegram/owner-alerts';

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
  readonly ports: Pick<StudioPorts, 'files' | 'renderer' | 'messenger'>;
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

/** Why a Render could not be asked for. */
export type RequestRefusal = 'no-generation' | 'no-scenario' | 'no-freestyle';

type Row = typeof studioRenders.$inferSelect;
type SourceRow = typeof studioSources.$inferSelect;

/** A row of a Scenario's Render, of an uploaded video's with our overlay (#2255) or of a free-style video's (#2256). */
type Of =
  | { readonly kind: 'scenario'; readonly generationId: string; readonly scenario: number }
  | { readonly kind: 'overlay'; readonly sourceId: string; readonly overlay: Overlay }
  | { readonly kind: 'freestyle'; readonly freestyleId: string };

/** What the row renders; the table's check keeps exactly one of the three whole. */
function ofRow(row: Row): Of {
  if (row.generationId !== null && row.scenario !== null)
    return { kind: 'scenario', generationId: row.generationId, scenario: row.scenario };
  if (row.sourceId !== null && row.overlay !== null)
    return { kind: 'overlay', sourceId: row.sourceId, overlay: row.overlay };
  if (row.freestyleId !== null) return { kind: 'freestyle', freestyleId: row.freestyleId };
  throw new Error(`Render ${row.id} renders neither a Scenario, an overlay nor a free-style video`);
}

/** The source as the API shows it. */
export function sourceOf(row: SourceRow): Source {
  return {
    id: row.id,
    name: row.name,
    mime: row.mime === 'video/quicktime' ? 'video/quicktime' : 'video/mp4',
    bytes: row.bytes,
    seconds: row.seconds,
    width: row.width,
    height: row.height,
    createdAt: row.createdAt.toISOString(),
  };
}
/** What a report changed: the owner's problems, and whether the Render just finished. */
interface Reported {
  readonly problems: StudioProblem[];
  readonly finished: boolean;
}

type Tx = Parameters<Parameters<Database['db']['transaction']>[0]>[0];

/** The longest idea a group post names as its word. */
const WORD_CHARACTERS = 60;

const videoKey = (renderId: string) => `${RENDERS_FOLDER}${renderId}.mp4`;

/** The revision of a Scenario a Render is asked for: the hash of it as stored. */
const scenarioRevision = (scenario: Scenario) =>
  `scenario ${createHash('sha256').update(JSON.stringify(scenario)).digest('base64url')}`;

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

  /** What the Render's Generation is about, as the owner reads it. */
  async function wordOf(tx: Tx, row: Row): Promise<string> {
    // An overlay's Render has no Generation: the owner reads «Наш логотип на відео» there.
    if (row.generationId === null) return '';
    const [generation] = await tx
      .select({ request: studioGenerations.request })
      .from(studioGenerations)
      .where(eq(studioGenerations.id, row.generationId));
    const subject = generation?.request.subject;
    if (subject === undefined) return '';
    return subject.kind === 'word' ? subject.lemma : subject.text;
  }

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
      { kind: 'render-failed', word: await wordOf(tx, row), error },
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

  async function jobOf(tx: Tx, row: Row): Promise<RenderJob> {
    const of = ofRow(row);
    if (of.kind === 'freestyle') {
      const [freestyle] = await tx
        .select()
        .from(studioFreestyles)
        .where(eq(studioFreestyles.id, of.freestyleId));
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
    if (of.kind === 'overlay') {
      const [source] = await tx
        .select()
        .from(studioSources)
        .where(eq(studioSources.id, of.sourceId));
      if (source === undefined) throw new Error(`the source of Render ${row.id} is gone`);
      return {
        renderId: row.id,
        overlay: of.overlay,
        source: {
          url: await ports.files.readUrl(source.key),
          seconds: source.seconds,
          width: source.width,
          height: source.height,
        },
        size: row.size as Size,
        uploadUrl: await ports.files.uploadUrl(videoKey(row.id)),
        callbackUrl,
      };
    }
    const [generation] = await tx
      .select({ scenarios: studioGenerations.scenarios })
      .from(studioGenerations)
      .where(eq(studioGenerations.id, of.generationId));
    const scenario = generation?.scenarios[of.scenario];
    if (scenario === undefined) throw new Error(`the Scenario of Render ${row.id} is gone`);
    let music: Extract<RenderJob, { music: unknown }>['music'] = null;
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

  async function stateOf(row: Row): Promise<RenderState> {
    const now = clock.now();
    switch (row.status) {
      case 'done':
        return {
          status: 'done',
          by: row.renderer === 'browser' ? 'browser' : 'server',
          url: await ports.files.readUrl(row.videoKey ?? videoKey(row.id)),
          seconds: row.videoSeconds ?? 0,
          // Every done row has it: set as it finishes, and `off` on rows done before it.
          group: row.groupPost ?? 'off',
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

  /** A Scenario's Render; undefined for an overlay's. */
  async function renderOf(row: Row): Promise<Render | undefined> {
    const of = ofRow(row);
    if (of.kind !== 'scenario') return undefined;
    return {
      id: row.id,
      generationId: of.generationId,
      scenario: of.scenario,
      size: row.size as Size,
      createdAt: row.createdAt.toISOString(),
      state: await stateOf(row),
    };
  }

  /** An overlay's Render; undefined for a Scenario's. */
  async function overlayRenderOf(row: Row): Promise<OverlayRender | undefined> {
    const of = ofRow(row);
    if (of.kind !== 'overlay') return undefined;
    const [source] = await db.select().from(studioSources).where(eq(studioSources.id, of.sourceId));
    if (source === undefined) return undefined;
    return {
      id: row.id,
      source: sourceOf(source),
      overlay: of.overlay,
      size: row.size as Size,
      createdAt: row.createdAt.toISOString(),
      state: await stateOf(row),
    };
  }

  /** The Render of a free-style video; undefined for a Scenario's. */
  async function freestyleRenderOf(row: Row): Promise<FreestyleRender | undefined> {
    const of = ofRow(row);
    if (of.kind !== 'freestyle') return undefined;
    return {
      id: row.id,
      freestyleId: of.freestyleId,
      size: row.size as Size,
      createdAt: row.createdAt.toISOString(),
      state: await stateOf(row),
    };
  }

  async function rowOf(id: string): Promise<Row | undefined> {
    const [row] = await db.select().from(studioRenders).where(eq(studioRenders.id, id));
    return row;
  }

  /** The seconds of the video a row makes, for a browser upload. */
  async function secondsOf(row: Row): Promise<number> {
    const of = ofRow(row);
    if (of.kind === 'freestyle') {
      const [freestyle] = await db
        .select({ request: studioFreestyles.request })
        .from(studioFreestyles)
        .where(eq(studioFreestyles.id, of.freestyleId));
      return freestyle?.request.seconds ?? 0;
    }
    if (of.kind === 'overlay') {
      const [source] = await db
        .select({ seconds: studioSources.seconds })
        .from(studioSources)
        .where(eq(studioSources.id, of.sourceId));
      return source === undefined ? 0 : overlaySeconds(source, of.overlay);
    }
    const [generation] = await db
      .select({ scenarios: studioGenerations.scenarios })
      .from(studioGenerations)
      .where(eq(studioGenerations.id, of.generationId));
    const scenario = generation?.scenarios[of.scenario];
    return scenario === undefined ? 0 : scenarioSeconds(scenario);
  }

  /** What the group post says of a row's subject; undefined once the subject is gone. */
  async function postedAs(of: Of): Promise<Omit<FinishedRender, 'size' | 'video'> | undefined> {
    switch (of.kind) {
      case 'scenario': {
        const [generation] = await db
          .select({ request: studioGenerations.request, scenarios: studioGenerations.scenarios })
          .from(studioGenerations)
          .where(eq(studioGenerations.id, of.generationId));
        const scenario = generation?.scenarios[of.scenario];
        if (generation === undefined || scenario === undefined) return undefined;
        const { subject } = generation.request;
        return {
          title: subject.kind === 'word' ? subject.lemma : subject.text.slice(0, WORD_CHARACTERS),
          scenario,
          historyUrl: studioUrl(`/generations/${encodeURIComponent(of.generationId)}`),
        };
      }
      case 'overlay': {
        const [source] = await db
          .select({ name: studioSources.name })
          .from(studioSources)
          .where(eq(studioSources.id, of.sourceId));
        if (source === undefined) return undefined;
        return {
          title: sourceTitle(source.name),
          scenario: plainCaption(of.overlay.text?.text ?? ''),
          historyUrl: studioUrl('/overlay'),
        };
      }
      case 'freestyle': {
        const [freestyle] = await db
          .select({ request: studioFreestyles.request })
          .from(studioFreestyles)
          .where(eq(studioFreestyles.id, of.freestyleId));
        if (freestyle === undefined) return undefined;
        const { prompt, post } = freestyle.request;
        if (post !== null) {
          // A Reading's video: its title is the prompt's first line, its caption the Reading's.
          const [title = ''] = prompt.split('\n');
          return {
            title: title.slice(0, WORD_CHARACTERS),
            scenario: post,
            historyUrl: studioUrl('/history'),
          };
        }
        const title = prompt.slice(0, WORD_CHARACTERS);
        return {
          title,
          scenario: plainCaption(title === prompt ? '' : prompt),
          historyUrl: studioUrl('/history'),
        };
      }
    }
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
      const posted = await postedAs(ofRow(row));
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
  async function keepBrowserVideo(row: Row, bytes: Uint8Array): Promise<Row | undefined> {
    if (row.status === 'done') return row;
    const seconds = await secondsOf(row);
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
    return rowOf(row.id);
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
        const stored = generation.scenarios[scenario];
        if (generation.status !== 'ready' || stored === undefined)
          return { ok: false, refusal: 'no-scenario' } as const;
        const revision = scenarioRevision(stored);
        const [kept] = await tx
          .select({ id: studioRenders.id })
          .from(studioRenders)
          .where(
            and(
              eq(studioRenders.generationId, generationId),
              eq(studioRenders.scenario, scenario),
              eq(studioRenders.size, size),
              eq(studioRenders.revision, revision),
              ne(studioRenders.status, 'failed'),
            ),
          )
          .limit(1);
        if (kept !== undefined) return { ok: true, created: false, id: kept.id } as const;
        const [row] = await tx
          .insert(studioRenders)
          .values({
            generationId,
            scenario,
            size,
            revision,
            createdAt: clock.now(),
            status: 'queued',
          })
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
     * `request` does for a Scenario: the stored module, no model call. A
     * rewritten or repaired module, a version of its own, renders anew, and
     * so does every module once a deploy changed the runtime build.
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
          .select({ status: studioFreestyles.status, version: studioFreestyles.version })
          .from(studioFreestyles)
          .where(eq(studioFreestyles.id, freestyleId));
        if (freestyle?.status !== 'ready') return { ok: false, refusal: 'no-freestyle' } as const;
        const revision = `version ${String(freestyle.version)} runtime ${freestyleRuntime}`;
        const [kept] = await tx
          .select({ id: studioRenders.id })
          .from(studioRenders)
          .where(
            and(
              eq(studioRenders.freestyleId, freestyleId),
              eq(studioRenders.size, size),
              eq(studioRenders.revision, revision),
              ne(studioRenders.status, 'failed'),
            ),
          )
          .limit(1);
        if (kept !== undefined) return { ok: true, created: false, id: kept.id } as const;
        const [row] = await tx
          .insert(studioRenders)
          .values({ freestyleId, size, revision, createdAt: clock.now(), status: 'queued' })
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
     * Asks for a Render of an uploaded video with our overlay in a size, on
     * the same queue and guards as a Scenario's. A Render of the same source,
     * overlay and size that has not failed is returned as it is.
     */
    async requestOverlay({
      sourceId,
      overlay,
      size,
    }: OverlayRenderRequest): Promise<
      { ok: true; created: boolean; render: OverlayRender } | { ok: false }
    > {
      const made = await locked(async (tx) => {
        const [source] = await tx
          .select({ id: studioSources.id })
          .from(studioSources)
          .where(eq(studioSources.id, sourceId));
        if (source === undefined) return { ok: false } as const;
        const [kept] = await tx
          .select({ id: studioRenders.id })
          .from(studioRenders)
          .where(
            and(
              eq(studioRenders.sourceId, sourceId),
              eq(studioRenders.size, size),
              sql`${studioRenders.overlay} = ${JSON.stringify(overlay)}::jsonb`,
              ne(studioRenders.status, 'failed'),
            ),
          )
          .limit(1);
        if (kept !== undefined) return { ok: true, created: false, id: kept.id } as const;
        const [row] = await tx
          .insert(studioRenders)
          .values({ sourceId, overlay, size, createdAt: clock.now(), status: 'queued' })
          .returning({ id: studioRenders.id });
        if (row === undefined) throw new Error('the render was not made');
        return { ok: true, created: true, id: row.id } as const;
      });
      if (!made.ok) return made;
      await advance();
      const row = await rowOf(made.id);
      const render = row === undefined ? undefined : await overlayRenderOf(row);
      if (render === undefined) throw new Error('the render is gone');
      return { ok: true, created: made.created, render };
    },

    /** The overlay's Render with the id as it is now, the queue moved on first. */
    async getOverlay(id: string): Promise<OverlayRender | undefined> {
      await advance();
      const row = await rowOf(id);
      return row === undefined ? undefined : overlayRenderOf(row);
    },

    /** The overlays' Renders, newest first: their part of the history. */
    async overlayRenders(limit: number): Promise<OverlayRender[]> {
      await advance();
      const rows = await db
        .select()
        .from(studioRenders)
        .where(isNotNull(studioRenders.sourceId))
        .orderBy(desc(studioRenders.createdAt), desc(studioRenders.id))
        .limit(limit);
      const renders = await Promise.all(rows.map(overlayRenderOf));
      return renders.filter((render) => render !== undefined);
    },

    /** Keeps the MP4 the browser made of an overlay's Render, as `browserVideo` does a Scenario's. */
    async browserOverlayVideo(id: string, bytes: Uint8Array): Promise<OverlayRender | undefined> {
      const row = await rowOf(id);
      if (row === undefined || ofRow(row).kind !== 'overlay') return undefined;
      const kept = await keepBrowserVideo(row, bytes);
      return kept === undefined ? undefined : overlayRenderOf(kept);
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
     * Keeps the MP4 the browser made for a Render that is not done, as made
     * in the browser. A server render still running for it is dropped.
     */
    async browserVideo(id: string, bytes: Uint8Array): Promise<Render | undefined> {
      const row = await rowOf(id);
      if (row === undefined || ofRow(row).kind !== 'scenario') return undefined;
      const kept = await keepBrowserVideo(row, bytes);
      return kept === undefined ? undefined : renderOf(kept);
    },

    /** `browserVideo` for a free-style video's Render. */
    async browserFreestyleVideo(
      id: string,
      bytes: Uint8Array,
    ): Promise<FreestyleRender | undefined> {
      const row = await rowOf(id);
      if (row === undefined || ofRow(row).kind !== 'freestyle') return undefined;
      const kept = await keepBrowserVideo(row, bytes);
      return kept === undefined ? undefined : freestyleRenderOf(kept);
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

export type RenderQueue = ReturnType<typeof createRenderQueue>;
