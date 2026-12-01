import { access, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { DEFAULT_OVERLAY, normScenario } from '@slovo/contracts/studio';
import { durationInFrames, FPS } from '@slovo/studio-scenes/timeline';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RenderPiece } from './render-app';
import { remotionRenderer } from './remotion-renderer';

// Remotion is the boundary of this service: its bundler and renderer need a
// Chrome and webpack, so they are replaced by fakes that write a real file.
const remotion = vi.hoisted(() => ({
  bundle: vi.fn<(options: { entryPoint: string }) => Promise<string>>(),
  selectComposition: vi.fn<(options: Record<string, unknown>) => Promise<{ id: string }>>(),
  renderMedia: vi.fn<(options: Record<string, unknown>) => Promise<void>>(),
  renderStill: vi.fn<(options: Record<string, unknown>) => Promise<{ buffer: Buffer | null }>>(),
  cancel: vi.fn<() => void>(),
  openBrowser: vi.fn<(browser: string, options: Record<string, unknown>) => Promise<unknown>>(),
  closeBrowser: vi.fn<(options: { silent: boolean }) => Promise<void>>(),
}));

vi.mock('@remotion/bundler', () => ({ bundle: remotion.bundle }));
vi.mock('@remotion/renderer', () => ({
  makeCancelSignal: () => ({ cancelSignal: 'the-cancel-signal', cancel: remotion.cancel }),
  selectComposition: remotion.selectComposition,
  renderMedia: remotion.renderMedia,
  renderStill: remotion.renderStill,
  openBrowser: remotion.openBrowser,
}));

const MP4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109]);

const scenarioPiece: RenderPiece = {
  scenario: normScenario({ title: 'Лабардан', scenes: [{ type: 'end', dur: 3 }] }),
  size: '1:1',
  music: null,
};

const overlayPiece: RenderPiece = {
  overlay: DEFAULT_OVERLAY,
  source: { url: 'https://r2.studio.test/get/a.mp4', seconds: 8, width: 720, height: 1280 },
  size: '9:16',
};

const freestylePiece: RenderPiece = {
  freestyle: {
    module: 'function Video({ h }) { return h("svg"); }',
    seconds: 6,
    size: '4:5',
    screenshots: [],
    endCard: true,
    look: 'clean',
  },
};

/** The one Chrome the fake `openBrowser` hands out. */
const theBrowser = { name: 'the-browser', close: remotion.closeBrowser };

/** The options the last `renderMedia` call was given. */
const renderOptions = () => remotion.renderMedia.mock.calls.at(-1)?.[0] ?? {};

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

beforeEach(() => {
  vi.clearAllMocks();
  remotion.bundle.mockResolvedValue('file:///bundle');
  remotion.closeBrowser.mockResolvedValue(undefined);
  remotion.openBrowser.mockResolvedValue(theBrowser);
  remotion.selectComposition.mockImplementation(({ id }) => Promise.resolve({ id: String(id) }));
  remotion.renderMedia.mockImplementation(async (options) => {
    const onProgress = options['onProgress'] as (step: { progress: number }) => void;
    onProgress({ progress: 0.5 });
    onProgress({ progress: 1 });
    await writeFile(String(options['outputLocation']), MP4);
  });
});

describe('the Remotion renderer', () => {
  it('renders a Scenario into the MP4 Remotion wrote, with its seconds and progress', async () => {
    const progress: number[] = [];
    const video = await remotionRenderer({ browserExecutable: '/opt/chrome' }).render(
      scenarioPiece,
      (step) => progress.push(step),
      new AbortController().signal,
    );

    expect(video.bytes).toEqual(MP4);
    expect(video.seconds).toBe(durationInFrames(scenarioPiece.scenario) / FPS);
    expect(progress).toEqual([0.5, 1]);
    expect(remotion.selectComposition).toHaveBeenCalledWith({
      serveUrl: 'file:///bundle',
      id: 'Scenario',
      inputProps: { scenario: scenarioPiece.scenario, size: '1:1' },
      browserExecutable: '/opt/chrome',
    });
    expect(renderOptions()).toMatchObject({
      serveUrl: 'file:///bundle',
      composition: { id: 'Scenario' },
      codec: 'h264',
      cancelSignal: 'the-cancel-signal',
      timeoutInMilliseconds: 600_000,
      browserExecutable: '/opt/chrome',
    });
  });

  it('renders an overlay on the uploaded video for the length of that video', async () => {
    const video = await remotionRenderer().render(
      overlayPiece,
      () => undefined,
      new AbortController().signal,
    );

    expect(video.seconds).toBe(8);
    expect(remotion.selectComposition).toHaveBeenCalledWith({
      serveUrl: 'file:///bundle',
      id: 'Overlay',
      inputProps: {
        sourceUrl: overlayPiece.source.url,
        source: overlayPiece.source,
        overlay: DEFAULT_OVERLAY,
        size: '9:16',
      },
      browserExecutable: null,
    });
    expect(renderOptions()).toMatchObject({ browserExecutable: null });
  });

  it('renders a free-style video from its module as data, for its own seconds', async () => {
    const video = await remotionRenderer().render(
      freestylePiece,
      () => undefined,
      new AbortController().signal,
    );

    expect(video.seconds).toBe(6);
    expect(remotion.selectComposition).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'Freestyle',
        inputProps: { video: freestylePiece.freestyle },
      }),
    );
  });

  it('bundles the composition once and keeps it for the next jobs', async () => {
    const renderer = remotionRenderer();
    await renderer.render(scenarioPiece, () => undefined, new AbortController().signal);
    await renderer.render(overlayPiece, () => undefined, new AbortController().signal);

    expect(remotion.bundle).toHaveBeenCalledTimes(1);
    expect(remotion.bundle.mock.calls[0]?.[0].entryPoint).toMatch(/remotion[/\\]root\.tsx$/);
    expect(remotion.renderMedia).toHaveBeenCalledTimes(2);
  });

  it('bundles again on the next job when the bundle failed', async () => {
    remotion.bundle.mockRejectedValueOnce(new Error('webpack failed'));
    const renderer = remotionRenderer();

    await expect(
      renderer.render(scenarioPiece, () => undefined, new AbortController().signal),
    ).rejects.toThrow('webpack failed');
    expect(remotion.renderMedia).not.toHaveBeenCalled();

    const video = await renderer.render(
      scenarioPiece,
      () => undefined,
      new AbortController().signal,
    );
    expect(video.bytes).toEqual(MP4);
    expect(remotion.bundle).toHaveBeenCalledTimes(2);
  });

  it('cancels the Remotion render when the job is stopped, and not after it ended', async () => {
    const controller = new AbortController();
    remotion.renderMedia.mockImplementationOnce(async (options) => {
      controller.abort();
      await writeFile(String(options['outputLocation']), MP4);
    });
    const renderer = remotionRenderer();
    await renderer.render(scenarioPiece, () => undefined, controller.signal);
    expect(remotion.cancel).toHaveBeenCalledTimes(1);

    const later = new AbortController();
    await renderer.render(scenarioPiece, () => undefined, later.signal);
    later.abort();
    expect(remotion.cancel).toHaveBeenCalledTimes(1);
  });

  it('removes its temporary folder after a render and after a failed one', async () => {
    const renderer = remotionRenderer();
    await renderer.render(scenarioPiece, () => undefined, new AbortController().signal);
    const done = dirname(String(renderOptions()['outputLocation']));
    expect(await exists(done)).toBe(false);

    remotion.renderMedia.mockImplementationOnce(async (options) => {
      await writeFile(String(options['outputLocation']), MP4);
      throw new Error('ffmpeg crashed');
    });
    await expect(
      renderer.render(scenarioPiece, () => undefined, new AbortController().signal),
    ).rejects.toThrow('ffmpeg crashed');
    const failed = dirname(String(renderOptions()['outputLocation']));
    expect(failed).not.toBe(done);
    expect(await exists(failed)).toBe(false);
  });

  it('fails when Remotion wrote no video', async () => {
    remotion.renderMedia.mockResolvedValueOnce(undefined);
    await expect(
      remotionRenderer().render(scenarioPiece, () => undefined, new AbortController().signal),
    ).rejects.toThrow(/ENOENT/);
  });
});

describe('the Remotion stills', () => {
  it('draws each frame of the free-style composition as a half-size JPEG, in order', async () => {
    remotion.renderStill.mockImplementation((options) =>
      Promise.resolve({ buffer: Buffer.from([0xff, 0xd8, Number(options['frame'])]) }),
    );
    if (!('freestyle' in freestylePiece)) throw new Error('not a free-style piece');

    const stills = await remotionRenderer({ browserExecutable: '/opt/chrome' }).stills(
      freestylePiece.freestyle,
      [15, 60],
    );

    expect(stills.map((still) => [...still])).toEqual([
      [0xff, 0xd8, 15],
      [0xff, 0xd8, 60],
    ]);
    expect(remotion.selectComposition).toHaveBeenCalledWith(
      expect.objectContaining({
        serveUrl: 'file:///bundle',
        id: 'Freestyle',
        inputProps: { video: freestylePiece.freestyle },
        browserExecutable: '/opt/chrome',
      }),
    );
    expect(remotion.renderStill.mock.calls[0]?.[0]).toMatchObject({
      serveUrl: 'file:///bundle',
      composition: { id: 'Freestyle' },
      frame: 15,
      imageFormat: 'jpeg',
      scale: 0.5,
      output: null,
      browserExecutable: '/opt/chrome',
    });
  });

  it('draws every frame of an ask in one browser, closed afterwards', async () => {
    remotion.renderStill.mockResolvedValue({ buffer: Buffer.from([0xff, 0xd8]) });
    if (!('freestyle' in freestylePiece)) throw new Error('not a free-style piece');

    await remotionRenderer({ browserExecutable: '/opt/chrome' }).stills(
      freestylePiece.freestyle,
      [0, 30, 60, 90, 120],
    );

    // A Chrome per frame made five stills take minutes on a cold service.
    expect(remotion.openBrowser).toHaveBeenCalledTimes(1);
    expect(remotion.openBrowser).toHaveBeenCalledWith('chrome', {
      browserExecutable: '/opt/chrome',
    });
    expect(remotion.selectComposition.mock.calls[0]?.[0]).toMatchObject({
      puppeteerInstance: theBrowser,
    });
    expect(remotion.renderStill).toHaveBeenCalledTimes(5);
    for (const [options] of remotion.renderStill.mock.calls) {
      expect(options['puppeteerInstance']).toBe(theBrowser);
    }
    expect(remotion.closeBrowser).toHaveBeenCalledTimes(1);
  });

  it('fails when Remotion handed back no picture, and still closes its browser', async () => {
    remotion.renderStill.mockResolvedValueOnce({ buffer: null });
    if (!('freestyle' in freestylePiece)) throw new Error('not a free-style piece');
    await expect(remotionRenderer().stills(freestylePiece.freestyle, [0])).rejects.toThrow(
      'no still',
    );
    expect(remotion.closeBrowser).toHaveBeenCalledTimes(1);
  });
});
