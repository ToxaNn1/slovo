import { describe, expect, it } from 'vitest';

import { presignS3Url } from '../media/media-store';
import { r2StudioFiles } from './r2-studio-files';

describe('a presigned S3 URL', () => {
  it('matches the example of the AWS Signature Version 4 documentation', () => {
    const url = presignS3Url({
      method: 'GET',
      url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
      region: 'us-east-1',
      credentials: {
        accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
        secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      },
      now: new Date('2013-05-24T00:00:00Z'),
      expiresSeconds: 86400,
    });
    expect(url.searchParams.get('X-Amz-Credential')).toBe(
      'AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request',
    );
    expect(url.searchParams.get('X-Amz-Signature')).toBe(
      'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });
});

const config = { accountId: 'acc', bucket: 'media', accessKeyId: 'key', secretAccessKey: 'secret' };
const clock = { now: () => new Date('2026-11-29T10:00:00Z') };

interface Call {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body: Uint8Array | undefined;
}

function recording(answers: Response[] = []) {
  const calls: Call[] = [];
  const fetch: typeof globalThis.fetch = (url, init) => {
    const body = init?.body;
    calls.push({
      url: url instanceof Request ? url.url : url.toString(),
      method: init?.method ?? 'GET',
      headers: init?.headers as Record<string, string>,
      body: body instanceof Uint8Array ? body : undefined,
    });
    return Promise.resolve(answers.shift() ?? new Response(null, { status: 200 }));
  };
  return { calls, fetch };
}

describe('the studio files in R2', () => {
  it('puts, gets and deletes a file under studio/ with a signed request', async () => {
    const answer = new Response(new Uint8Array([7, 8]), {
      headers: { 'content-type': 'image/png' },
    });
    const { calls, fetch } = recording([new Response(null), answer, new Response(null)]);
    const files = r2StudioFiles(config, { clock, fetch });

    await files.put('studio/references/a', { bytes: new Uint8Array([7, 8]), mime: 'image/png' });
    const file = await files.get('studio/references/a');
    await files.delete('studio/references/a');

    expect(calls.map((call) => call.method)).toEqual(['PUT', 'GET', 'DELETE']);
    expect(calls[0]?.url).toBe('https://acc.r2.cloudflarestorage.com/media/studio/references/a');
    expect(calls[0]?.headers['content-type']).toBe('image/png');
    expect([...(calls[0]?.body ?? [])]).toEqual([7, 8]);
    expect(calls[0]?.headers['authorization']).toMatch(
      /^AWS4-HMAC-SHA256 Credential=key\/20261129\/auto\/s3/,
    );
    expect(new URL(calls[1]?.url ?? '').searchParams.get('X-Amz-Credential')).toBe(
      'key/20261129/auto/s3/aws4_request',
    );
    expect(file).toEqual({ bytes: new Uint8Array([7, 8]), mime: 'image/png' });
  });

  it('answers no file for a key R2 does not hold, and fails on an error', async () => {
    const { fetch } = recording([
      new Response(null, { status: 404 }),
      new Response(null, { status: 500 }),
      new Response(null, { status: 404 }),
    ]);
    const files = r2StudioFiles(config, { clock, fetch });
    expect(await files.get('studio/music/x.mp3')).toBeUndefined();
    await expect(files.get('studio/music/y.mp3')).rejects.toThrow(/500/);
    await expect(files.delete('studio/music/gone.mp3')).resolves.toBeUndefined();
  });

  it('gives short-lived presigned URLs to upload and to read, without a request', async () => {
    const { calls, fetch } = recording();
    const files = r2StudioFiles(config, { clock, fetch });

    const upload = new URL(await files.uploadUrl('studio/renders/r.mp4'));
    const read = new URL(await files.readUrl('studio/renders/r.mp4'));

    expect(calls).toEqual([]);
    for (const url of [upload, read]) {
      expect(url.origin + url.pathname).toBe(
        'https://acc.r2.cloudflarestorage.com/media/studio/renders/r.mp4',
      );
      expect(url.searchParams.get('X-Amz-Date')).toBe('20261129T100000Z');
      expect(Number(url.searchParams.get('X-Amz-Expires'))).toBeGreaterThan(0);
      expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    }
    // A read URL does not open the key to a PUT.
    expect(upload.searchParams.get('X-Amz-Signature')).not.toBe(
      read.searchParams.get('X-Amz-Signature'),
    );
  });

  it('refuses every key outside studio/, so the studio never touches the app’s media', async () => {
    const { calls, fetch } = recording();
    const files = r2StudioFiles(config, { clock, fetch });
    const file = { bytes: new Uint8Array([1]), mime: 'image/png' };
    await expect(files.put('recordings/a.mp3', file)).rejects.toThrow(/studio\//);
    await expect(files.get('studio/../recordings/a.mp3')).rejects.toThrow(/studio\//);
    await expect(files.delete('illustrations/a.webp')).rejects.toThrow(/studio\//);
    await expect(files.readUrl('a')).rejects.toThrow(/studio\//);
    await expect(files.uploadUrl('/studio/a')).rejects.toThrow(/studio\//);
    expect(calls).toEqual([]);
  });
});
