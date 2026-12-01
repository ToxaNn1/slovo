import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SlovoWordmark, wordmarkSizeFor, wordmarkWidth } from './wordmark';

describe('the SLOVO wordmark (identity 1c «Клин-плакат», SlovoMark word / c)', () => {
  it('draws «SLOVO» in Unbounded 900 on the dark wedge band', () => {
    const html = renderToStaticMarkup(<SlovoWordmark size={100} />);
    expect(html).toContain('>SLOVO<');
    expect(html).toContain('background:#140C0A');
    expect(html).toContain('clip-path:polygon(0 16%,100% 0,100% 100%,0 84%)');
    expect(html).toContain('padding:42px 50px 42px 36px');
    expect(html).toContain('color:#FFF4E6');
    expect(html).toContain('font-weight:900');
    expect(html).toContain('letter-spacing:-0.03em');
    expect(html).toContain('SlovoUnbounded');
  });

  it('is sized to a band width: 71% of a 9:16 frame is about 767 px', () => {
    const size = wordmarkSizeFor(1080 * 0.71);
    expect(wordmarkWidth(size)).toBeCloseTo(1080 * 0.71, 0);
    expect(size).toBeGreaterThan(130);
    expect(size).toBeLessThan(160);
  });
});
