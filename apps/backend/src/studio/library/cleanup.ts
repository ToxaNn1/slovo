import type { Clock } from '@slovo/server-core';
import { and, eq, isNotNull, sql } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioRatings, studioRenders } from '../../database/schema';
import type { StudioFiles } from '../studio-ports';

/** A невдалий video is kept this long, then deleted from R2. */
export const BAD_VIDEO_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * One run of the studio's cleanup, for the hourly Cron: the video of every
 * Render of a Scenario rated невдале, made over 30 days ago, is deleted from
 * R2 and its key cleared; вдалі and unrated videos are kept. The Render stays,
 * so the Word keeps its «вже було відео».
 */
export async function cleanUpStudioVideos({
  database: { db },
  files,
  clock,
}: {
  database: Database;
  /** Only deletes: the Cron service gives it the bucket's delete alone. */
  files: Pick<StudioFiles, 'delete'>;
  clock: Clock;
}): Promise<{ deleted: number }> {
  const before = new Date(clock.now().getTime() - BAD_VIDEO_DAYS * DAY_MS);
  const rows = await db
    .select({ id: studioRenders.id, videoKey: studioRenders.videoKey })
    .from(studioRenders)
    .innerJoin(
      studioRatings,
      and(
        eq(studioRatings.generationId, studioRenders.generationId),
        eq(studioRatings.scenario, studioRenders.scenario),
      ),
    )
    .where(
      and(
        eq(studioRatings.verdict, 'bad'),
        isNotNull(studioRenders.videoKey),
        sql`coalesce(${studioRenders.finishedAt}, ${studioRenders.createdAt}) < ${before.toISOString()}::timestamptz`,
      ),
    );
  let deleted = 0;
  for (const { id, videoKey } of rows) {
    if (videoKey === null) continue;
    await files.delete(videoKey);
    await db.update(studioRenders).set({ videoKey: null }).where(eq(studioRenders.id, id));
    deleted += 1;
  }
  return { deleted };
}
