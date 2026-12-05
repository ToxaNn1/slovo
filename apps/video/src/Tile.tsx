import type { CSSProperties } from 'react';
import { FAMILIES } from '@slovo/studio-scenes';


/**
 * One chunky pressed letter tile, as the Daily Crossword draws it. Square by
 * default; a `height` makes it a tall tile with a bigger letter, for a row
 * whose width the safe zone already bounds.
 */
export function Tile({
  letter,
  size,
  height = size,
  face,
  edge,
  ink,
  style,
}: {
  letter: string;
  size: number;
  height?: number;
  face: string;
  edge: string;
  ink: string;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        width: size,
        height,
        borderRadius: size * 0.14,
        background: face,
        boxShadow: `0 ${size * 0.08}px 0 ${edge}`,
        color: ink,
        fontFamily: FAMILIES.word,
        fontWeight: 900,
        fontSize: height === size ? size * 0.56 : Math.min(size * 0.66, height * 0.56),
        lineHeight: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      {letter}
    </div>
  );
}
