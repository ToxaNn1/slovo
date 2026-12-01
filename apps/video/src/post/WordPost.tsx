import type { ReactNode } from 'react';
import { AbsoluteFill } from 'remotion';

import { light, uiFont, wordFont } from '../look';

/** One word slide: the Stress is the index of the red letter. */
export type PostWord = {
  word: string;
  stress: number;
  /** Part of speech and gender, e.g. «іменник, чоловічий рід». */
  pos: string;
  meaning: string;
  example: string;
  /** The example's author; left out when the source has none. */
  author?: string;
};

export type WordPostProps =
  | { slide: 'cover'; title: string }
  | {
      slide: 'word';
      entry: PostWord;
      /** The band text, e.g. «Слово дня» or «Слово 1 / 3». */
      band: string;
      /** The longest word of the carousel: every slide takes its size, so the word never jumps. */
      fitTo?: string;
    }
  | { slide: 'end'; slogan: string; date: string };

const pad = 78;
const width = 1080 - pad * 2;

/** The font size that fits `text` in one line of `avail` px, Unbounded ExtraBold ≈ 0.78 em a letter. */
function fit(text: string, avail: number, max: number): number {
  return Math.floor(Math.min(max, (avail / (text.length * 0.78)) * 0.97));
}

/** The red wedge band over a cream slide, its label at the wide end. */
function Band({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        top: pad,
        left: 0,
        width: 750,
        height: 162,
        background: light.accent,
        clipPath: 'polygon(0 30%, 100% 0, 100% 100%, 0 70%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        paddingRight: 48,
        boxSizing: 'border-box',
        fontFamily: uiFont,
        fontWeight: 600,
        fontSize: 33,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        color: light.ink,
      }}
    >
      {children}
    </div>
  );
}

/** The black wedge across a red slide. */
function Wedge({ top, height, children }: { top: number; height: number; children: ReactNode }) {
  return (
    <div
      style={{
        position: 'absolute',
        top,
        left: 0,
        right: 0,
        height,
        background: light.ink,
        clipPath: 'polygon(0 36%, 100% 0, 100% 100%, 0 64%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        padding: `0 ${pad}px`,
        boxSizing: 'border-box',
      }}
    >
      {children}
    </div>
  );
}

/** Red slides carry the SLOVO mark bottom left; cream word slides carry nothing. */
function Mark() {
  return (
    <div
      style={{
        position: 'absolute',
        left: pad,
        bottom: 72,
        fontFamily: wordFont,
        fontWeight: 800,
        fontSize: 33,
        color: light.ink,
      }}
    >
      SLOVO
    </div>
  );
}

/**
 * The main post design for our words (owner, 01.12.2026): a 1080×1350 carousel
 * of a red cover, cream word slides and a red end slide. A big red wedge only
 * where the scroll must stop; one red letter marks the Stress.
 */
export function WordPost(props: WordPostProps) {
  if (props.slide === 'cover') {
    return (
      <AbsoluteFill style={{ background: light.accent }}>
        <div
          style={{
            position: 'absolute',
            top: pad,
            left: pad,
            right: pad,
            fontFamily: wordFont,
            fontWeight: 800,
            fontSize: 108,
            lineHeight: 1.05,
            letterSpacing: '-0.02em',
            color: light.ink,
          }}
        >
          {props.title}
        </div>
        <Wedge top={760} height={360}>
          <span style={{ fontFamily: wordFont, fontWeight: 800, fontSize: 110, color: light.background }}>
            →
          </span>
        </Wedge>
        <Mark />
      </AbsoluteFill>
    );
  }

  if (props.slide === 'end') {
    return (
      <AbsoluteFill style={{ background: light.accent }}>
        <Wedge top={400} height={420}>
          <span
            style={{
              fontFamily: wordFont,
              fontWeight: 800,
              fontSize: fit(props.slogan, width - 54, 130),
              letterSpacing: '-0.03em',
              color: light.background,
              whiteSpace: 'nowrap',
            }}
          >
            {props.slogan}
          </span>
        </Wedge>
        <div
          style={{
            position: 'absolute',
            top: 900,
            left: pad,
            fontFamily: uiFont,
            fontWeight: 600,
            fontSize: 48,
            color: light.ink,
          }}
        >
          App Store · {props.date}
        </div>
        <Mark />
      </AbsoluteFill>
    );
  }

  const { entry, band, fitTo } = props;
  const letters = [...entry.word];
  const size = fit(fitTo ?? entry.word, width, 160);
  return (
    <AbsoluteFill style={{ background: light.background, color: light.ink }}>
      <Band>{band}</Band>
      <div style={{ position: 'absolute', top: 430, left: pad, right: pad }}>
        <div
          style={{
            fontFamily: wordFont,
            fontWeight: 800,
            fontSize: size,
            letterSpacing: '-0.03em',
            lineHeight: 1.1,
            whiteSpace: 'nowrap',
          }}
        >
          {letters.slice(0, entry.stress).join('')}
          <span style={{ color: light.accent }}>{letters[entry.stress]}</span>
          {letters.slice(entry.stress + 1).join('')}
        </div>
        <div
          style={{
            marginTop: 48,
            fontFamily: uiFont,
            fontWeight: 600,
            fontSize: 33,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: light.muted,
          }}
        >
          {entry.pos}
        </div>
        <div style={{ marginTop: 24, fontFamily: uiFont, fontWeight: 500, fontSize: 51, lineHeight: 1.35 }}>
          {entry.meaning}
        </div>
        <div
          style={{
            marginTop: 30,
            fontFamily: uiFont,
            fontWeight: 500,
            fontSize: 39,
            lineHeight: 1.45,
            color: light.muted,
          }}
        >
          {entry.example}
          {entry.author === undefined ? null : (
            <div style={{ marginTop: 8, fontSize: 31 }}>{entry.author}</div>
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
}
