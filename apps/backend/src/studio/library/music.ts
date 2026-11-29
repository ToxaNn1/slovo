import { MUSIC_BYTES, MUSIC_MIMES, type MusicTrack } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { desc, eq } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioMusic } from '../../database/schema';
import type { StudioFiles } from '../studio-ports';

type MusicMime = (typeof MUSIC_MIMES)[number];

/** The R2 folder of the music library. */
export const MUSIC_FOLDER = 'studio/music/';

/** The other names browsers give our types. */
const ALIASES: Readonly<Record<string, MusicMime>> = {
  'audio/mp3': 'audio/mpeg',
  'audio/m4a': 'audio/x-m4a',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
};

/** The type of a file a browser sent without one, by its extension. */
const BY_EXTENSION: Readonly<Record<string, MusicMime>> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/x-m4a',
  wav: 'audio/wav',
  mp4: 'video/mp4',
};

const EXTENSION: Readonly<Record<MusicMime, string>> = {
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'video/mp4': 'mp4',
};

const isMusicMime = (mime: string): mime is MusicMime =>
  MUSIC_MIMES.some((known) => known === mime);

const ascii = (bytes: Uint8Array, from: number, text: string) =>
  new TextEncoder().encode(text).every((byte, index) => bytes[from + index] === byte);

/** Whether the file's first bytes are of the type it says it is. */
function bytesAre(mime: MusicMime, bytes: Uint8Array): boolean {
  switch (mime) {
    case 'audio/mpeg':
      return ascii(bytes, 0, 'ID3') || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0);
    case 'audio/wav':
      return ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WAVE');
    default:
      return ascii(bytes, 4, 'ftyp');
  }
}

/** The library's type of an uploaded file, or undefined when it is none of ours. */
export function musicMimeOf(file: { type: string; name: string }, bytes: Uint8Array) {
  const declared = file.type.toLowerCase();
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime: string | undefined =
    declared === '' || declared === 'application/octet-stream'
      ? BY_EXTENSION[extension]
      : (ALIASES[declared] ?? declared);
  return mime !== undefined && isMusicMime(mime) && bytesAre(mime, bytes) ? mime : undefined;
}

export type Upload =
  | { readonly kind: 'added'; readonly track: MusicTrack }
  | { readonly kind: 'too-large' }
  | { readonly kind: 'wrong-type' };

/** Keeps a track in R2 and the library; trim and volume belong to each Scenario. */
export async function addTrack(
  { db }: Database,
  files: StudioFiles,
  clock: Clock,
  { file, seconds }: { file: File; seconds: number },
): Promise<Upload> {
  if (file.size > MUSIC_BYTES) return { kind: 'too-large' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = musicMimeOf(file, bytes);
  if (mime === undefined) return { kind: 'wrong-type' };
  const id = crypto.randomUUID();
  const key = `${MUSIC_FOLDER}${id}.${EXTENSION[mime]}`;
  const name = file.name.trim().slice(0, 200) || 'music';
  await files.put(key, { bytes, mime });
  await db.insert(studioMusic).values({
    id,
    name,
    mime,
    bytes: bytes.length,
    seconds,
    key,
    createdAt: clock.now(),
  });
  return { kind: 'added', track: { id, name, mime, bytes: bytes.length, seconds } };
}

/** Every track, newest first. */
export async function listTracks({ db }: Database): Promise<MusicTrack[]> {
  const rows = await db.select().from(studioMusic).orderBy(desc(studioMusic.createdAt));
  return rows.flatMap(({ id, name, mime, bytes, seconds }) =>
    isMusicMime(mime) ? [{ id, name, mime, bytes, seconds }] : [],
  );
}

/** Deletes a track from R2 and the library; false when it is not there. */
export async function deleteTrack(
  { db }: Database,
  files: StudioFiles,
  id: string,
): Promise<boolean> {
  const [track] = await db
    .select({ key: studioMusic.key })
    .from(studioMusic)
    .where(eq(studioMusic.id, id));
  if (track === undefined) return false;
  await files.delete(track.key);
  await db.delete(studioMusic).where(eq(studioMusic.id, id));
  return true;
}
