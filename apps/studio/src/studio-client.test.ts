import { POST_ROUTES } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { StudioUpdatedError } from './answer';
import { servedInProcess, serve } from './served-in-process';
import { studioClient } from './studio-client';

const DRAFT = {
  wordId: 'w_1',
  rarity: 3,
  word: {
    word: 'одуд',
    stress: 0,
    pos: 'іменник',
    meaning: 'Птах із чубом.',
    example: '',
    author: '',
  },
} as const;

describe('the studio client over the routes served in process', () => {
  it('fills in the path, sends the write header and reads the answer by its schema', async () => {
    const seen: { params: unknown; body: unknown }[] = [];
    const client = studioClient(
      servedInProcess([
        serve(POST_ROUTES.pick, (input) => {
          seen.push(input);
          return { kind: 'answer', answer: { cover: 'Предки', words: [DRAFT] } };
        }),
      ]),
    );
    expect(
      await client.attempt(POST_ROUTES.pick, { params: {}, body: { theme: 'рід', count: 3 } }),
    ).toEqual({ kind: 'ok', value: { cover: 'Предки', words: [DRAFT] } });
    expect(seen).toEqual([{ params: {}, body: { theme: 'рід', count: 3 } }]);
  });

  it("gives the owner the server's words of a refusal", async () => {
    const client = studioClient(
      servedInProcess([
        serve(POST_ROUTES.pick, () => ({
          kind: 'refused',
          status: 429,
          refusal: { code: 'DAILY_LIMIT', message: 'Ліміт дня вичерпано.' },
        })),
      ]),
    );
    expect(
      await client.attempt(POST_ROUTES.pick, { params: {}, body: { theme: 'рід', count: 3 } }),
    ).toEqual({ kind: 'failed', message: 'Ліміт дня вичерпано.' });
  });

  it('throws on what the owner cannot read: nothing found, a route not served', async () => {
    const client = studioClient(
      servedInProcess([serve(POST_ROUTES.group, () => ({ kind: 'not-found' }))]),
    );
    await expect(
      client.call(POST_ROUTES.group, { params: { id: '1' }, body: undefined }),
    ).rejects.toThrow('POST /api/posts/:id/group: 404');
    await expect(client.call(POST_ROUTES.list, { params: {}, body: undefined })).rejects.toThrow(
      'GET /api/posts: 404',
    );
  });

  it('asks for a reload when the answer does not match the schema', async () => {
    const fetcher: typeof fetch = () => Promise.resolve(Response.json({ items: [{ id: 'x' }] }));
    await expect(
      studioClient(fetcher).call(POST_ROUTES.list, { params: {}, body: undefined }),
    ).rejects.toBeInstanceOf(StudioUpdatedError);
  });
});
