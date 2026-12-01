import type { FreestyleRequest, FreestyleVideo } from '@slovo/contracts/studio';
import { and, eq, inArray } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioReferences, type studioFreestyles } from '../../database/schema';
import type { StudioFiles } from '../studio-ports';

export type FreestyleRow = typeof studioFreestyles.$inferSelect;

/** What the reads need: the database or a transaction of it alike. */
interface Reader {
  readonly db: Pick<Database['db'], 'select'>;
}

/** The uploaded screenshots of a request that are still kept, as `{ id, key }` in its order. */
export async function screenshotKeys(
  { db }: Reader,
  request: FreestyleRequest,
): Promise<{ readonly id: string; readonly key: string }[]> {
  if (request.screenshots.length === 0) return [];
  const rows = await db
    .select({ id: studioReferences.id, key: studioReferences.key })
    .from(studioReferences)
    .where(
      and(inArray(studioReferences.id, request.screenshots), eq(studioReferences.kind, 'image')),
    );
  const byId = new Map(rows.map((row) => [row.id, row.key]));
  return request.screenshots.flatMap((id) => {
    const key = byId.get(id);
    return key === undefined ? [] : [{ id, key }];
  });
}

/**
 * What a browser needs to draw the free-style video, with short-lived URLs
 * of its screenshots; undefined while no module passed the check.
 */
export async function freestyleVideoOf(
  database: Reader,
  files: Pick<StudioFiles, 'readUrl'>,
  row: Pick<FreestyleRow, 'module' | 'request'>,
  size: FreestyleRequest['size'] = row.request.size,
): Promise<FreestyleVideo | undefined> {
  if (row.module === '') return undefined;
  const keys = await screenshotKeys(database, row.request);
  const screenshots = await Promise.all(
    keys.map(async ({ id, key }) => ({ id, url: await files.readUrl(key) })),
  );
  return {
    module: row.module,
    seconds: row.request.seconds,
    size,
    screenshots,
    endCard: row.request.endCard,
    look: row.request.look,
  };
}
