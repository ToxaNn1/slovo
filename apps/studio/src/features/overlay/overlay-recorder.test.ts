import { DEFAULT_OVERLAY, type Overlay } from '@slovo/contracts/studio';
import { type OverlayCompositionProps, ruporShapes } from '@slovo/studio-scenes';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { NoRecorderError } from '../render/canvas-recording';
import { canvasOverlayRecorder } from './overlay-recorder';

/** A 2D context that keeps the text it writes and the images it draws. */
function context() {
  const texts: string[] = [];
  let images = 0;
  const target: Record<string, unknown> = {
    measureText: (text: string) => ({ width: text.length * 10 }),
    fillText: (text: string) => {
      texts.push(text);
    },
    drawImage: () => {
      images += 1;
    },
  };
  const proxy = new Proxy(target, {
    get: (t, key: string) => (key in t ? t[key] : () => undefined),
    set: (t, key: string, value: unknown) => {
      t[key] = value;
      return true;
    },
  });
  return { proxy, texts, images: () => images };
}

class FakeRecorder {
  static supported: string[] = [];
  static last: FakeRecorder | null = null;
  static isTypeSupported = (mime: string) => FakeRecorder.supported.includes(mime);
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(
    readonly stream: FakeStream,
    readonly options: { mimeType: string },
  ) {
    FakeRecorder.last = this;
  }
  start = () => undefined;
  stop() {
    this.ondataavailable?.({ data: new Blob(['mp4']) });
    this.onstop?.();
  }
}

class FakeStream {
  constructor(readonly tracks: unknown[]) {}
}

let paper = context();
let clock = 0;
let playable = true;

beforeEach(() => {
  paper = context();
  clock = 0;
  playable = true;
  FakeRecorder.supported = ['video/mp4'];
  FakeRecorder.last = null;
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('MediaStream', FakeStream);
  vi.stubGlobal('Path2D', function Path2D() {
    return {};
  });
  vi.stubGlobal('requestAnimationFrame', (frame: () => void) => {
    frame();
    return 0;
  });
  vi.spyOn(performance, 'now').mockImplementation(() => (clock += 200));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => paper.proxy as unknown as CanvasRenderingContext2D,
  );
  HTMLCanvasElement.prototype.captureStream = () => {
    const stream = new EventTarget();
    return Object.assign(stream, { getVideoTracks: () => ['picture'] }) as unknown as MediaStream;
  };
  // jsdom plays no video: setting its source makes it playable, or broken.
  vi.spyOn(HTMLMediaElement.prototype, 'src', 'set').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    queueMicrotask(() => {
      if (playable) this.oncanplay?.(new Event('canplay'));
      else this.onerror?.(new Event('error'));
    });
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue(undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'captureStream');
});

const input = (overlay: Partial<Overlay> = {}): OverlayCompositionProps => ({
  sourceUrl: 'blob:кіт',
  source: { seconds: 1, width: 720, height: 1280 },
  overlay: { ...DEFAULT_OVERLAY, ...overlay },
  size: '9:16',
});

test('the video is recorded to an MP4 with the logo over every frame', async () => {
  const progress: number[] = [];
  const blob = await canvasOverlayRecorder.render(input(), (p) => progress.push(p));
  expect(blob.type).toBe('video/mp4');
  expect(await blob.text()).toBe('mp4');
  expect(FakeRecorder.last?.options.mimeType).toBe('video/mp4');
  expect(FakeRecorder.last?.stream.tracks).toEqual(['picture']);
  expect(progress.at(-1)).toBe(1);
  expect(paper.texts.length).toBeGreaterThan(1);
  expect(new Set(paper.texts)).toEqual(new Set(['SLOVO']));
  expect(paper.images()).toBeGreaterThan(1);
});

test('the logo falls back to the Unbounded the Studio page loads while the Edition’s font is not there', async () => {
  await canvasOverlayRecorder.render(input(), () => undefined);
  const font = paper.proxy['font'];
  expect(typeof font === 'string' && font.split(',').map((family) => family.trim())).toContain(
    '"Unbounded Variable"',
  );
});

test('the caption, the sticker, a fitted backdrop and the end card with its link are drawn', async () => {
  await canvasOverlayRecorder.render(
    input({
      fit: 'fit',
      text: { text: 'Слово дня', at: 'bottom' },
      sticker: { mood: 'shouts', place: { kind: 'corner', corner: 'bottom-left' } },
      endCard: { seconds: 2, link: 'slovo.app' },
    }),
    () => undefined,
  );
  expect(paper.texts).toContain('Слово дня');
  expect(paper.texts).toContain('slovo.app');
  expect(paper.texts.indexOf('slovo.app')).toBeGreaterThan(paper.texts.indexOf('Слово дня'));
});

test('the sticker is the Edition’s Рупор in its mood, as the composition draws him', async () => {
  const paths: string[] = [];
  vi.stubGlobal('Path2D', function Path2D(path: string) {
    paths.push(path);
    return {};
  });
  await canvasOverlayRecorder.render(
    input({ sticker: { mood: 'sad', place: { kind: 'corner', corner: 'bottom-left' } } }),
    () => undefined,
  );
  const { rays, body } = ruporShapes('sad', 'cream');
  expect(rays).toEqual([]);
  expect(paths.slice(0, body.length)).toEqual(body.map((shape) => shape.path));
});

test('the source’s sound joins the recording where the browser routes it, and is closed after', async () => {
  const close = vi.fn(() => Promise.resolve());
  vi.stubGlobal(
    'AudioContext',
    class {
      close = close;
      createMediaStreamDestination = () => ({ stream: { getAudioTracks: () => ['sound'] } });
      createMediaElementSource = () => ({ connect: () => undefined });
    },
  );
  await canvasOverlayRecorder.render(input(), () => undefined);
  expect(FakeRecorder.last?.stream.tracks).toEqual(['picture', 'sound']);
  expect(close).toHaveBeenCalledOnce();
});

test('a video that cannot play is an error', async () => {
  playable = false;
  await expect(canvasOverlayRecorder.render(input(), () => undefined)).rejects.toThrow(
    'cannot be played',
  );
});

test('a browser that records no MP4 cannot make the overlay', async () => {
  FakeRecorder.supported = ['video/webm'];
  await expect(canvasOverlayRecorder.render(input(), () => undefined)).rejects.toBeInstanceOf(
    NoRecorderError,
  );
  vi.stubGlobal('MediaRecorder', undefined);
  await expect(canvasOverlayRecorder.render(input(), () => undefined)).rejects.toBeInstanceOf(
    NoRecorderError,
  );
});

test('the screen is kept awake while recording and let go after', async () => {
  const release = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'wakeLock', {
    value: { request: () => Promise.resolve({ release }) },
    configurable: true,
  });
  try {
    await canvasOverlayRecorder.render(input(), () => undefined);
    expect(release).toHaveBeenCalledOnce();
  } finally {
    Reflect.deleteProperty(navigator, 'wakeLock');
  }
});
