import {
  FREESTYLE_COLORS,
  type FreestyleLookName,
  type FreestyleName,
  type FreestyleScreenshot,
  type FreestyleVideo,
  MASCOT_MOODS,
} from '@slovo/contracts/studio';
import { useId } from 'react';
import { Easing, spring } from 'remotion';

import { EASE, FAMILIES, type Mood, Rupor } from '../edition';
import { FPS } from '../timeline';
import { freestyleDurationInFrames, guardedElement, interpolate, random } from './freestyle-api';
import { fitText, safeArea } from './freestyle-craft';
import { Sound } from './freestyle-sound';

/*
 * The props a free-style module's `Video` is called with: exactly the names
 * `FREESTYLE_API` in the contracts describes, the description the backend's
 * prompt is written from. The type keeps the two the same name for name.
 */

/** Every name of the description, the look's own only for our style. */
export type FreestyleProps = Readonly<Record<Exclude<FreestyleName, FreestyleLookName>, unknown>> &
  Partial<Readonly<Record<FreestyleLookName, unknown>>>;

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

const MOODS = MASCOT_MOODS.filter((mood): mood is Mood => mood !== '');

const numberOr = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/**
 * `Rupor` as a module draws him: inside an SVG, his top-left corner at x, y,
 * always in his own colours (red body, dark handle, rim and hat). The scenes'
 * grounds repaint him for their own red and dark backgrounds; a module's
 * background is its own, so a ground it named turned his handle and rim into
 * cream bars and his body into the background (01.12).
 */
function RuporPart(props: Readonly<Record<string, unknown>>) {
  const mood = MOODS.find((known) => known === props['mood']) ?? 'waits';
  const x = numberOr(props['x'], 0);
  const y = numberOr(props['y'], 0);
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <Rupor
        mood={mood}
        ground="cream"
        width={Math.max(1, numberOr(props['width'], 240))}
        wobble={numberOr(props['wobble'], 0)}
        pulse={numberOr(props['pulse'], 1)}
      />
    </g>
  );
}

/** A module's props but `frame`: the same on every frame of one video at one size. */
export type FreestyleFrameless = Omit<FreestyleProps, 'frame'>;

/** The props of a module of this video drawn at this size, all but each frame's `frame`. */
export function freestyleProps(
  video: FreestyleVideo,
  width: number,
  height: number,
): FreestyleFrameless {
  const base = {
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
    colors: FREESTYLE_COLORS,
    fitText,
    safe: safeArea(width, height),
    ease: EASE,
  } satisfies Omit<FreestyleFrameless, FreestyleLookName>;
  return video.look === 'slovo'
    ? { ...base, Rupor: RuporPart, fonts: { word: FAMILIES.word, ui: FAMILIES.ui } }
    : base;
}
