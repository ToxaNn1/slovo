import type { FreestyleScreenshot, FreestyleVideo } from '@slovo/contracts/studio';
import {
  Component,
  isValidElement,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';
import {
  AbsoluteFill,
  continueRender,
  delayRender,
  Easing,
  Html5Audio,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

import { Fonts } from '../look';
import { eOut, prog } from '../motion';
import { SOUNDS } from '../sounds';
import { FPS } from '../timeline';
import { SlovoWordmark, wordmarkSizeFor } from '../wordmark';
import {
  COLORS,
  endCardFrom,
  freestyleDurationInFrames,
  guardedElement,
  interpolate,
  random,
} from './freestyle-api';
import { EASE, fitText, safeArea } from './freestyle-craft';
import {
  freestyleBedFrames,
  freestyleBedVolume,
  freestyleSoundCues,
  Sound,
} from './freestyle-sound';
import { lookParts } from './look-parts';
import { compileFreestyle, type VideoProps } from './runner';

export interface FreestyleCompositionProps {
  readonly video: FreestyleVideo;
  /**
   * Where a compile or runtime error of the module goes: the page's Player
   * shows it and asks for the repair. Without it (the render browser) the
   * error is thrown and fails the render.
   */
  readonly onModuleError?: ((error: string) => void) | undefined;
}

interface ScreenshotProps {
  readonly id?: unknown;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly radius?: number;
}

/** `Screenshot`: one of our app screenshots inside an SVG, cover-fitted and clipped. */
function screenshotPart(screenshots: readonly FreestyleScreenshot[]) {
  const urls = new Map(screenshots.map((shot) => [shot.id, shot.url]));
  return function Screenshot({
    id,
    x = 0,
    y = 0,
    width = 0,
    height = 0,
    radius = 0,
  }: ScreenshotProps) {
    const clip = `shot${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
    const url = urls.get(String(id));
    if (url === undefined) return null;
    return (
      <g>
        <defs>
          <clipPath id={clip}>
            <rect x={x} y={y} width={width} height={height} rx={radius} ry={radius} />
          </clipPath>
        </defs>
        <image
          href={url}
          x={x}
          y={y}
          width={width}
          height={height}
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#${clip})`}
        />
      </g>
    );
  };
}

/** Holds the render until every screenshot is loaded, so no frame misses one. */
function useScreenshotsLoaded(screenshots: readonly FreestyleScreenshot[]) {
  const [handle] = useState(() => delayRender('free-style screenshots'));
  useEffect(() => {
    let left = screenshots.length;
    const settle = () => {
      left -= 1;
      if (left <= 0) continueRender(handle);
    };
    if (left === 0) continueRender(handle);
    for (const shot of screenshots) {
      const image = new window.Image();
      image.onload = settle;
      image.onerror = settle;
      image.src = shot.url;
    }
  }, [handle, screenshots]);
}

function ModuleFrame({
  Video,
  api,
}: {
  Video: (props: VideoProps) => unknown;
  api: Omit<VideoProps, 'frame'>;
}) {
  const frame = useCurrentFrame();
  const drawn = Video({ ...api, frame });
  if (drawn !== null && typeof drawn !== 'string' && !isValidElement(drawn)) {
    throw new Error('Video returned no element');
  }
  return drawn as ReactNode;
}

class ModuleBoundary extends Component<
  { onError: (error: string) => void; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    this.props.onError(error instanceof Error ? error.message : String(error));
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Our end card: the frame cross-fades to paper over 0.4 s, then the SLOVO
 * wordmark fades in over 0.45 s, rising about 40 px (at 1080 px), its band
 * 71% of the frame's shorter side.
 */
function EndCard({ width, height }: { width: number; height: number }) {
  const t = useCurrentFrame() / FPS;
  const paper = prog(t, 0, 0.4);
  const logo = eOut(prog(t, 0.4, 0.45));
  const short = Math.min(width, height);
  const rise = (1 - logo) * short * (40 / 1080);
  return (
    <AbsoluteFill
      style={{
        background: COLORS.paper,
        opacity: paper,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div style={{ opacity: logo, transform: `translateY(${String(rise)}px)` }}>
        <SlovoWordmark size={wordmarkSizeFor(short * 0.71)} />
      </div>
    </AbsoluteFill>
  );
}

/**
 * A free-style video: the model's module drawn frame by frame, and our SLOVO
 * end card over its last seconds when asked for. Its code runs in a browser
 * only (see `compileFreestyle`).
 */
export function FreestyleComposition({ video, onModuleError }: FreestyleCompositionProps) {
  const { width, height } = useVideoConfig();
  useScreenshotsLoaded(video.screenshots);
  const compiled = useMemo(() => compileFreestyle(video.module), [video.module]);
  const api = useMemo(
    () => ({
      fps: FPS,
      durationInFrames: freestyleDurationInFrames(video),
      seconds: video.seconds,
      width,
      height,
      h: guardedElement,
      Screenshot: screenshotPart(video.screenshots),
      Sound,
      screenshots: video.screenshots.map((shot) => shot.id),
      interpolate,
      spring,
      Easing,
      clamp: (value: number, min: number, max: number) => Math.min(max, Math.max(min, value)),
      random,
      colors: COLORS,
      fitText,
      safe: safeArea(width, height),
      ease: EASE,
      ...lookParts(video.look),
    }),
    [video, width, height],
  );
  useEffect(() => {
    if (!compiled.ok) onModuleError?.(compiled.error);
  }, [compiled, onModuleError]);
  if (!compiled.ok && onModuleError === undefined) throw new Error(compiled.error);
  const endCard = endCardFrom(video);
  const cues = useMemo(
    () => (compiled.ok ? freestyleSoundCues(compiled.Video, api, video) : []),
    [compiled, api, video],
  );
  const drawn = compiled.ok ? <ModuleFrame Video={compiled.Video} api={api} /> : null;
  return (
    <AbsoluteFill style={{ background: COLORS.paper, overflow: 'hidden' }}>
      <Fonts />
      <AbsoluteFill>
        {onModuleError === undefined ? (
          drawn
        ) : (
          <ModuleBoundary key={video.module} onError={onModuleError}>
            {drawn}
          </ModuleBoundary>
        )}
      </AbsoluteFill>
      {endCard !== null && (
        <Sequence from={endCard}>
          <EndCard width={width} height={height} />
        </Sequence>
      )}
      <Sequence durationInFrames={freestyleBedFrames(video)} name="bed" layout="none">
        <Html5Audio
          src={SOUNDS.pad}
          loop
          volume={(frame) => freestyleBedVolume(frame, video)}
          // The page's sandboxed Player loads no media (FREESTYLE_FRAME_CSP): it plays silent there.
          {...(onModuleError === undefined ? {} : { onError: () => undefined })}
        />
      </Sequence>
      {cues.map((cue) => (
        <Sequence
          key={`${cue.sound}@${String(cue.at)}`}
          from={cue.at}
          name={cue.sound}
          layout="none"
        >
          <Html5Audio src={SOUNDS[cue.sound]} volume={cue.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
}
