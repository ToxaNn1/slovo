import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { bundle } from '@remotion/bundler';
import {
  makeCancelSignal,
  openBrowser,
  renderMedia,
  renderStill,
  selectComposition,
} from '@remotion/renderer';
import { overlaySeconds, type WordPostCarousel } from '@slovo/contracts/studio';
// The asset-free entry: the package root reaches fonts and sounds that only
// Remotion's webpack bundle can load, never this Node process.
import { durationInFrames, FPS } from '@slovo/studio-scenes/timeline';
import { postSlides } from '@slovo/studio-scenes/post-slides';

import { freestyleInput } from './freestyle/freestyle-piece';
import type { PostStillRenderer, RenderPiece, Renderer, StillRenderer } from './render-app';
import {
  COMPOSITION_ID,
  OVERLAY_COMPOSITION_ID,
  POST_COMPOSITION_ID,
} from './remotion/composition-id';

/** The composition, its props and the video's seconds of a piece. */
function inputOf(piece: RenderPiece): {
  readonly id: string;
  readonly inputProps: Record<string, unknown>;
  readonly seconds: number;
} {
  if ('freestyle' in piece) return freestyleInput(piece.freestyle);
  if ('overlay' in piece) {
    return {
      id: OVERLAY_COMPOSITION_ID,
      inputProps: {
        sourceUrl: piece.source.url,
        source: piece.source,
        overlay: piece.overlay,
        size: piece.size,
      },
      seconds: overlaySeconds(piece.source, piece.overlay),
    };
  }
  return {
    id: COMPOSITION_ID,
    inputProps: { scenario: piece.scenario, size: piece.size },
    seconds: durationInFrames(piece.scenario) / FPS,
  };
}

const ENTRY = fileURLToPath(new URL('./remotion/root.tsx', import.meta.url));

/** A render past this long is stopped; the backend gives up at 10 minutes too. */
const RENDER_TIMEOUT_MS = 10 * 60_000;

export interface RemotionOptions {
  /** A Chrome to render with; Remotion downloads its own headless shell without it. */
  readonly browserExecutable?: string | undefined;
}

/** A still is drawn at half the frame's size: enough for the model to judge it, and cheap to send. */
const STILL_SCALE = 0.5;

/**
 * Renders a Scenario, an overlay or a free-style video with Remotion and its own ffmpeg into an H.264 MP4,
 * stills of a free-style video as JPEGs and the slides of a «Пост» carousel as PNGs.
 * The composition is bundled once, on the first job, and kept.
 */
export function remotionRenderer({ browserExecutable }: RemotionOptions = {}): Renderer &
  StillRenderer &
  PostStillRenderer {
  let bundled: Promise<string> | undefined;
  const served = async () => {
    bundled ??= bundle({ entryPoint: ENTRY });
    return bundled.catch((cause: unknown) => {
      bundled = undefined;
      throw cause;
    });
  };
  return {
    async stills(video, frames) {
      const serveUrl = await served();
      const { id, inputProps } = freestyleInput(video);
      // One Chrome for the whole ask: Remotion opens one per call otherwise,
      // and six of them made five stills outlast the backend's wait.
      const browser = await openBrowser('chrome', { browserExecutable: browserExecutable ?? null });
      try {
        const composition = await selectComposition({
          serveUrl,
          id,
          inputProps,
          browserExecutable: browserExecutable ?? null,
          puppeteerInstance: browser,
        });
        const drawn: Uint8Array[] = [];
        for (const frame of frames) {
          const { buffer } = await renderStill({
            serveUrl,
            composition,
            inputProps,
            frame,
            imageFormat: 'jpeg',
            jpegQuality: 80,
            scale: STILL_SCALE,
            output: null,
            browserExecutable: browserExecutable ?? null,
            puppeteerInstance: browser,
          });
          if (buffer === null) throw new Error(`no still of frame ${String(frame)}`);
          drawn.push(new Uint8Array(buffer));
        }
        return drawn;
      } finally {
        await browser.close({ silent: true }).catch(() => undefined);
      }
    },

    async postStills(carousel: WordPostCarousel) {
      const serveUrl = await served();
      const browser = await openBrowser('chrome', { browserExecutable: browserExecutable ?? null });
      try {
        const drawn: Uint8Array[] = [];
        for (const slide of postSlides(carousel)) {
          const inputProps: Record<string, unknown> = { ...slide };
          const composition = await selectComposition({
            serveUrl,
            id: POST_COMPOSITION_ID,
            inputProps,
            browserExecutable: browserExecutable ?? null,
            puppeteerInstance: browser,
          });
          const { buffer } = await renderStill({
            serveUrl,
            composition,
            inputProps,
            imageFormat: 'png',
            output: null,
            browserExecutable: browserExecutable ?? null,
            puppeteerInstance: browser,
          });
          if (buffer === null) throw new Error(`no slide ${String(drawn.length + 1)}`);
          drawn.push(new Uint8Array(buffer));
        }
        return drawn;
      } finally {
        await browser.close({ silent: true }).catch(() => undefined);
      }
    },

    async render(piece, onProgress, signal) {
      const serveUrl = await served();
      const { id, inputProps, seconds } = inputOf(piece);
      const composition = await selectComposition({
        serveUrl,
        id,
        inputProps,
        browserExecutable: browserExecutable ?? null,
      });
      const { cancelSignal, cancel } = makeCancelSignal();
      signal.addEventListener('abort', cancel);
      const dir = await mkdtemp(join(tmpdir(), 'studio-render-'));
      const outputLocation = join(dir, 'video.mp4');
      try {
        await renderMedia({
          serveUrl,
          composition,
          inputProps,
          codec: 'h264',
          // The sound (a free-style video's bed and cues, a Scenario's sounds) as AAC in the MP4.
          audioCodec: 'aac',
          outputLocation,
          cancelSignal,
          timeoutInMilliseconds: RENDER_TIMEOUT_MS,
          browserExecutable: browserExecutable ?? null,
          onProgress: ({ progress }) => {
            onProgress(progress);
          },
        });
        const bytes = new Uint8Array(await readFile(outputLocation));
        return { bytes, seconds };
      } finally {
        signal.removeEventListener('abort', cancel);
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}
