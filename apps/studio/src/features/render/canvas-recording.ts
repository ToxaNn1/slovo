import { FPS } from '@slovo/studio-scenes';

/** The browser has no way to record a canvas. */
export class NoRecorderError extends Error {
  constructor() {
    super('this browser cannot record a canvas');
  }
}

/** A canvas being recorded: `stop` ends it and gives the video. */
export interface Recording {
  start: () => void;
  stop: () => Promise<Blob>;
}

/**
 * Makes a Render in the browser: records `canvas` at the composition's frame
 * rate in the first of `mimes` the browser can write. Throws NoRecorderError
 * when it can write none of them or cannot record a canvas.
 */
export function canvasRecording(
  canvas: HTMLCanvasElement,
  mimes: readonly string[],
): { context: CanvasRenderingContext2D; record: (sound?: MediaStreamTrack[]) => Recording } {
  const mime =
    typeof MediaRecorder === 'undefined'
      ? undefined
      : mimes.find((type) => MediaRecorder.isTypeSupported(type));
  const context = canvas.getContext('2d');
  if (mime === undefined || context === null || typeof canvas.captureStream !== 'function') {
    throw new NoRecorderError();
  }
  return {
    context,
    record: (sound) => {
      const picture = canvas.captureStream(FPS);
      const stream =
        sound === undefined ? picture : new MediaStream([...picture.getVideoTracks(), ...sound]);
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      const stopped = new Promise<void>((resolve) => {
        recorder.onstop = () => {
          resolve();
        };
      });
      return {
        start: () => {
          recorder.start(500);
        },
        stop: async () => {
          if (recorder.state !== 'inactive') recorder.stop();
          await stopped;
          return new Blob(chunks, { type: mime.split(';')[0] ?? mime });
        },
      };
    },
  };
}
