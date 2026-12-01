import { STUDIO_WRITE_HEADER } from '@slovo/contracts/studio';
import { expect, test } from 'vitest';

import { postToGroup } from './render-api';

const RENDER_ID = '9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f';

function recorder(reply: unknown, status = 200) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = (input, init) => {
    calls.push({ url: typeof input === 'string' ? input : '', init });
    return Promise.resolve(Response.json(reply, { status }));
  };
  return { calls, fetcher };
}

test('«Надіслати ще раз» posts the Render to the group as a write, and a failed post is an error', async () => {
  const sent = recorder({ group: 'sent' });
  await postToGroup(sent.fetcher, RENDER_ID);
  const [call] = sent.calls;
  expect(call?.url).toBe(`/api/renders/${RENDER_ID}/group`);
  expect(call?.init?.method).toBe('POST');
  expect(new Headers(call?.init?.headers).get(STUDIO_WRITE_HEADER)).toBe('1');

  const failed = recorder({ code: 'GROUP_POST_FAILED' }, 502);
  await expect(postToGroup(failed.fetcher, RENDER_ID)).rejects.toThrow('502');
});
