import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { presignS3Url, publicMediaStore, r2MediaStore, signS3Request } from './media-store';

interface Call {
  readonly url: string;
  readonly method: string | undefined;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Uint8Array | undefined;
  readonly signal: AbortSignal | undefined;
}

/** A fetch that keeps each request and answers the next of `answers`. */
function recordingFetch(...answers: Response[]) {
  const calls: Call[] = [];
  const send: typeof fetch = (url, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: url instanceof Request ? url.url : url.toString(),
      method: init?.method,
      headers: Object.fromEntries(headers.entries()),
      body: init?.body instanceof Uint8Array ? init.body : undefined,
      signal: init?.signal ?? undefined,
    });
    return Promise.resolve(answers.shift() ?? new Response(null, { status: 200 }));
  };
  return { calls, send };
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('the Media Store of the Staging Deployment', () => {
  it('refuses every write, naming the key', async () => {
    const { calls, send } = recordingFetch();
    const store = publicMediaStore('https://media.example.org', { fetch: send });

    await expect(store.put('a.mp3', new Uint8Array([1]), 'audio/mpeg')).rejects.toThrow(
      'The Staging Deployment writes nothing to the Media Store: a.mp3',
    );
    await expect(store.delete('b.mp3')).rejects.toThrow(
      'The Staging Deployment writes nothing to the Media Store: b.mp3',
    );
    expect(calls).toEqual([]);
  });

  it('asks HEAD of the public URL, none for 404, and fails on another error', async () => {
    const { calls, send } = recordingFetch(
      new Response(null, { status: 200, headers: { 'content-length': '7' } }),
      new Response(null, { status: 404 }),
      new Response(null, { status: 503 }),
    );
    const store = publicMediaStore('https://media.example.org', { fetch: send });

    await expect(store.head('recordings/a.mp3')).resolves.toEqual({ size: 7, contentType: '' });
    await expect(store.head('recordings/b.mp3')).resolves.toBeUndefined();
    await expect(store.head('recordings/c.mp3')).rejects.toThrow(
      'HEAD recordings/c.mp3 answered 503',
    );
    expect(calls.map(({ url, method }) => `${String(method)} ${url}`)).toEqual([
      'HEAD https://media.example.org/recordings/a.mp3',
      'HEAD https://media.example.org/recordings/b.mp3',
      'HEAD https://media.example.org/recordings/c.mp3',
    ]);
    expect(calls[0]?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe('the R2 Media Store', () => {
  const config = {
    accountId: 'acc',
    bucket: 'media',
    accessKeyId: 'key',
    secretAccessKey: 'secret',
  };
  const clock = { now: () => new Date('2026-11-10T12:34:56.789Z') };

  it('sends the bytes of a put, signed with their hash', async () => {
    const { calls, send } = recordingFetch();
    const store = r2MediaStore(config, { clock, fetch: send });
    const bytes = new Uint8Array([1, 2, 3]);

    await store.put('a.mp3', bytes, 'audio/mpeg');

    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toEqual(bytes);
    expect(calls[0]?.headers).toMatchObject({
      'content-type': 'audio/mpeg',
      'x-amz-content-sha256': sha256(bytes),
      'x-amz-date': '20261110T123456Z',
    });
    expect(calls[0]?.headers['authorization']).toContain(
      'SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date,',
    );
  });

  it('deletes and heads with no body and no content type', async () => {
    const { calls, send } = recordingFetch(
      new Response(null, { status: 204 }),
      new Response(null, {
        status: 200,
        headers: { 'content-length': '12', 'content-type': 'image/webp' },
      }),
      new Response(null, { status: 200 }),
    );
    const store = r2MediaStore(config, { clock, fetch: send });

    await store.delete('a.mp3');
    await expect(store.head('b.webp')).resolves.toEqual({ size: 12, contentType: 'image/webp' });
    await expect(store.head('c.webp')).resolves.toEqual({ size: undefined, contentType: '' });

    expect(calls.map(({ method, url }) => `${String(method)} ${url}`)).toEqual([
      'DELETE https://acc.r2.cloudflarestorage.com/media/a.mp3',
      'HEAD https://acc.r2.cloudflarestorage.com/media/b.webp',
      'HEAD https://acc.r2.cloudflarestorage.com/media/c.webp',
    ]);
    for (const call of calls) {
      expect(call.body).toBeUndefined();
      expect(call.headers['content-type']).toBeUndefined();
      expect(call.headers['x-amz-content-sha256']).toBe(sha256(new Uint8Array()));
      expect(call.headers['authorization']).toContain(
        'SignedHeaders=host;x-amz-content-sha256;x-amz-date,',
      );
    }
  });

  it('takes a delete of a file it does not hold, and fails on another error', async () => {
    const { send } = recordingFetch(
      new Response(null, { status: 404 }),
      new Response(null, { status: 500 }),
      new Response(null, { status: 403 }),
      new Response(null, { status: 500 }),
    );
    const store = r2MediaStore(config, { clock, fetch: send });

    await expect(store.delete('gone.mp3')).resolves.toBeUndefined();
    await expect(store.delete('a.mp3')).rejects.toThrow('R2 DELETE a.mp3 answered 500');
    await expect(store.head('b.mp3')).rejects.toThrow('R2 HEAD b.mp3 answered 403');
    await expect(store.put('c.mp3', new Uint8Array([1]), 'audio/mpeg')).rejects.toThrow(
      'R2 PUT c.mp3 answered 500',
    );
  });
});

const EXAMPLE_CREDENTIALS = {
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};

describe('the S3 signature', () => {
  const example = (headers: Record<string, string>) =>
    signS3Request({
      method: 'GET',
      url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
      headers,
      payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      region: 'us-east-1',
      credentials: EXAMPLE_CREDENTIALS,
      now: new Date('2013-05-24T00:00:00Z'),
    });

  it('signs a header by its trimmed value and its lower-case name, sending no host', () => {
    const signed = example({ Range: '  bytes=0-9 ' });

    expect(signed['authorization']).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,' +
        'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,' +
        'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    );
    expect(Object.keys(signed).sort()).toEqual([
      'authorization',
      'range',
      'x-amz-content-sha256',
      'x-amz-date',
    ]);
    expect(signed['x-amz-date']).toBe('20130524T000000Z');
  });

  it('signs the path and the query it is sent with', () => {
    const sign = (url: string) =>
      signS3Request({
        method: 'GET',
        url: new URL(url),
        headers: {},
        payloadHash: 'UNSIGNED-PAYLOAD',
        region: 'auto',
        credentials: EXAMPLE_CREDENTIALS,
        now: new Date('2013-05-24T00:00:00Z'),
      })['authorization'];

    expect(sign('https://b.example/a b')).toBe(sign('https://b.example/a%20b'));
    expect(sign('https://b.example/a')).not.toBe(sign('https://b.example/b'));
    expect(sign('https://b.example/a?x=1')).not.toBe(sign('https://b.example/a?x=2'));
  });
});

describe('a presigned S3 URL', () => {
  // The presigned GET example of AWS's Signature Version 4 documentation.
  it('is the documented example URL', () => {
    const url = presignS3Url({
      method: 'GET',
      url: new URL('https://examplebucket.s3.amazonaws.com/test.txt?stale=1'),
      region: 'us-east-1',
      credentials: EXAMPLE_CREDENTIALS,
      now: new Date('2013-05-24T00:00:00Z'),
      expiresSeconds: 86400,
    });

    expect(url.toString()).toBe(
      'https://examplebucket.s3.amazonaws.com/test.txt' +
        '?X-Amz-Algorithm=AWS4-HMAC-SHA256' +
        '&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request' +
        '&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host' +
        '&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });
});
