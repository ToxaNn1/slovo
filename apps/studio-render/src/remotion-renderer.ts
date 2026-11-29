import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { bundle } from '@remotion/bundler';
import { makeCancelSignal, renderMedia, selectComposition } from '@remotion/renderer';
import { durationInFrames, FPS } from '@slovo/studio-scenes';

import type { Renderer } from './render-app';
import { COMPOSITION_ID } from './remotion/composition-id';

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
    async render({ scenario, size }, onProgress, signal) {
      bundled ??= bundle({ entryPoint: ENTRY });
      const serveUrl = await bundled.catch((cause: unknown) => {
        bundled = undefined;
        throw cause;
      });
      const inputProps = { scenario, size };
      const composition = await selectComposition({
        serveUrl,
        id: COMPOSITION_ID,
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
        return { bytes, seconds: durationInFrames(scenario) / FPS };
      } finally {
        signal.removeEventListener('abort', cancel);
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}
