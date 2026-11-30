import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { guardedElement } from './freestyle-api';
import { lookParts } from './look-parts';

describe('what a module gets for its look', () => {
  it('gives a clean canvas nothing of ours', () => {
    expect(lookParts('clean')).toEqual({});
  });

  it('gives our style Рупор and our fonts', () => {
    const parts = lookParts('slovo');
    expect(parts.fonts).toEqual({
      word: expect.stringContaining('SlovoUnbounded'),
      ui: expect.stringContaining('SlovoOnest'),
    });
    const drawn = renderToStaticMarkup(
      guardedElement(
        'svg',
        {},
        guardedElement(parts.Rupor, { x: 10, y: 20, width: 100, mood: 'shouts' }),
      ),
    );
    expect(drawn).toContain('translate(10 20)');
    expect(drawn).toContain('<path');
  });

  it('draws Рупор calm when a module names a mood he has not', () => {
    const { Rupor } = lookParts('slovo');
    const odd = renderToStaticMarkup(guardedElement(Rupor, { mood: 'angry', ground: 'sky' }));
    const calm = renderToStaticMarkup(guardedElement(Rupor, { mood: 'waits' }));
    expect(odd).toBe(calm);
  });
});
