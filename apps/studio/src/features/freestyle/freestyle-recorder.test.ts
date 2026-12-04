import type { FreestyleVideo } from '@slovo/contracts/studio';
import { SAMPLE_FREESTYLE_MODULE } from '@slovo/studio-scenes';
import { expect, test, vi } from 'vitest';

import { NoRecorderError } from '../render/canvas-recording';
import { frameRecorder } from './freestyle-recorder';
import { readRecordRequest, readRecordReply } from './record-protocol';

const video: FreestyleVideo = {
  module: SAMPLE_FREESTYLE_MODULE,
  seconds: 5,
  size: '1:1',
  screenshots: [],
  endCard: false,
  look: 'clean',
};

function hiddenFrame() {
  const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Запис відео"]');
  const own = frame?.contentWindow;
  if (frame === null || own === null || own === undefined) throw new Error('no recorder frame');
  const post = vi.spyOn(own, 'postMessage').mockImplementation(() => undefined);
  const say = (data: unknown, source: Window = own) => {
    window.dispatchEvent(new MessageEvent('message', { data, source }));
  };
  return { frame, post, say };
}

test('the video is recorded in a hidden sandboxed frame and handed back', async () => {
  const progress: number[] = [];
  const made = frameRecorder.render(video, (share) => progress.push(share));
  const { frame, post, say } = hiddenFrame();
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
  expect(frame.getAttribute('src')).toBe('/freestyle-frame.html?record');

  say({ kind: 'ready' });
  expect(post).toHaveBeenCalledWith({ kind: 'record', video }, '*');
  say({ kind: 'progress', progress: 0.5 });
  say({ kind: 'recorded', video: new Blob(['чуже']) }, window);
  const blob = new Blob(['mp4'], { type: 'video/mp4' });
  say({ kind: 'recorded', video: blob });

  expect(await made).toBe(blob);
  expect(progress).toEqual([0.5]);
  expect(document.querySelector('iframe')).toBeNull();
});

test('a frame that cannot record says so, and the frame is gone', async () => {
  const made = frameRecorder.render(video, () => undefined);
  hiddenFrame().say({ kind: 'failed', error: 'no MediaRecorder', noRecorder: true });
  await expect(made).rejects.toBeInstanceOf(NoRecorderError);
  expect(document.querySelector('iframe')).toBeNull();
});

test('the frame reads only a record request with a valid video', () => {
  expect(readRecordRequest({ kind: 'record', video })).toEqual({ kind: 'record', video });
  expect(readRecordRequest({ kind: 'record', video: { ...video, seconds: 99 } })).toBeUndefined();
  expect(readRecordRequest({ kind: 'show', video })).toBeUndefined();
  expect(readRecordReply({ kind: 'progress', progress: 3 })).toEqual({
    kind: 'progress',
    progress: 1,
  });
  expect(readRecordReply({ kind: 'recorded', video: 'not a blob' })).toBeUndefined();
});
