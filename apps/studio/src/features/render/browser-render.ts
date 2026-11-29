import { type Scenario, scenarioSeconds, type Size } from '@slovo/contracts/studio';
import { FPS, FRAME_SIZES } from '@slovo/studio-scenes';

import { drawFrame } from './frame';
import type { BrowserVideo } from './render-api';

/** Renders a Scenario in the browser: the fallback when the server cannot (ADR 0219). */
export interface BrowserRenderer {
  render(
    scenario: Scenario,
    size: Size,
    onProgress: (progress: number) => void,
  ): Promise<BrowserVideo>;
}

/** The browser has no way to record a canvas. */
export class NoRecorderError extends Error {
  constructor() {
    super('this browser cannot record a canvas');
  }
}

/** MP4 first (Safari, newer Chrome), WebM where MP4 is not recorded. */
const MIMES = [
  'video/mp4;codecs=avc1.42E01F',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

function pickMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return MIMES.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? null;
}

/** The prototype's recorder (#2238): the frames drawn on a canvas in real time, captured by MediaRecorder. */
export const canvasRecorder: BrowserRenderer = {
  async render(scenario, size, onProgress) {
    const mime = pickMime();
    const canvas = document.createElement('canvas');
    const { width, height } = FRAME_SIZES[size];
    canvas.width = width;
    canvas.height = height;
    const c = canvas.getContext('2d');
    if (mime === null || c === null || typeof canvas.captureStream !== 'function') {
      throw new NoRecorderError();
    }
    const seconds = scenarioSeconds(scenario);
    drawFrame(c, scenario, size, 0);
    const recorder = new MediaRecorder(canvas.captureStream(FPS), {
      mimeType: mime,
      videoBitsPerSecond: 6_000_000,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => {
        resolve();
      };
    });
    const lock =
      'wakeLock' in navigator ? await navigator.wakeLock.request('screen').catch(() => null) : null;
    recorder.start(500);
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const frame = () => {
        const t = (performance.now() - start) / 1000;
        drawFrame(c, scenario, size, Math.min(t, seconds));
        onProgress(Math.min(1, t / seconds));
        if (t >= seconds + 0.2) resolve();
        else requestAnimationFrame(frame);
      };
      frame();
    });
    recorder.stop();
    await stopped;
    await lock?.release().catch(() => undefined);
    return { blob: new Blob(chunks, { type: mime.replace(/;.*/, '') }), seconds };
  },
};
