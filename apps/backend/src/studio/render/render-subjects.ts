import {
  type FreestyleRender,
  type OverlayRender,
  overlaySeconds,
  type Render,
  type RenderJob,
  type RenderState,
  SIZES,
  type Size,
  type Source,
} from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { eq, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import type { Database } from '../../database/database';
import {
  studioFreestyles,
  studioGenerations,
  studioRenders,
  studioSources,
} from '../../database/schema';
import { freestyleCaption } from '../freestyle/caption';
import { freestyleVideoOf } from '../freestyle/video';
import type { StudioLimits } from '../limits/studio-limits';
import type { StudioPorts } from '../studio-ports';
import { type FinishedRender, plainCaption, sourceTitle } from '../telegram/group-post';

export type RenderRow = typeof studioRenders.$inferSelect;
type SourceRow = typeof studioSources.$inferSelect;
export type Tx = Parameters<Parameters<Database['db']['transaction']>[0]>[0];

/** What every Render the API shows carries, whatever it renders. */
export interface RenderBase {
  readonly id: string;
  readonly size: Size;
  readonly createdAt: string;
  readonly state: RenderState;
}

/** What the group post says of a Render's subject. */
export type Posted = Omit<FinishedRender, 'size' | 'video'>;

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** A job without what the queue adds to every job. */
export type JobOfSubject = DistributiveOmit<RenderJob, 'renderId' | 'uploadUrl' | 'callbackUrl'>;

/** The subject columns of a new Render, and when a Render already there is the same one. */
export interface Found {
  readonly values: Pick<
    typeof studioRenders.$inferInsert,
    'freestyleId' | 'sourceId' | 'overlay' | 'revision'
  >;
  readonly same: SQL;
}

/**
 * What a Render renders, described once per kind: which column names it, what
 * the group post says of it and how the API shows its Render.
 */
export interface RenderSubject<Shown> {
  /** The column naming the subject: set on the rows of this kind only. */
  readonly column: AnyPgColumn;
  readonly idOf: (row: RenderRow) => string | null;
  /** Undefined once the subject is gone. */
  readonly posted: (row: RenderRow) => Promise<Posted | undefined>;
  /** Undefined once the subject is gone. */
  readonly shown: (row: RenderRow, base: RenderBase) => Promise<Shown | undefined>;
}

/** A subject the queue still renders: how to find it, its job and its seconds. */
export interface RenderableSubject<Ask, Shown> extends RenderSubject<Shown> {
  /** Undefined when there is nothing to render. */
  readonly find: (tx: Tx, ask: Ask) => Promise<Found | undefined>;
  readonly job: (tx: Tx, row: RenderRow) => Promise<JobOfSubject>;
  /** The seconds of the video the row makes, for a browser upload. */
  readonly seconds: (row: RenderRow) => Promise<number>;
}

export interface RenderSubjectsDependencies {
  readonly database: Database;
  readonly clock: Clock;
  readonly ports: Pick<StudioPorts, 'files' | 'writer'>;
  /** The month's budget a free-style video's caption is asked within. */
  readonly limits: Pick<StudioLimits, 'spend'>;
  /** A page of the studio by its path, for the group post's link. */
  readonly studioUrl: (path: string) => string;
  /** The build of the free-style runtime: part of a free-style Render's revision. */
  readonly freestyleRuntime: string;
}

/** The longest idea a group post names as its word. */
const WORD_CHARACTERS = 60;

/** The table's checks keep the size to the contract's values. */
export const sizeOf = (size: string): Size => SIZES.find((known) => known === size) ?? '9:16';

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

/** The subject id of a row the queue only reaches through its kind. */
function idIn(row: RenderRow, id: string | null): string {
  if (id === null) throw new Error(`Render ${row.id} is of another kind`);
  return id;
}

/**
 * The kinds of Render subject (spec #2242, #2255, #2256): an uploaded video
 * with our overlay, a free-style video, and a Scenario, kept only for the
 * done Renders made before a Scenario's video became a free-style one.
 */
export function renderSubjects({
  database,
  clock,
  ports,
  limits,
  studioUrl,
  freestyleRuntime,
}: RenderSubjectsDependencies) {
  const { db } = database;

  const overlay: RenderableSubject<OverlayAsk, OverlayRender> = {
    column: studioRenders.sourceId,
    idOf: (row) => row.sourceId,
    async find(tx, { sourceId, overlay: ask }) {
      const [source] = await tx
        .select({ id: studioSources.id })
        .from(studioSources)
        .where(eq(studioSources.id, sourceId));
      if (source === undefined) return undefined;
      return {
        values: { sourceId, overlay: ask },
        same: sql`${studioRenders.sourceId} = ${sourceId} and ${studioRenders.overlay} = ${JSON.stringify(ask)}::jsonb`,
      };
    },
    async job(tx, row) {
      const [source] = await tx
        .select()
        .from(studioSources)
        .where(eq(studioSources.id, idIn(row, row.sourceId)));
      if (source === undefined || row.overlay === null)
        throw new Error(`the source of Render ${row.id} is gone`);
      return {
        kind: 'overlay',
        overlay: row.overlay,
        source: {
          url: await ports.files.readUrl(source.key),
          seconds: source.seconds,
          width: source.width,
          height: source.height,
        },
        size: sizeOf(row.size),
      };
    },
    async seconds(row) {
      const [source] = await db
        .select({ seconds: studioSources.seconds })
        .from(studioSources)
        .where(eq(studioSources.id, idIn(row, row.sourceId)));
      return source === undefined || row.overlay === null ? 0 : overlaySeconds(source, row.overlay);
    },
    async posted(row) {
      const [source] = await db
        .select({ name: studioSources.name })
        .from(studioSources)
        .where(eq(studioSources.id, idIn(row, row.sourceId)));
      if (source === undefined) return undefined;
      return {
        title: sourceTitle(source.name),
        scenario: plainCaption(row.overlay?.text?.text ?? ''),
        historyUrl: studioUrl('/overlay'),
      };
    },
    async shown(row, base) {
      const [source] = await db
        .select()
        .from(studioSources)
        .where(eq(studioSources.id, idIn(row, row.sourceId)));
      if (source === undefined || row.overlay === null) return undefined;
      return { ...base, source: sourceOf(source), overlay: row.overlay };
    },
  };

  const freestyle: RenderableSubject<FreestyleAsk, FreestyleRender> = {
    column: studioRenders.freestyleId,
    idOf: (row) => row.freestyleId,
    /** A rewritten or repaired module, and every module once the runtime build changed, renders anew. */
    async find(tx, { freestyleId }) {
      const [found] = await tx
        .select({ status: studioFreestyles.status, version: studioFreestyles.version })
        .from(studioFreestyles)
        .where(eq(studioFreestyles.id, freestyleId));
      if (found?.status !== 'ready') return undefined;
      const revision = `version ${String(found.version)} runtime ${freestyleRuntime}`;
      return {
        values: { freestyleId, revision },
        same: sql`${studioRenders.freestyleId} = ${freestyleId} and ${studioRenders.revision} = ${revision}`,
      };
    },
    async job(tx, row) {
      const [found] = await tx
        .select()
        .from(studioFreestyles)
        .where(eq(studioFreestyles.id, idIn(row, row.freestyleId)));
      const video =
        found === undefined
          ? undefined
          : await freestyleVideoOf({ db: tx }, ports.files, found, sizeOf(row.size));
      if (video === undefined) throw new Error(`the free-style video of Render ${row.id} is gone`);
      return { kind: 'freestyle', freestyle: video };
    },
    async seconds(row) {
      const [found] = await db
        .select({ request: studioFreestyles.request })
        .from(studioFreestyles)
        .where(eq(studioFreestyles.id, idIn(row, row.freestyleId)));
      return found?.request.seconds ?? 0;
    },
    async posted(row) {
      const freestyleId = idIn(row, row.freestyleId);
      const [found] = await db
        .select({ request: studioFreestyles.request, caption: studioFreestyles.caption })
        .from(studioFreestyles)
        .where(eq(studioFreestyles.id, freestyleId));
      if (found === undefined) return undefined;
      const { prompt, post } = found.request;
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
      const ready = await freestyleCaption(
        { database, writer: ports.writer, now: () => clock.now(), limits },
        { id: freestyleId, prompt, caption: found.caption },
      ).catch(() => undefined);
      return {
        title,
        scenario: ready === undefined ? plainCaption(title === prompt ? '' : prompt) : { ready },
        historyUrl: studioUrl('/history'),
      };
    },
    shown: (row, base) => Promise.resolve({ ...base, freestyleId: idIn(row, row.freestyleId) }),
  };

  const scenario: RenderSubject<Render> = {
    column: studioRenders.generationId,
    idOf: (row) => row.generationId,
    async posted(row) {
      const generationId = idIn(row, row.generationId);
      const [generation] = await db
        .select({ request: studioGenerations.request, scenarios: studioGenerations.scenarios })
        .from(studioGenerations)
        .where(eq(studioGenerations.id, generationId));
      const found = row.scenario === null ? undefined : generation?.scenarios[row.scenario];
      if (generation === undefined || found === undefined) return undefined;
      const { subject } = generation.request;
      return {
        title: subject.kind === 'word' ? subject.lemma : subject.text.slice(0, WORD_CHARACTERS),
        scenario: found,
        historyUrl: studioUrl(`/generations/${encodeURIComponent(generationId)}`),
      };
    },
    shown: (row, base) =>
      Promise.resolve(
        row.scenario === null
          ? undefined
          : { ...base, generationId: idIn(row, row.generationId), scenario: row.scenario },
      ),
  };

  return { overlay, freestyle, scenario };
}

/** An ask for a Render of an uploaded video with our overlay; the size goes beside it. */
export interface OverlayAsk {
  readonly sourceId: string;
  readonly overlay: NonNullable<RenderRow['overlay']>;
}

/** An ask for a Render of a ready free-style video; the size goes beside it. */
export interface FreestyleAsk {
  readonly freestyleId: string;
}

export type RenderSubjects = ReturnType<typeof renderSubjects>;
