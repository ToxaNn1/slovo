import { textWidth } from './fit';
import { FAMILIES } from './look';

/** The wordmark's colours: the band's ink and the cut-out cream of its letters. */
export const WORDMARK = { ink: '#140C0A', cut: '#FFF4E6' } as const;

const WORD = 'SLOVO';
/** Letter spacing in em, as SlovoMark's word mode draws it. */
const TRACKING = -0.03;
/** The band's padding in em of the font size: top, right, bottom, left. */
const PAD = [0.42, 0.5, 0.42, 0.36] as const;

/** The band's width at a font size of `size` px, from Unbounded's own advance widths. */
export function wordmarkWidth(size: number): number {
  const word = textWidth(WORD, 'word', size) + TRACKING * size * WORD.length;
  return word + (PAD[1] + PAD[3]) * size;
}

/** The font size at which the band is `width` px wide. */
export function wordmarkSizeFor(width: number): number {
  return width / wordmarkWidth(1);
}

/**
 * SLOVO's wordmark, identity 1c «Клин-плакат» (docs/design/export/SlovoMark.dc.html,
 * mode word, v c): «SLOVO» in cream Unbounded 900 on a dark wedge band.
 * `size` is the font size in px; the band grows around it.
 */
export function SlovoWordmark({ size }: { readonly size: number }) {
  const pad = PAD.map((part) => `${String(Math.round(size * part))}px`).join(' ');
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: pad,
        background: WORDMARK.ink,
        clipPath: 'polygon(0 16%,100% 0,100% 100%,0 84%)',
        flex: 'none',
      }}
    >
      <span
        style={{
          fontFamily: FAMILIES.word,
          fontWeight: 900,
          fontSize: size,
          lineHeight: 1,
          letterSpacing: `${String(TRACKING)}em`,
          color: WORDMARK.cut,
          whiteSpace: 'nowrap',
        }}
      >
        {WORD}
      </span>
    </div>
  );
}
