import {
  FREESTYLE_API,
  FREESTYLE_COLORS,
  freestyleNames,
  type FreestyleVideo,
  MASCOT_MOODS,
  STUDIO_FPS,
} from '@slovo/contracts/studio';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { FAMILIES } from '../edition';
import { guardedElement } from './freestyle-api';
import { freestyleProps } from './module-props';

const video = (look: FreestyleVideo['look']): FreestyleVideo => ({
  module: 'function Video() { return null; }',
  size: '9:16',
  seconds: 12,
  endCard: true,
  look,
  screenshots: [{ id: '7c4a8d09-ca37-4c1b-8a73-2f0f0e2d2b11', url: 'https://r2.example/a.png' }],
});

const propsOf = (look: FreestyleVideo['look']): Readonly<Record<string, unknown>> =>
  freestyleProps(video(look), 1080, 1920);

const given = { moods: MASCOT_MOODS.filter(Boolean) };

describe('the props a free-style module is given', () => {
  it('are exactly the names the prompt describes, for each look', () => {
    for (const look of ['clean', 'slovo'] as const) {
      expect([...Object.keys(propsOf(look)), 'frame'].sort()).toEqual(freestyleNames(look).sort());
    }
  });

  it('hold every member the prompt names, as `name.member`', () => {
    const props = propsOf('slovo');
    const text = FREESTYLE_API.map((entry) => entry.text(given)).join('\n');
    const members = [...text.matchAll(/`(\w+)\.(\w+)`/g)];
    expect(members.length).toBeGreaterThan(5);
    for (const [, name = '', member = ''] of members) {
      const value = props[name];
      expect(
        typeof value === 'object' && value !== null && member in value,
        `${name}.${member}`,
      ).toBe(true);
    }
  });

  it('keep at 9:16 the safe area the prompt tells the model', () => {
    const safe = propsOf('clean')['safe'] as Record<'top' | 'right' | 'bottom' | 'left', number>;
    const share = (value: number, of: number) =>
      `${String(Number(((value / of) * 100).toFixed(1)))}%`;
    const text = FREESTYLE_API.filter((entry) => entry.names.some((name) => name === 'safe'))
      .map((entry) => entry.text(given))
      .join('\n')
      .replace(/\s+/g, ' ');
    expect(text).toContain(
      `At 9:16 it keeps ${share(safe.top, 1920)} clear on top, ${share(safe.bottom, 1920)} at the bottom, ` +
        `${share(safe.left, 1080)} on the left and ${share(safe.right, 1080)} on the right.`,
    );
  });

  it('give the frame, its size, the palette and the screenshots', () => {
    const props = propsOf('clean');
    expect(props).toMatchObject({
      fps: STUDIO_FPS,
      durationInFrames: 12 * STUDIO_FPS,
      seconds: 12,
      width: 1080,
      height: 1920,
      colors: FREESTYLE_COLORS,
      screenshots: ['7c4a8d09-ca37-4c1b-8a73-2f0f0e2d2b11'],
    });
  });
});

describe('what a module gets for its look', () => {
  it('gives a clean canvas nothing of ours', () => {
    const props = propsOf('clean');
    expect(props['Rupor']).toBeUndefined();
    expect(props['fonts']).toBeUndefined();
  });

  it('gives our style Рупор and our fonts', () => {
    const props = propsOf('slovo');
    expect(props['fonts']).toEqual({ word: FAMILIES.word, ui: FAMILIES.ui });
    expect(FAMILIES.word).toContain('SlovoUnbounded');
    expect(FAMILIES.ui).toContain('SlovoOnest');
    const drawn = renderToStaticMarkup(
      guardedElement(
        'svg',
        {},
        guardedElement(props['Rupor'], { x: 10, y: 20, width: 100, mood: 'shouts' }),
      ),
    );
    expect(drawn).toContain('translate(10 20)');
    expect(drawn).toContain('<path');
  });

  it('draws Рупор in his own colours whatever ground a module names', () => {
    const Rupor = propsOf('slovo')['Rupor'];
    const own = renderToStaticMarkup(guardedElement(Rupor, { mood: 'waits' }));
    // His body is red and his handle, rim and hat dark: no cream bars.
    expect(own).toContain('fill="#FF3B2F"');
    expect(own).toContain('fill="#140C0A"');
    for (const ground of ['dark', 'red', 'cream']) {
      expect(renderToStaticMarkup(guardedElement(Rupor, { mood: 'waits', ground }))).toBe(own);
    }
  });

  it('draws Рупор calm when a module names a mood he has not', () => {
    const Rupor = propsOf('slovo')['Rupor'];
    const odd = renderToStaticMarkup(guardedElement(Rupor, { mood: 'angry', ground: 'sky' }));
    const calm = renderToStaticMarkup(guardedElement(Rupor, { mood: 'waits' }));
    expect(odd).toBe(calm);
  });
});
