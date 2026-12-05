import { overlaySeconds } from '@slovo/contracts/studio';
import {
  type Box,
  FAMILIES,
  type OverlayCompositionProps,
  type OverlayLayout,
  overlayLayout,
  type Mood,
  type PaintedShape,
  RED,
  RUPOR_FRAME,
  ruporShapes,
} from '@slovo/studio-scenes';

import { canvasRecording } from '../render/canvas-recording';
import type { OverlayRecorder } from './overlay-page';

/** The Edition's Unbounded, then the one the Studio page loads while the Edition's is not there yet. */
const [EDITION_WORD, ...WORD_FALLBACKS] = FAMILIES.word.split(', ');
const WORD = [EDITION_WORD, '"Unbounded Variable"', ...WORD_FALLBACKS].join(', ');

/** The server takes only MP4 from the browser. */
const MIMES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4'];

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

function drawShapes(c: CanvasRenderingContext2D, shapes: readonly PaintedShape[]) {
  for (const shape of shapes) {
    c.globalAlpha = shape.opacity;
    const path = new Path2D(shape.path);
    if (shape.kind === 'fill') {
      c.fillStyle = shape.fill;
      c.fill(path);
    } else {
      c.strokeStyle = shape.stroke;
      c.lineWidth = shape.width;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.stroke(path);
    }
  }
}

/** Рупор's sticker as the composition draws it: the Edition's vector, rocking and pulsing. */
function drawSticker(c: CanvasRenderingContext2D, box: Box, mood: Mood, t: number) {
  const { w } = sizeOf(box);
  const [px = 0, py = 0] = RUPOR_FRAME.pivot;
  const pulse = 1 + 0.06 * Math.sin(t * 8);
  const { rays, body } = ruporShapes(mood, 'cream');
  c.save();
  c.translate(box.left, box.top);
  c.scale(w / RUPOR_FRAME.width, w / RUPOR_FRAME.width);
  c.translate(px, py);
  c.rotate(0.06 * Math.sin(t * 3));
  c.save();
  c.scale(pulse, pulse);
  c.translate(-px, -py);
  drawShapes(c, rays);
  c.restore();
  c.translate(-px, -py);
  drawShapes(c, body);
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
  if (overlay.sticker !== null && place.sticker !== null)
    drawSticker(c, place.sticker, overlay.sticker.mood === '' ? 'shouts' : overlay.sticker.mood, t);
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
    const place = overlayLayout(input.size, input.source, input.overlay);
    const canvas = document.createElement('canvas');
    canvas.width = place.width;
    canvas.height = place.height;
    const { context: c, record } = canvasRecording(canvas, MIMES);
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
    const recording = record(sound.tracks);
    const lock =
      'wakeLock' in navigator ? await navigator.wakeLock.request('screen').catch(() => null) : null;
    const total = overlaySeconds(input.source, input.overlay);
    drawFrame(c, video, place, input, 0);
    recording.start();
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
    const made = await recording.stop();
    video.pause();
    sound.close();
    await lock?.release().catch(() => undefined);
    return made;
  },
};
