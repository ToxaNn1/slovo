import { AbsoluteFill } from 'remotion';
import { FAMILIES, THEMES } from '@slovo/studio-scenes';

import { Tile } from '../Tile';

export type CardProps = {
  /** The line over the tiles: the series name or a hook. */
  kicker: string;
  /** The letters of the word in red tiles; «?» tiles hide it. */
  letters?: readonly string[];
  /** The tile that carries the Stress, drawn in ink. */
  stress?: number;
  /** Lines under the tiles, big. */
  lines?: readonly string[];
  /** Lines under them, small and muted. */
  small?: readonly string[];
  /** A list of words (the Sunday card), two columns. */
  list?: readonly string[];
  /** The footer line. */
  foot: string;
};

/**
 * A 1080×1080 word card for Threads and Telegram: the same look as the videos
 * (cream, red tiles, Unbounded), still, silent, no face and no voice.
 */
export function Card({ kicker, letters, stress, lines, small, list, foot }: CardProps) {
  const count = letters?.length ?? 0;
  const gap = 0.08;
  const size = count > 0 ? Math.min(150, Math.floor(920 / (count + (count - 1) * gap))) : 0;
  return (
    <AbsoluteFill
      style={{ background: THEMES.light.background, padding: '70px 80px', boxSizing: 'border-box' }}
    >
      <div
        style={{
          fontFamily: FAMILIES.word,
          fontWeight: 900,
          fontSize: 40,
          letterSpacing: '0.12em',
          color: THEMES.light.accent,
        }}
      >
        SLOVO
      </div>
      <div
        style={{
          marginTop: 22,
          fontFamily: FAMILIES.word,
          fontWeight: 900,
          fontSize: 62,
          lineHeight: 1.1,
          letterSpacing: '-0.02em',
          color: THEMES.light.ink,
          whiteSpace: 'pre-line',
        }}
      >
        {kicker}
      </div>
      {letters !== undefined && (
        <div style={{ display: 'flex', gap: size * gap, marginTop: 70, justifyContent: 'center' }}>
          {letters.map((letter, i) => (
            <Tile
              key={i}
              letter={letter.toUpperCase()}
              size={size}
              face={i === stress ? THEMES.light.ink : THEMES.light.accent}
              edge={i === stress ? '#1a0f0c' : THEMES.light.accentEdge}
              ink={THEMES.light.background}
            />
          ))}
        </div>
      )}
      {list !== undefined && (
        <div
          style={{
            marginTop: 50,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '18px 30px',
            fontFamily: FAMILIES.word,
            fontWeight: 900,
            fontSize: 54,
            color: THEMES.light.ink,
          }}
        >
          {list.map((item, i) => (
            <div key={i} style={{ color: i % 2 === 0 ? THEMES.light.ink : THEMES.light.accent }}>
              {item}
            </div>
          ))}
        </div>
      )}
      {lines !== undefined && (
        <div
          style={{
            marginTop: 56,
            fontFamily: FAMILIES.ui,
            fontWeight: 600,
            fontSize: 48,
            lineHeight: 1.25,
            color: THEMES.light.ink,
            whiteSpace: 'pre-line',
            textAlign: letters !== undefined ? 'center' : 'left',
          }}
        >
          {lines.join('\n')}
        </div>
      )}
      {small !== undefined && (
        <div
          style={{
            marginTop: 28,
            fontFamily: FAMILIES.ui,
            fontWeight: 500,
            fontSize: 34,
            lineHeight: 1.3,
            color: THEMES.light.muted,
            whiteSpace: 'pre-line',
            textAlign: letters !== undefined ? 'center' : 'left',
          }}
        >
          {small.join('\n')}
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          left: 80,
          right: 80,
          bottom: 60,
          fontFamily: FAMILIES.ui,
          fontWeight: 600,
          fontSize: 32,
          color: THEMES.light.ink,
        }}
      >
        {foot}
      </div>
    </AbsoluteFill>
  );
}
