import {
  FREESTYLE_END_CARD_SECONDS,
  FREESTYLE_SHADOWED,
  type FreestyleVideo,
} from '@slovo/contracts/studio';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { interpolate as remotionInterpolate } from 'remotion';

import { FPS } from '../timeline';

/*
 * The drawing API a free-style module (#2256) is written against, the part
 * that runs no module code. The backend's prompt (`FREESTYLE_SYSTEM`)
 * documents exactly this; `runner.ts` puts it together in a browser.
 */

/**
 * The global names a module's function is given as `undefined` parameters,
 * so even a name the static check missed reaches nothing; the backend's
 * check refuses every one of them as a variable.
 */
export const SHADOWED = FREESTYLE_SHADOWED;

/** The body of the function a module becomes: strict, handing back its `Video`. */
export function moduleBody(source: string): string {
  return `'use strict';\n${source}\n;return Video;\n`;
}

export function freestyleDurationInFrames(video: Pick<FreestyleVideo, 'seconds'>): number {
  return video.seconds * FPS;
}

/** The frame our SLOVO end card starts on; null for a video without one. */
export function endCardFrom(video: Pick<FreestyleVideo, 'seconds' | 'endCard'>): number | null {
  return video.endCard ? (video.seconds - FREESTYLE_END_CARD_SECONDS) * FPS : null;
}

/** A stable number in [0, 1) for a seed: the only randomness a module has. */
export function random(seed: string | number): number {
  let hash = 2166136261;
  for (const char of String(seed)) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  // mulberry32 of the hash
  let t = (hash + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Remotion's `interpolate` clamped at both ends unless the module says
 * otherwise: Remotion extends past the input range by default, and modules
 * written to the prompt's "maps and clamps" leave `extrapolate` out.
 */
export function interpolate(
  input: number,
  inputRange: readonly number[],
  outputRange: readonly number[],
  options?: Parameters<typeof remotionInterpolate>[3],
): number {
  return remotionInterpolate(input, inputRange, outputRange, {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    ...options,
  });
}

/** SLOVO's palette as the prompt names it. */
export const COLORS = {
  paper: '#F6F1E7',
  ink: '#1F1B16',
  accent: '#D9541E',
  soft: '#E9DFCC',
  sky: '#9BC1D9',
  leaf: '#7FA37A',
} as const;

/** The tags a module may draw: shapes and text, nothing that loads or runs anything. */
const TAGS = new Set([
  'svg',
  'g',
  'rect',
  'circle',
  'ellipse',
  'path',
  'line',
  'polygon',
  'polyline',
  'text',
  'tspan',
  'defs',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'mask',
  'filter',
  'feGaussianBlur',
  'feOffset',
  'feBlend',
  'feColorMatrix',
  'feDropShadow',
  'div',
  'span',
]);

/** Props that point at an address or run code. */
const DROPPED = new Set([
  'href',
  'xlinkHref',
  'xlink:href',
  'src',
  'srcSet',
  'action',
  'formAction',
  'poster',
  'background',
  'dangerouslySetInnerHTML',
  'ref',
]);

/** A `url(…)` that is not a reference inside the drawing (`url(#id)`). */
const OUTSIDE_URL = /url\(\s*['"]?\s*(?!#)/i;
/** Text CSS may load something with. */
const LOADS = /url\(|image-set\(|@import/i;

function kept(key: string, value: unknown): boolean {
  if (DROPPED.has(key) || /^on[A-Z]/.test(key)) return false;
  return typeof value !== 'string' || !OUTSIDE_URL.test(value);
}

function guardedProps(props: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const entries: [string, unknown][] = Object.entries(props);
  for (const [key, value] of entries) {
    if (!kept(key, value)) continue;
    if (key === 'style' && typeof value === 'object' && value !== null) {
      const style: [string, unknown][] = Object.entries(value);
      out[key] = Object.fromEntries(
        style.filter(([, entry]) => typeof entry !== 'string' || !LOADS.test(entry)),
      );
      continue;
    }
    out[key] = value;
  }
  return out;
}

/** What a module hands React: elements, text, numbers, nothing, or lists of them. */
function nodeOf(value: unknown): ReactNode {
  if (value === null || value === undefined || typeof value === 'boolean') return null;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (Array.isArray(value)) return value.map(nodeOf);
  if (isValidElement(value)) return value;
  throw new Error('a module drew something that is not an element');
}

/** A module's own part (or the runner's `Screenshot`) as a React component, one per function. */
const parts = new WeakMap<object, (props: Record<string, unknown>) => ReactNode>();
const isPart = (value: unknown): value is (props: Record<string, unknown>) => unknown =>
  typeof value === 'function';

/** The function a part element was made from, by the element's type. */
const draws = new WeakMap<object, (props: Record<string, unknown>) => unknown>();

function partOf(draw: (props: Record<string, unknown>) => unknown) {
  let part = parts.get(draw);
  if (part === undefined) {
    part = (props) => nodeOf(draw(props));
    parts.set(draw, part);
    draws.set(part, draw);
  }
  return part;
}

/** The function behind a part element's `type` (the runner's or the module's own); undefined for a tag. */
export function drawOf(type: unknown): ((props: Record<string, unknown>) => unknown) | undefined {
  return typeof type === 'function' ? draws.get(type) : undefined;
}

/**
 * The `h` a module draws with: React's `createElement` limited to shapes and
 * text, with every address, handler and raw HTML taken out of the props.
 * A function type is the runner's `Screenshot` or the module's own part.
 */
export function guardedElement(
  type: unknown,
  props: unknown,
  ...children: unknown[]
): ReactElement {
  const given = typeof props === 'object' && props !== null ? guardedProps(props) : {};
  const kids = children.map(nodeOf);
  if (isPart(type)) return createElement(partOf(type), given, ...kids);
  if (typeof type !== 'string' || !TAGS.has(type)) {
    throw new Error(`a module may not draw ${String(type)}`);
  }
  return createElement(type, given, ...kids);
}
