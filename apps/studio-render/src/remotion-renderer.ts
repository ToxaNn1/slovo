import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { bundle } from '@remotion/bundler';
import { makeCancelSignal, renderMedia, selectComposition } from '@remotion/renderer';
import { overlaySeconds } from '@slovo/contracts/studio';
import { durationInFrames, FPS } from '@slovo/studio-scenes';

import type { Renderer } from './render-app';
import { COMPOSITION_ID, OVERLAY_COMPOSITION_ID } from './remotion/composition-id';

const ENTRY = fileURLToPath(new URL('./remotion/root.tsx', import.meta.url));

/** A render past this long is stopped; the backend gives up at 10 minutes too. */
const RENDER_TIMEOUT_MS = 10 * 60_000;

export interface RemotionOptions {
  /** A Chrome to render with; Remotion downloads its own headless shell without it. */
  readonly browserExecutable?: string | undefined;
}

/**
 * Renders a Scenario with Remotion and its own ffmpeg into an H.264 MP4.
 * The composition is bundled once, on the first job, and kept.
 */
export function remotionRenderer({ browserExecutable }: RemotionOptions = {}): Renderer {
  let bundled: Promise<string> | undefined;
  return {
    async render(piece, onProgress, signal) {
      bundled ??= bundle({ entryPoint: ENTRY });
      const serveUrl = await bundled.catch((cause: unknown) => {
        bundled = undefined;
        throw cause;
      });
      const overlay = 'overlay' in piece;
      const inputProps = overlay
        ? {
            sourceUrl: piece.source.url,
            source: piece.source,
            overlay: piece.overlay,
            size: piece.size,
          }
        : { scenario: piece.scenario, size: piece.size };
      const seconds =
        'overlay' in piece
          ? overlaySeconds(piece.source, piece.overlay)
          : durationInFrames(piece.scenario) / FPS;
      const composition = await selectComposition({
        serveUrl,
        id: overlay ? OVERLAY_COMPOSITION_ID : COMPOSITION_ID,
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
