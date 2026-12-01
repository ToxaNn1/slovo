import type { Scenario } from '@slovo/contracts/studio';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { canvasRecorder, NoRecorderError } from './browser-render';

const scenario: Scenario = {
  title: 'Т',
  format: 'missing',
  why: '',
  check: '',
  theme: 'light',
  bed: 'pad',
  scenes: [
    {
      type: 'shout',
      text: 'ГЕЙ',
      sub: '',
      options: [],
      correct: 0,
      dur: 1,
      mascot: 'shouts',
      sounds: [],
    },
  ],
  caption: '',
  hashtags: [],
  emoji: [],
  music: null,
};

/** A 2D context that takes every call and measures text at 10px a character. */
const context = () =>
  new Proxy(
    {},
    {
      get: (target: Record<string, unknown>, key: string) =>
        key in target
          ? target[key]
          : key === 'measureText'
            ? (text: string) => ({ width: text.length * 10 })
            : () => undefined,
      set: (target: Record<string, unknown>, key: string, value: unknown) => {
        target[key] = value;
        return true;
      },
    },
  );

class FakeRecorder {
  static supported: string[] = [];
  static last: FakeRecorder | null = null;
  static isTypeSupported = (mime: string) => FakeRecorder.supported.includes(mime);
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  started = false;
  constructor(
    readonly stream: unknown,
    readonly options: { mimeType: string },
  ) {
    FakeRecorder.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.ondataavailable?.({ data: new Blob(['ab']) });
    this.ondataavailable?.({ data: new Blob([]) });
    this.ondataavailable?.({ data: new Blob(['c']) });
    this.onstop?.();
  }
}

let clock = 0;

beforeEach(() => {
  clock = 0;
  FakeRecorder.supported = ['video/webm;codecs=vp9', 'video/webm'];
  FakeRecorder.last = null;
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('requestAnimationFrame', (frame: () => void) => {
    frame();
    return 0;
  });
  // Each look at the clock is a quarter of a second later.
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 250));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context() as unknown as CanvasRenderingContext2D,
  );
  HTMLCanvasElement.prototype.captureStream = () => new EventTarget() as MediaStream;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'captureStream');
  Reflect.deleteProperty(navigator, 'wakeLock');
});

test('the Scenario is recorded in real time to the first supported format', async () => {
  const progress: number[] = [];
  const video = await canvasRecorder.render(scenario, '9:16', (p) => progress.push(p));
  expect(FakeRecorder.last?.options.mimeType).toBe('video/webm;codecs=vp9');
  expect(FakeRecorder.last?.started).toBe(true);
  expect(video.seconds).toBe(1);
  expect(video.blob.type).toBe('video/webm');
  expect(await video.blob.text()).toBe('abc');
  expect(progress.at(-1)).toBe(1);
  expect(progress).toEqual([...progress].sort((a, b) => a - b));
});

test('MP4 wins where the browser records it', async () => {
  FakeRecorder.supported = ['video/mp4', 'video/webm'];
  const video = await canvasRecorder.render(scenario, '1:1', () => undefined);
  expect(video.blob.type).toBe('video/mp4');
});

test('the screen is kept awake while recording and let go after', async () => {
  const release = vi.fn(() => Promise.resolve());
  const request = vi.fn(() => Promise.resolve({ release }));
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  await canvasRecorder.render(scenario, '9:16', () => undefined);
  expect(request).toHaveBeenCalledWith('screen');
  expect(release).toHaveBeenCalledOnce();
});

test('a refused wake lock does not stop the recording', async () => {
  const request = vi.fn(() => Promise.reject(new Error('no')));
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  const video = await canvasRecorder.render(scenario, '9:16', () => undefined);
  expect(await video.blob.text()).toBe('abc');
});

test('a browser with no recorder, no format or no canvas stream cannot record', async () => {
  FakeRecorder.supported = [];
  await expect(canvasRecorder.render(scenario, '9:16', () => undefined)).rejects.toBeInstanceOf(
    NoRecorderError,
  );

  FakeRecorder.supported = ['video/webm'];
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'captureStream');
  await expect(canvasRecorder.render(scenario, '9:16', () => undefined)).rejects.toThrow(
    'cannot record a canvas',
  );

  vi.stubGlobal('MediaRecorder', undefined);
  await expect(canvasRecorder.render(scenario, '9:16', () => undefined)).rejects.toBeInstanceOf(
    NoRecorderError,
  );
});
