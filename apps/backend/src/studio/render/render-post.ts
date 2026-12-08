/**
 * The group post of a done Render (spec #2242, decision 7): what it says of
 * the Render's subject, a free-style video's caption included, posted with
 * the video to the shared Telegram group. It reacts to «Render done»; the
 * render queue itself calls no model and posts nothing.
 */
import { SIZES } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { eq } from 'drizzle-orm';

import type { Database } from '../../database/database';
import {
  studioFreestyles,
  studioGenerations,
  studioRenders,
  studioSources,
} from '../../database/schema';
import { freestyleCaption } from '../freestyle/caption';
import type { StudioLimits } from '../limits/studio-limits';
import type { GroupPostOutcome, StudioPorts } from '../studio-ports';
import { type FinishedRender, groupPost, plainCaption, sourceTitle } from '../telegram/group-post';

type RenderRow = typeof studioRenders.$inferSelect;

/** What the group post says of a Render's subject. */
type Posted = Omit<FinishedRender, 'size' | 'video'>;

/** The longest idea a group post names as its word. */
const WORD_CHARACTERS = 60;

export interface RenderPostDependencies {
  readonly database: Database;
  readonly clock: Clock;
  /** The writer writes a free-style video's caption. */
  readonly ports: Pick<StudioPorts, 'files' | 'messenger' | 'writer'>;
  /** The month's budget a free-style video's caption is asked within. */
  readonly limits: Pick<StudioLimits, 'spend'>;
  /** A page of the studio by its path, `/generations/<id>` say, for the post's link. */
  readonly studioUrl: (path: string) => string;
}

/** Posts a done Render to the group; how it ended, `failed` for anything that broke. */
export type RenderPost = (row: RenderRow) => Promise<GroupPostOutcome>;

export function createRenderPost({
  database,
  clock,
  ports,
  limits,
  studioUrl,
}: RenderPostDependencies): RenderPost {
  const { db } = database;

  async function ofSource(sourceId: string, row: RenderRow): Promise<Posted | undefined> {
    const [source] = await db
      .select({ name: studioSources.name })
      .from(studioSources)
      .where(eq(studioSources.id, sourceId));
    if (source === undefined) return undefined;
    return {
      title: sourceTitle(source.name),
      scenario: plainCaption(row.overlay?.text?.text ?? ''),
      historyUrl: studioUrl('/overlay'),
    };
  }

  async function ofFreestyle(freestyleId: string): Promise<Posted | undefined> {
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
  }

  async function ofScenario(generationId: string, row: RenderRow): Promise<Posted | undefined> {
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
  }

  /** What the post says of the row's subject; undefined once the subject is gone. */
  function postedOf(row: RenderRow): Promise<Posted | undefined> {
    if (row.sourceId !== null) return ofSource(row.sourceId, row);
    if (row.freestyleId !== null) return ofFreestyle(row.freestyleId);
    if (row.generationId !== null) return ofScenario(row.generationId, row);
    return Promise.resolve(undefined);
  }

  /**
   * A post that fails is `failed`: the studio offers «Надіслати ще раз», and
   * the video is downloaded from the studio all the same.
   */
  return async (row) => {
    try {
      const posted = await postedOf(row);
      const video =
        posted === undefined || row.videoKey === null
          ? undefined
          : await ports.files.get(row.videoKey);
      if (posted === undefined || video === undefined) return 'failed';
      return await ports.messenger.postToGroup(
        groupPost({ ...posted, size: SIZES.find((size) => size === row.size) ?? '9:16', video }),
      );
    } catch {
      // Telegram, R2 or the caption's database failing is a failed post.
      return 'failed';
    }
  };
}
