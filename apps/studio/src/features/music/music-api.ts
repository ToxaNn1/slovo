import {
  MUSIC_BYTES,
  MUSIC_MIMES,
  type MusicTrack,
  MusicTrackSchema,
  MUSIC_ROUTES,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';

import { parseAnswer } from '../../answer';
import { serve, servedInProcess } from '../../served-in-process';
import { studioClient } from '../../studio-client';

export type MusicMime = (typeof MUSIC_MIMES)[number];

/** The studio's music calls (ADR 0219): screens take it, tests pass the fake. */
export interface MusicApi {
  /** The shared music library, newest first. */
  tracks(): Promise<MusicTrack[]>;
  /** Uploads one file to the library. */
  uploadTrack(upload: MusicUpload): Promise<MusicTrack>;
}

/** A file checked in the browser before it goes up. */
export interface MusicUpload {
  file: Blob;
  name: string;
  mime: MusicMime;
  seconds: number;
}

const BY_EXTENSION: Readonly<Record<string, MusicMime>> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/x-m4a',
  wav: 'audio/wav',
  mp4: 'video/mp4',
};
const SYNONYMS: Readonly<Record<string, MusicMime>> = {
  'audio/mp3': 'audio/mpeg',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
};

/** Whether a file may go to the library: its mime (from the browser, else its extension) and size. */
export function checkMusicFile(
  file: Pick<File, 'name' | 'type' | 'size'>,
): { kind: 'ok'; mime: MusicMime } | { kind: 'too-big' } | { kind: 'wrong-format' } {
  const known = MUSIC_MIMES.find((mime) => mime === file.type);
  const mime =
    known ?? SYNONYMS[file.type] ?? BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (mime === undefined) return { kind: 'wrong-format' };
  if (file.size > MUSIC_BYTES) return { kind: 'too-big' };
  return { kind: 'ok', mime };
}

const write = { credentials: 'same-origin', headers: { [STUDIO_WRITE_HEADER]: '1' } } as const;

/** The music calls over HTTP, under `/api` on the studio's own host. */
export function httpMusicApi(fetcher: typeof fetch = fetch): MusicApi {
  const client = studioClient(fetcher);
  return {
    tracks: () => client.call(MUSIC_ROUTES.list, { params: {}, body: undefined }),
    async uploadTrack({ file, name, mime, seconds }) {
      const body = new FormData();
      body.set('file', new Blob([file], { type: mime }), name);
      body.set('seconds', String(seconds));
      const response = await fetcher('/api/music', { ...write, method: 'POST', body });
      if (!response.ok) throw new Error(`POST /api/music: ${String(response.status)}`);
      return parseAnswer(MusicTrackSchema, await response.json(), 'POST /api/music');
    },
  };
}

/** An in-memory music library, for tests and a backend-less look. */
export function fakeMusicApi({ tracks = [] }: { tracks?: MusicTrack[] } = {}): MusicApi {
  const library = [...tracks];
  const served = httpMusicApi(
    servedInProcess([serve(MUSIC_ROUTES.list, () => ({ kind: 'answer', answer: [...library] }))]),
  );
  return {
    tracks: () => served.tracks(),
    uploadTrack({ file, name, mime, seconds }) {
      const track: MusicTrack = { id: crypto.randomUUID(), name, mime, bytes: file.size, seconds };
      library.unshift(track);
      return Promise.resolve(track);
    },
  };
}
