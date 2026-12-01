import { MAX_VIDEO_FRAMES } from '@slovo/contracts/studio';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { canvasFrameCutter, frameTimes } from './video-frames';

test('a video is cut once a second, the last cut just before its end', () => {
  expect(frameTimes(3)).toEqual([0, 1, 2]);
  expect(frameTimes(3.4)).toEqual([0, 1, 2, 3]);
  expect(frameTimes(2.5)).toEqual([0, 1, 2]);
  expect(frameTimes(1.5)).toEqual([0, 1]);
});

test('a video shorter than a second still gives one frame, a long one at most the cap', () => {
  expect(frameTimes(0.4)).toEqual([0]);
  expect(frameTimes(0)).toEqual([0]);
  const long = frameTimes(600);
  expect(long).toHaveLength(MAX_VIDEO_FRAMES);
  expect(long.at(-1)).toBe(MAX_VIDEO_FRAMES - 1);
});

let playable = true;
let duration = 2.5;
let canvas: { drawn: number; blobs: (Blob | null)[] };
const seeks: number[] = [];
const revoked: string[] = [];

beforeEach(() => {
  playable = true;
  duration = 2.5;
  seeks.length = 0;
  revoked.length = 0;
  canvas = { drawn: 0, blobs: [] };
  URL.createObjectURL = () => 'blob:відео';
  URL.revokeObjectURL = (url: string) => {
    revoked.push(url);
  };
  // jsdom plays no video: its metadata loads, or fails, as soon as it has a source; a seek lands at once.
  vi.spyOn(HTMLMediaElement.prototype, 'src', 'set').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    queueMicrotask(() => this.dispatchEvent(new Event(playable ? 'loadedmetadata' : 'error')));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockImplementation(() => duration);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1440);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(2560);
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'set').mockImplementation(function (
    this: HTMLMediaElement,
    time: number,
  ) {
    seeks.push(time);
    queueMicrotask(() => this.dispatchEvent(new Event('seeked')));
  });
  const drawing = {
    drawImage: () => {
      canvas.drawn += 1;
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => drawing as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done: BlobCallback,
    type?: string,
  ) {
    const queued = canvas.blobs.shift();
    done(
      queued === undefined
        ? new Blob([`${String(this.width)}x${String(this.height)}`], { type: type ?? '' })
        : queued,
    );
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

test('the video becomes one JPEG a second, scaled down to 720 wide, and its URL is let go', async () => {
  const frames = await canvasFrameCutter(new File(['v'], 'кіт.mp4'));
  expect(seeks).toEqual([0, 1, 2]);
  expect(canvas.drawn).toBe(3);
  expect(frames).toHaveLength(3);
  expect(frames[0]?.type).toBe('image/jpeg');
  expect(await frames[0]?.text()).toBe('720x1280');
  expect(revoked).toEqual(['blob:відео']);
});

test('a frame the canvas cannot encode is skipped', async () => {
  canvas.blobs = [null];
  const frames = await canvasFrameCutter(new File(['v'], 'кіт.mp4'));
  expect(frames).toHaveLength(2);
});

test('a video that does not play is an error, and its URL is still let go', async () => {
  playable = false;
  await expect(canvasFrameCutter(new File(['v'], 'кіт.mp4'))).rejects.toThrow(
    'the video does not play',
  );
  expect(revoked).toEqual(['blob:відео']);
});

test('a browser with no canvas is an error', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  await expect(canvasFrameCutter(new File(['v'], 'кіт.mp4'))).rejects.toThrow('no canvas');
  expect(revoked).toEqual(['blob:відео']);
});
