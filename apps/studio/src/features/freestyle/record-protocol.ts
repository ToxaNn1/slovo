import { type FreestyleVideo, FreestyleVideoSchema } from '@slovo/contracts/studio';

/*
 * The browser fallback of a free-style video (#2256) records it inside a
 * hidden sandboxed frame, as the Player does: the module never runs in the
 * page. The frame page opened with `?record` speaks these messages on top
 * of `ready` and `error` of the Player's protocol.
 */

/** The query that opens the frame page as the recorder. */
export const RECORD_QUERY = 'record';

export interface RecordRequest {
  kind: 'record';
  video: FreestyleVideo;
}

export type RecordReply =
  | { kind: 'ready' }
  | { kind: 'progress'; progress: number }
  | { kind: 'recorded'; video: Blob }
  | { kind: 'failed'; error: string; noRecorder: boolean };

const isObject = (data: unknown): data is object => typeof data === 'object' && data !== null;

/** What the page asked the recorder frame, or undefined for anything else. */
export function readRecordRequest(data: unknown): RecordRequest | undefined {
  if (!isObject(data) || !('kind' in data) || data.kind !== 'record' || !('video' in data)) {
    return undefined;
  }
  const video = FreestyleVideoSchema.safeParse(data.video);
  return video.success ? { kind: 'record', video: video.data } : undefined;
}

/** What the recorder frame told the page, or undefined for anything else. */
export function readRecordReply(data: unknown): RecordReply | undefined {
  if (!isObject(data) || !('kind' in data)) return undefined;
  switch (data.kind) {
    case 'ready':
      return { kind: 'ready' };
    case 'progress':
      return 'progress' in data && typeof data.progress === 'number'
        ? { kind: 'progress', progress: Math.min(1, Math.max(0, data.progress)) }
        : undefined;
    case 'recorded':
      return 'video' in data && data.video instanceof Blob
        ? { kind: 'recorded', video: data.video }
        : undefined;
    case 'failed':
      return 'error' in data && typeof data.error === 'string'
        ? {
            kind: 'failed',
            error: data.error.slice(0, 2000),
            noRecorder: 'noRecorder' in data && data.noRecorder === true,
          }
        : undefined;
    default:
      return undefined;
  }
}
