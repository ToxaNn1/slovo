import { isValidElement } from 'react';
import { describe, expect, it } from 'vitest';

import { FREESTYLE_TAGS } from '@slovo/contracts/studio';

import {
  endCardFrom,
  freestyleDurationInFrames,
  guardedElement,
  interpolate,
  moduleBody,
  random,
  SHADOWED,
} from './freestyle-api';

/*
 * The runner's own parts, tested in Node. A module's code is never run here:
 * it runs only in a browser (the page's sandboxed frame, the render browser).
 */

const video = { seconds: 12, endCard: true } as const;

describe('the free-style module frame', () => {
  it('shadows every way out the static check refuses, as parameters a strict function may take', () => {
    for (const name of ['fetch', 'window', 'globalThis', 'document', 'localStorage', 'Function'])
      expect(SHADOWED).toContain(name);
    // A strict function may not take `eval` or `arguments`, and `import` is a keyword:
    // the static check refuses those names before a module is stored.
    for (const name of ['eval', 'arguments', 'import']) expect(SHADOWED).not.toContain(name);
    expect(new Set(SHADOWED).size).toBe(SHADOWED.length);
  });

  it('runs the module strict and hands back its Video', () => {
    const body = moduleBody('function Video() {}');
    expect(body.startsWith("'use strict';")).toBe(true);
    expect(body.trimEnd().endsWith('return Video;')).toBe(true);
  });

  it('lasts the asked seconds, the end card covering the last two', () => {
    expect(freestyleDurationInFrames(video)).toBe(360);
    expect(endCardFrom(video)).toBe(300);
    expect(endCardFrom({ ...video, endCard: false })).toBeNull();
  });

  it('gives a stable random number in [0, 1) for a seed', () => {
    expect(random('дощ')).toBe(random('дощ'));
    expect(random('дощ')).not.toBe(random('сонце'));
    for (const seed of [0, 1, 42, 'a', 'довгий ключ'])
      expect(random(seed)).toBeGreaterThanOrEqual(0);
    for (const seed of [0, 1, 42, 'a', 'довгий ключ']) expect(random(seed)).toBeLessThan(1);
  });
});

describe('the element maker a module draws with', () => {
  it('makes the documented SVG and HTML elements', () => {
    const made = guardedElement('circle', { cx: 4, cy: 4, r: 2, fill: 'url(#glow)' });
    expect(isValidElement(made)).toBe(true);
    expect(made.props).toMatchObject({ cx: 4, fill: 'url(#glow)' });
  });

  it('draws the offered SVG filters, applied with a filter prop', () => {
    for (const tag of FREESTYLE_TAGS.filters)
      expect(isValidElement(guardedElement(tag, { id: 'glow' }))).toBe(true);
    const blurred = guardedElement('rect', { width: 4, height: 4, filter: 'url(#glow)' });
    expect(blurred.props).toMatchObject({ filter: 'url(#glow)' });
  });

  it('refuses tags that load or run something', () => {
    for (const tag of ['script', 'iframe', 'img', 'image', 'object', 'a', 'link', 'style', 'use'])
      expect(() => guardedElement(tag, null)).toThrow(/may not draw/);
  });

  it('drops addresses, handlers and raw HTML from the props', () => {
    const made = guardedElement('div', {
      href: 'https://example.com',
      src: 'https://example.com/a.png',
      xlinkHref: 'https://example.com',
      onClick: () => undefined,
      dangerouslySetInnerHTML: { __html: '<img src=x>' },
      fill: 'url(https://example.com/a.svg)',
      style: { width: 10, backgroundImage: 'url("https://example.com/b.png")' },
      title: 'лишається',
    });
    expect(made.props).toEqual({ style: { width: 10 }, title: 'лишається' });
  });

  it('lets a component the runner gave through', () => {
    const Box = () => null;
    const made = guardedElement(Box, { id: 'x' });
    expect(isValidElement(made) && made.props).toEqual({ id: 'x' });
    expect(guardedElement(Box, null).type).toBe(made.type);
  });
});

describe('the interpolate a module is given', () => {
  it('clamps past the range by default, as the prompt promises', () => {
    expect(interpolate(90, [0, 30], [0, 1])).toBe(1);
    expect(interpolate(-10, [0, 30], [0, 1])).toBe(0);
    expect(interpolate(15, [0, 30], [0, 1])).toBe(0.5);
  });

  it('still extends when the module asks for it', () => {
    expect(interpolate(60, [0, 30], [0, 1], { extrapolateRight: 'extend' })).toBe(2);
    expect(interpolate(-30, [0, 30], [0, 1], { extrapolateLeft: 'extend' })).toBe(-1);
  });
});
