import { FREESTYLE_FRAME_PATH } from '@slovo/studio-scenes';

import { NoRecorderError } from '../render/canvas-recording';
import type { FreestyleRecorder } from './freestyle-page';
import { readRecordReply, RECORD_QUERY, type RecordRequest } from './record-protocol';

/**
 * The browser fallback of a free-style video: a hidden sandboxed frame on
 * the frame page draws the module and records it, and hands the page the
 * video. The page talks only to that frame's window.
 */
export const frameRecorder: FreestyleRecorder = {
  render(video, onProgress) {
    const frame = document.createElement('iframe');
    frame.title = 'Запис відео';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    frame.src = `${FREESTYLE_FRAME_PATH}?${RECORD_QUERY}`;
    frame.setAttribute('aria-hidden', 'true');
    // In the viewport and invisible: a browser throttles a frame it counts as off screen.
    frame.style.cssText =
      'position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;pointer-events:none;z-index:-1';
    return new Promise<Blob>((resolve, reject) => {
      const finish = () => {
        window.removeEventListener('message', onMessage);
        frame.remove();
      };
      const onMessage = (event: MessageEvent) => {
        const own = frame.contentWindow;
        if (own === null || event.source !== own) return;
        const reply = readRecordReply(event.data);
        if (reply === undefined) return;
        switch (reply.kind) {
          case 'ready': {
            const request: RecordRequest = { kind: 'record', video };
            // The frame's origin is opaque; it was checked above by its window.
            own.postMessage(request, '*');
            return;
          }
          case 'progress':
            onProgress(reply.progress);
            return;
          case 'recorded':
            finish();
            resolve(reply.video);
            return;
          case 'failed':
            finish();
            reject(reply.noRecorder ? new NoRecorderError() : new Error(reply.error));
        }
      };
      window.addEventListener('message', onMessage);
      document.body.append(frame);
    });
  },
};
