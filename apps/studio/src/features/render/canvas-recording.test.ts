import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { canvasRecording, NoRecorderError } from './canvas-recording';

class FakeRecorder {
  static supported: string[] = [];
  static last: FakeRecorder | null = null;
  static isTypeSupported = (mime: string) => FakeRecorder.supported.includes(mime);
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  state: 'inactive' | 'recording' = 'inactive';
  slice = 0;
  constructor(
    readonly stream: unknown,
    readonly options: { mimeType: string; videoBitsPerSecond: number },
  ) {
    FakeRecorder.last = this;
  }
  start(slice: number) {
    this.slice = slice;
    this.state = 'recording';
    this.ondataavailable?.({ data: new Blob(['a']) });
    this.ondataavailable?.({ data: new Blob([]) });
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['b']) });
    this.onstop?.();
  }
}

class FakeStream {
  constructor(readonly tracks: unknown[]) {}
}

const picture = { kind: 'picture' };
const sound = { kind: 'audio' } as unknown as MediaStreamTrack;

beforeEach(() => {
  FakeRecorder.supported = ['video/mp4', 'video/webm'];
  FakeRecorder.last = null;
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('MediaStream', FakeStream);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ({}) as CanvasRenderingContext2D,
  );
  HTMLCanvasElement.prototype.captureStream = (fps?: number) =>
    Object.assign(new EventTarget(), {
      fps,
      getVideoTracks: () => [picture],
    }) as unknown as MediaStream;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'captureStream');
});

test('the first type the browser records is taken, and the chunks become one video of it', async () => {
  const { record } = canvasRecording(document.createElement('canvas'), [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm',
  ]);
  const recording = record();
  recording.start();
  const video = await recording.stop();
  expect(FakeRecorder.last?.options).toEqual({ mimeType: 'video/mp4', videoBitsPerSecond: 6e6 });
  expect(FakeRecorder.last?.slice).toBe(500);
  expect(video.type).toBe('video/mp4');
  expect(await video.text()).toBe('ab');
});

test('the canvas is recorded at the composition frame rate, with any sound beside it', () => {
  const canvas = document.createElement('canvas');
  canvasRecording(canvas, ['video/mp4']).record();
  expect(FakeRecorder.last?.stream).toMatchObject({ fps: 30 });
  canvasRecording(canvas, ['video/mp4']).record([sound]);
  expect(FakeRecorder.last?.stream).toEqual(new FakeStream([picture, sound]));
});

test('a recording stopped twice stops once', async () => {
  const recording = canvasRecording(document.createElement('canvas'), ['video/mp4']).record();
  recording.start();
  await recording.stop();
  expect(await (await recording.stop()).text()).toBe('ab');
});

test('a browser that records none of the types, or no canvas, cannot record', () => {
  const canvas = document.createElement('canvas');
  FakeRecorder.supported = ['video/webm'];
  expect(() => canvasRecording(canvas, ['video/mp4'])).toThrow(NoRecorderError);
  FakeRecorder.supported = ['video/mp4'];
  vi.stubGlobal('MediaRecorder', undefined);
  expect(() => canvasRecording(canvas, ['video/mp4'])).toThrow(NoRecorderError);
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  Reflect.deleteProperty(HTMLCanvasElement.prototype, 'captureStream');
  expect(() => canvasRecording(canvas, ['video/mp4'])).toThrow(NoRecorderError);
});
