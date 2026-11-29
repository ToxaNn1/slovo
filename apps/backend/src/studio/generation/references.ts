import { MAX_VIDEO_FRAMES, REFERENCE_BYTES, type Reference } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import type { Database } from '../../database/database';
import { studioReferences } from '../../database/schema';
import type { StudioFiles } from '../studio-ports';

/** Where the references sit in R2; a video's frames sit under its own key. */
export const REFERENCES_FOLDER = 'studio/references/';

/** The key of a reference video's frame `index` (from 0). */
export const referenceFrameKey = (key: string, index: number) => `${key}/${String(index)}`;

/** The multipart form's own bytes on top of its files. */
const FORM_OVERHEAD = 256 * 1024;

const TOO_LARGE = { code: 'TOO_LARGE' } as const;
const UNSUPPORTED = { code: 'UNSUPPORTED_MEDIA_TYPE' } as const;
const INVALID = { code: 'INVALID_REQUEST' } as const;

const starts = (bytes: Uint8Array, at: number, signature: readonly number[]) =>
  signature.every((byte, offset) => bytes[at + offset] === byte);
const ascii = (text: string) => Array.from(new TextEncoder().encode(text));

/** The image type the bytes are, of those the model reads, or undefined. */
export function imageMimeOf(bytes: Uint8Array): string | undefined {
  if (starts(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (starts(bytes, 0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts(bytes, 0, ascii('GIF8'))) return 'image/gif';
  if (starts(bytes, 0, ascii('RIFF')) && starts(bytes, 8, ascii('WEBP'))) return 'image/webp';
  return undefined;
}

type Read =
  | { readonly kind: 'read'; readonly files: { bytes: Uint8Array; mime: string }[] }
  | { readonly kind: 'refused'; readonly status: 400 | 413 | 415 };

async function readImages(entries: readonly FormDataEntryValue[]): Promise<Read> {
  const files: { bytes: Uint8Array; mime: string }[] = [];
  let total = 0;
  for (const entry of entries) {
    if (typeof entry === 'string') return { kind: 'refused', status: 400 };
    total += entry.size;
    if (total > REFERENCE_BYTES) return { kind: 'refused', status: 413 };
    const bytes = new Uint8Array(await entry.arrayBuffer());
    const mime = imageMimeOf(bytes);
    if (mime === undefined) return { kind: 'refused', status: 415 };
    files.push({ bytes, mime });
  }
  return { kind: 'read', files };
}

/**
 * `POST /references` (spec #2242, decision 12): an image, or the frames the
 * browser cut of a video (1 a second, at most 60), kept in R2 for the
 * Generation that names it. Mounted behind the studio's sign-in.
 */
export function referenceRoutes({
  database: { db },
  clock,
  files,
}: {
  readonly database: Database;
  readonly clock: Clock;
  readonly files: StudioFiles;
}) {
  return new Hono().post(
    '/references',
    bodyLimit({
      maxSize: REFERENCE_BYTES + FORM_OVERHEAD,
      onError: (c) => c.json(TOO_LARGE, 413),
    }),
    async (c) => {
      const form = await c.req.formData().catch(() => undefined);
      const kind = form?.get('kind');
      const rawName = form?.get('name');
      if (form === undefined || (kind !== 'image' && kind !== 'video')) return c.json(INVALID, 400);
      const name = (typeof rawName === 'string' ? rawName.trim() : '').slice(0, 200) || kind;
      const entries = kind === 'image' ? form.getAll('file') : form.getAll('frame');
      const wanted = kind === 'image' ? entries.length === 1 : entries.length >= 1;
      if (!wanted || entries.length > MAX_VIDEO_FRAMES) return c.json(INVALID, 400);
      const read = await readImages(entries);
      if (read.kind === 'refused') {
        const body = { 400: INVALID, 413: TOO_LARGE, 415: UNSUPPORTED }[read.status];
        return c.json(body, read.status);
      }

      const id = crypto.randomUUID();
      const key = `${REFERENCES_FOLDER}${id}`;
      await Promise.all(
        read.files.map((file, at) =>
          files.put(kind === 'image' ? key : referenceFrameKey(key, at), file),
        ),
      );
      await db.insert(studioReferences).values({
        id,
        kind,
        name,
        bytes: read.files.reduce((sum, file) => sum + file.bytes.byteLength, 0),
        frames: read.files.length,
        key,
        createdAt: clock.now(),
      });
      const reference: Reference =
        kind === 'image' ? { kind, id, name } : { kind, id, name, frames: read.files.length };
      return c.json(reference, 201);
    },
  );
}
