import { overlaySeconds } from '@slovo/contracts/studio';
import {
  type Box,
  FPS,
  type OverlayCompositionProps,
  type OverlayLayout,
  overlayLayout,
} from '@slovo/studio-scenes';

import { NoRecorderError } from '../render/browser-render';
import type { OverlayRecorder } from './overlay-page';

/** The colours of our logo and end card, as the composition paints them. */
const RED = { bg: '#FF3B2F', ink: '#140C0A', cream: '#FFF4E6' } as const;
const WORD = '"SlovoUnbounded", "Unbounded Variable", "Arial Black", sans-serif';

/** The server takes only MP4 from the browser. */
const MIMES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4'];

function pickMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return MIMES.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? null;
}

/** Рупор's body (without his face) in his 150×112 drawing: the sticker's simple stand-in. */
const RUPOR_BODY = [
  { d: 'M8 44 L30 46 L30 66 L8 68 Z', fill: RED.ink, alpha: 1 },
  { d: 'M30 40 L104 12 L104 100 L30 72 Z', fill: RED.bg, alpha: 1 },
  { d: 'M104 12 L114 6 L114 106 L104 100 Z', fill: RED.ink, alpha: 1 },
  { d: 'M38 45 L98 22 L98 28 L38 50 Z', fill: RED.cream, alpha: 0.22 },
];

const sizeOf = (box: Box) => ({ w: box.right - box.left, h: box.bottom - box.top });

function roundRect(c: CanvasRenderingContext2D, box: Box, radius: number, fill: string) {
  const { w, h } = sizeOf(box);
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(box.left, box.top, w, h, radius);
  c.fill();
}

/** Writes one line centred in a box, shrunk until it fits its width. */
function centred(c: CanvasRenderingContext2D, text: string, box: Box, px: number, color: string) {
  const { w, h } = sizeOf(box);
  let size = px;
  c.font = `900 ${String(size)}px ${WORD}`;
  while (size > 12 && c.measureText(text).width > w * 0.9) {
    size -= 2;
    c.font = `900 ${String(size)}px ${WORD}`;
  }
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, box.left + w / 2, box.top + h / 2);
}

function drawLogo(c: CanvasRenderingContext2D, box: Box, opacity: number) {
  const { h } = sizeOf(box);
  c.save();
  c.globalAlpha = opacity;
  roundRect(c, box, h * 0.28, RED.bg);
  centred(c, 'SLOVO', box, h * 0.5, RED.cream);
  c.restore();
}

function drawSticker(c: CanvasRenderingContext2D, box: Box, t: number) {
  const { w } = sizeOf(box);
  c.save();
  c.translate(box.left, box.top);
  c.scale(w / 150, w / 150);
  c.translate(30, 56);
  c.rotate(0.06 * Math.sin(t * 3));
  c.translate(-30, -56);
  for (const part of RUPOR_BODY) {
    c.globalAlpha = part.alpha;
    c.fillStyle = part.fill;
    c.fill(new Path2D(part.d));
  }
  c.restore();
}

/** Draws the frame of an overlay at `t` seconds: the browser fallback's picture. */
function drawFrame(
  c: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  place: OverlayLayout,
  { source, overlay }: OverlayCompositionProps,
  t: number,
) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalAlpha = 1;
  c.filter = 'none';
  c.fillStyle = '#000';
  c.fillRect(0, 0, place.width, place.height);
  if (t >= source.seconds && overlay.endCard !== null) {
    c.fillStyle = RED.bg;
    c.fillRect(0, 0, place.width, place.height);
    const shorter = Math.min(place.width, place.height);
    const middle = place.height / 2;
    const line = (top: number, height: number): Box => ({
      left: 0,
      top,
      right: place.width,
      bottom: top + height,
    });
    centred(c, 'SLOVO', line(middle - shorter * 0.2, shorter * 0.2), shorter * 0.14, RED.cream);
    const link = line(middle + shorter * 0.04, shorter * 0.1);
    const half = Math.min(place.width * 0.4, shorter * 0.4);
    roundRect(
      c,
      { ...link, left: place.width / 2 - half, right: place.width / 2 + half },
      shorter * 0.05,
      RED.cream,
    );
    centred(c, overlay.endCard.link, link, shorter * 0.05, RED.ink);
    return;
  }
  const draw = (box: Box) => {
    const { w, h } = sizeOf(box);
    c.drawImage(video, box.left, box.top, w, h);
  };
  if (place.backdrop !== null) {
    c.filter = 'blur(40px) brightness(0.7)';
    draw(place.backdrop);
    c.filter = 'none';
  }
  draw(place.video);
  if (overlay.text !== null && place.text !== null) {
    roundRect(c, place.text, 28 * place.unit, 'rgba(20, 12, 10, 0.72)');
    centred(c, overlay.text.text, place.text, sizeOf(place.text).h * 0.45, RED.cream);
  }
  if (overlay.sticker !== null && place.sticker !== null) drawSticker(c, place.sticker, t);
  drawLogo(c, place.logo, overlay.logo.opacity);
}

/** The source's sound joined to the recording, where the browser can route it. */
function soundOf(video: HTMLVideoElement): { tracks: MediaStreamTrack[]; close: () => void } {
  try {
    const context = new AudioContext();
    const destination = context.createMediaStreamDestination();
    context.createMediaElementSource(video).connect(destination);
    return {
      tracks: destination.stream.getAudioTracks(),
      close: () => void context.close(),
    };
  } catch {
    return { tracks: [], close: () => undefined };
  }
}

/**
 * Plays the uploaded video into a canvas of the size, draws our overlay over
 * it with the composition's boxes, and records it in real time to an MP4.
 */
export const canvasOverlayRecorder: OverlayRecorder = {
  async render(input, onProgress) {
    const mime = pickMime();
    const place = overlayLayout(input.size, input.source, input.overlay);
    const canvas = document.createElement('canvas');
    canvas.width = place.width;
    canvas.height = place.height;
    const c = canvas.getContext('2d');
    if (mime === null || c === null || typeof canvas.captureStream !== 'function') {
      throw new NoRecorderError();
    }
    const video = document.createElement('video');
    video.src = input.sourceUrl;
    video.playsInline = true;
    video.preload = 'auto';
    await new Promise<void>((resolve, reject) => {
      video.oncanplay = () => {
        resolve();
      };
      video.onerror = () => {
        reject(new Error('the video cannot be played'));
      };
    });
    const sound = soundOf(video);
    const stream = new MediaStream([
      ...canvas.captureStream(FPS).getVideoTracks(),
      ...sound.tracks,
    ]);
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
    const lock =
      'wakeLock' in navigator ? await navigator.wakeLock.request('screen').catch(() => null) : null;
    const total = overlaySeconds(input.source, input.overlay);
    drawFrame(c, video, place, input, 0);
    recorder.start(500);
    await video.play();
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const frame = () => {
        const t = Math.min(total, (performance.now() - start) / 1000);
        drawFrame(c, video, place, input, t);
        onProgress(Math.min(1, t / total));
        if ((performance.now() - start) / 1000 >= total + 0.2) resolve();
        else requestAnimationFrame(frame);
      };
      frame();
    });
    recorder.stop();
    await stopped;
    video.pause();
    sound.close();
    await lock?.release().catch(() => undefined);
    return new Blob(chunks, { type: 'video/mp4' });
  },
};
