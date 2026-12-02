import type { FreestyleVideo } from '@slovo/contracts/studio';
import { Player, type PlayerRef } from '@remotion/player';
import {
  FPS,
  FREESTYLE_AUDIO_TAGS,
  FRAME_SIZES,
  FreestyleComposition,
  type FreestyleCompositionProps,
  freestyleDurationInFrames,
} from '@slovo/studio-scenes';
import { createRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import { readRecordRequest, type RecordReply } from './record-protocol';

/*
 * The inside of the recorder frame (#2256): the frame page opened with
 * `?record`, an opaque origin under the frame's policy. It draws the module
 * on a hidden Player frame by frame, copies every SVG of the frame onto a
 * canvas and records the canvas; the page gets the video as a Blob.
 */

const tell = (reply: RecordReply) => {
  // The page's origin is not known to an opaque frame; the page checks the source.
  window.parent.postMessage(reply, '*');
};

const MIMES = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

class NoRecorder extends Error {}

/** Lets React commit the Player's seek; timers, as a hidden frame gets few animation frames. */
const nextCommit = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 16);
  });

/** The screenshots as data URLs, so an SVG drawn as an image still shows them. */
async function inlineScreenshots(video: FreestyleVideo): Promise<Map<string, string>> {
  const inlined = new Map<string, string>();
  await Promise.all(
    video.screenshots.map(
      (shot) =>
        new Promise<void>((resolve) => {
          const image = new Image();
          image.crossOrigin = 'anonymous';
          image.onload = () => {
            try {
              const canvas = document.createElement('canvas');
              canvas.width = image.naturalWidth;
              canvas.height = image.naturalHeight;
              canvas.getContext('2d')?.drawImage(image, 0, 0);
              inlined.set(shot.url, canvas.toDataURL('image/jpeg', 0.9));
            } catch {
              // A screenshot its host does not share stays out of the browser's video.
            }
            resolve();
          };
          image.onerror = () => {
            resolve();
          };
          image.src = shot.url;
        }),
    ),
  );
  return inlined;
}

/** The opacity an element is drawn with: its own times its ancestors' up to `root`. */
function opacityOf(element: Element, root: Element): number {
  let opacity = 1;
  for (let at: Element | null = element; at !== null && at !== root; at = at.parentElement) {
    opacity *= Number(getComputedStyle(at).opacity || '1');
  }
  return opacity;
}

function svgImage(svg: SVGSVGElement, inlined: Map<string, string>): Promise<HTMLImageElement> {
  const copy = svg.cloneNode(true);
  if (!(copy instanceof SVGSVGElement)) return Promise.reject(new Error('not an svg'));
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  for (const image of copy.querySelectorAll('image')) {
    const href = image.getAttribute('href') ?? '';
    const data = inlined.get(href);
    if (data === undefined) image.remove();
    else image.setAttribute('href', data);
  }
  const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('a frame could not be drawn'));
    };
    image.src = url;
  });
}

async function record(video: FreestyleVideo): Promise<Blob> {
  const mime =
    typeof MediaRecorder === 'undefined'
      ? undefined
      : MIMES.find((type) => MediaRecorder.isTypeSupported(type));
  const { width, height } = FRAME_SIZES[video.size];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  if (mime === undefined || c === null || typeof canvas.captureStream !== 'function') {
    throw new NoRecorder('this browser cannot record a canvas');
  }

  const stage = document.createElement('div');
  stage.style.cssText = `position:fixed;left:0;top:0;width:${String(width)}px;height:${String(height)}px;opacity:0;pointer-events:none`;
  document.body.append(stage);
  const player = createRef<PlayerRef>();
  const failure: { error: string | null } = { error: null };
  const inputProps: FreestyleCompositionProps & Record<string, unknown> = {
    video,
    onModuleError: (error: string) => {
      failure.error = error;
    },
  };
  const root = createRoot(stage);
  flushSync(() => {
    root.render(
      <Player
        ref={player}
        component={FreestyleComposition}
        inputProps={inputProps}
        durationInFrames={freestyleDurationInFrames(video)}
        fps={FPS}
        compositionWidth={width}
        compositionHeight={height}
        style={{ width, height }}
        numberOfSharedAudioTags={FREESTYLE_AUDIO_TAGS}
      />,
    );
  });
  const inlined = await inlineScreenshots(video);
  await nextCommit();

  const frames = freestyleDurationInFrames(video);
  const stream = canvas.captureStream(FPS);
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
  try {
    recorder.start(500);
    const start = performance.now();
    for (let frame = 0; frame < frames; frame += 1) {
      player.current?.seekTo(frame);
      await nextCommit();
      if (failure.error !== null) throw new Error(failure.error);
      const base = stage.getBoundingClientRect();
      const drawn = await Promise.all(
        [...stage.querySelectorAll('svg')].map(async (svg) => ({
          box: svg.getBoundingClientRect(),
          alpha: opacityOf(svg, stage),
          image: await svgImage(svg, inlined),
        })),
      );
      c.globalAlpha = 1;
      c.fillStyle = '#FAF6EE';
      c.fillRect(0, 0, width, height);
      for (const { box, alpha, image } of drawn) {
        c.globalAlpha = alpha;
        c.drawImage(image, box.left - base.left, box.top - base.top, box.width, box.height);
      }
      // Real time: the recorder stamps frames by the clock.
      const due = start + ((frame + 1) * 1000) / FPS;
      const wait = due - performance.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      tell({ kind: 'progress', progress: (frame + 1) / frames });
    }
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    root.unmount();
    stage.remove();
  }
  return new Blob(chunks, { type: mime.split(';')[0] ?? mime });
}

/** Starts the recorder frame: one video per frame page, recorded when the page asks. */
export function startFrameRecorder() {
  let started = false;
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || started) return;
    const request = readRecordRequest(event.data);
    if (request === undefined) return;
    started = true;
    record(request.video).then(
      (video) => {
        tell({ kind: 'recorded', video });
      },
      (cause: unknown) => {
        tell({
          kind: 'failed',
          error: cause instanceof Error ? cause.message : String(cause),
          noRecorder: cause instanceof NoRecorder,
        });
      },
    );
  });
  tell({ kind: 'ready' });
}
