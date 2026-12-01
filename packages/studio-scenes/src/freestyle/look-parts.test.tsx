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
    expect(parts.fonts?.word).toContain('SlovoUnbounded');
    expect(parts.fonts?.ui).toContain('SlovoOnest');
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

  it('draws Рупор in his own colours whatever ground a module names', () => {
    const { Rupor } = lookParts('slovo');
    const own = renderToStaticMarkup(guardedElement(Rupor, { mood: 'waits' }));
    // His body is red and his handle, rim and hat dark: no cream bars.
    expect(own).toContain('fill="#FF3B2F"');
    expect(own).toContain('fill="#140C0A"');
    for (const ground of ['dark', 'red', 'cream']) {
      expect(renderToStaticMarkup(guardedElement(Rupor, { mood: 'waits', ground }))).toBe(own);
    }
  });

  it('draws Рупор calm when a module names a mood he has not', () => {
    const { Rupor } = lookParts('slovo');
    const odd = renderToStaticMarkup(guardedElement(Rupor, { mood: 'angry', ground: 'sky' }));
    const calm = renderToStaticMarkup(guardedElement(Rupor, { mood: 'waits' }));
    expect(odd).toBe(calm);
  });
});
