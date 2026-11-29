import { HistoryPageSchema } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { cleanUpStudioVideos } from './cleanup';
import { libraryBackend } from './library-test-support';

describe('the 30-day cleanup', () => {
  it('deletes only the videos of невдалі Scenarios older than 30 days', async () => {
    const backend = await libraryBackend('2026-11-30T12:00:00.000Z');
    const generationId = await backend.seed.generation({
      subject: { kind: 'idea', text: 'кава' },
      at: '2026-10-01T09:00:00.000Z',
    });
    const at = (iso: string, scenario: number) => ({ generationId, scenario, at: iso });
    const video = (scenario: number, when: string) =>
      `studio/videos/${generationId}-${String(scenario)}-${when}.mp4`;
    const keys = {
      badOld: video(0, 'old'),
      badNew: video(0, 'new'),
      goodOld: video(1, 'old'),
      unratedOld: video(2, 'old'),
    };
    await backend.seed.render({ ...at('2026-10-30T11:59:00.000Z', 0), videoKey: keys.badOld });
    await backend.seed.render({ ...at('2026-10-31T12:01:00.000Z', 0), videoKey: keys.badNew });
    await backend.seed.render({ ...at('2026-10-01T10:00:00.000Z', 1), videoKey: keys.goodOld });
    await backend.seed.render({ ...at('2026-10-01T10:00:00.000Z', 2), videoKey: keys.unratedOld });
    for (const key of Object.values(keys)) {
      await backend.files.put(key, { bytes: new Uint8Array([1]), mime: 'video/mp4' });
    }
    await backend.put(`/generations/${generationId}/ratings/0`, { verdict: 'bad' });
    await backend.put(`/generations/${generationId}/ratings/1`, { verdict: 'good' });

    const job = { database: backend.database, files: backend.files, clock: backend.clock };
    expect(await cleanUpStudioVideos(job)).toEqual({ deleted: 1 });
    expect(backend.files.keys().sort()).toEqual(
      [keys.badNew, keys.goodOld, keys.unratedOld].sort(),
    );

    backend.clock.set('2026-12-01T12:02:00.000Z');
    expect(await cleanUpStudioVideos(job)).toEqual({ deleted: 1 });
    expect(backend.files.keys().sort()).toEqual([keys.goodOld, keys.unratedOld].sort());
    expect(await cleanUpStudioVideos(job)).toEqual({ deleted: 0 });

    const history = HistoryPageSchema.parse(await (await backend.get('/history')).json());
    expect(history.items[0]?.renders.map(({ scenario }) => scenario).sort()).toEqual([1, 2]);
  });
});
