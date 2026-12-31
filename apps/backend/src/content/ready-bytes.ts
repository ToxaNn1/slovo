import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);

/** Bytes that are read and never written. */
export type Bytes = Uint8Array<ArrayBuffer>;

/** The buffer's bytes, over the same memory. */
export function ownBytes(buffer: Buffer): Bytes {
  const { buffer: memory, byteOffset, byteLength } = buffer;
  if (!(memory instanceof ArrayBuffer)) throw new Error('a content buffer on shared memory');
  return new Uint8Array(memory, byteOffset, byteLength);
}

/** The encodings content is served in, best first. */
const ENCODINGS = ['br', 'gzip'] as const;
export type Encoding = (typeof ENCODINGS)[number];

/**
 * Brotli quality 5 and gzip level 6 compress 37 MB of content to about a
 * tenth in about a second each, once per content version; quality 11 would
 * take a minute for a few per cent more.
 */
export const ENCODE: Record<Encoding, (json: Bytes) => Promise<Bytes>> = {
  br: async (json) =>
    ownBytes(
      await compressBrotli(json, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: 5,
          [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
          [constants.BROTLI_PARAM_SIZE_HINT]: json.length,
        },
      }),
    ),
  gzip: async (json) => ownBytes(await compressGzip(json, { level: 6 })),
};

/** The encoding of the response by the request's Accept-Encoding: the best one offered with a q above 0, or none. */
export function encodingFor<E extends Encoding>(
  acceptEncoding: string | null,
  offered: readonly E[],
): E | undefined {
  if (acceptEncoding === null) return undefined;
  const weights = new Map<string, number>();
  for (const part of acceptEncoding.split(',')) {
    const [name = '', ...params] = part.split(';').map((piece) => piece.trim().toLowerCase());
    const q = params.find((param) => param.startsWith('q='));
    weights.set(name, q === undefined ? 1 : Number(q.slice(2)) || 0);
  }
  return offered.find((encoding) => (weights.get(encoding) ?? weights.get('*') ?? 0) > 0);
}

/** How many bytes go to the connection at a time. */
const CHUNK_BYTES = 64 * 1024;

/** The bytes as a stream over the same memory: a slow reader holds no copy of them. */
export function streamOf(bytes: Bytes): ReadableStream<Bytes> {
  let sent = 0;
  return new ReadableStream<Bytes>({
    pull(controller) {
      const chunk = bytes.subarray(sent, sent + CHUNK_BYTES);
      sent += chunk.length;
      if (chunk.length > 0) controller.enqueue(chunk);
      if (sent >= bytes.length) controller.close();
    },
  });
}

/**
 * What a procedure throws to answer with bytes built before, which are the
 * contract's output already: the API's handler sends them as they are, so
 * they are neither checked against the contract nor serialized again.
 */
export class ReadyAnswer extends Error {
  constructor(
    readonly status: 200 | 304,
    readonly headers: Readonly<Record<string, string>>,
    readonly body?: ReadableStream<Uint8Array>,
  ) {
    super('An answer of ready bytes');
    this.name = 'ReadyAnswer';
  }
}
