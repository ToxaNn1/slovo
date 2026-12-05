import { clamp, FAMILIES, pop, Rupor, SFX, THEMES } from '@slovo/studio-scenes';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  interpolateColors,
  Sequence,
  useCurrentFrame,
} from 'remotion';

import { dailyEndCardLength, EndCardAt } from '../EndCard';
import { tileSizeFor, useSafe } from '../safe';
import { Bed, Horn, Knock, Sfx, Voice } from '../sound';
import { Tile } from '../Tile';
/** Week 1, Wednesday 02.12: the Entry's lemma and Stress (live Edition, 28.11), not from snapshot.json. */
const word = { lemma: 'сухоребрий', stress: [5] };

/** The beats of «Де наголос?» in frames at 30 fps, 10.5 s in all: the question and the word from frame 0, the answer at 5.4 s, a 1.5 s end card. */
const beats = {
  /** The Stress mark appears over the word and waits. */
  markIn: 12,
  /** «Твій варіант?»: a second for the viewer's own guess before the first hit. */
  guess: 16,
  /** The mark hits the wrong vowels. */
  misses: [58, 88],
  /** Рупор bursts in from the left. */
  ruporIn: 108,
  /** Рупор shouts. The bed's beat starts here. */
  shout: 123,
  /** The mark slams onto the stressed vowel: two beats after the shout, clear of the horn. */
  slam: 153,
  /** The answer: «сухоре́брий», then «не су́хоребрий», then the meaning. */
  answer: 161,
  wrong: 169,
  define: 179,
  /** The end card: 1.5 s of it, after 3 s for the meaning. */
  end: 270,
  length: 270 + dailyEndCardLength,
} as const;

/** The tile the mark hits at each miss, then the stressed one. */
const missed = [1, 8] as const;
const stressed = word.stress[0] ?? 0;
const lemma = word.lemma;

/**
 * The texts as the video words them: the wrong Stress people say, and the
 * advert's own short meaning, not the Entry's dictionary one.
 */
const wrongStress = missed[0];
const meaning = 'Дуже худий,\nаж видно ребра.';

/** The frame the i-th tile knocks on: the tiles stand from frame 0 and only bounce. */
const knockAt = (i: number) => 2 + i * 4;

/** The cymbals' path (miss 1, stress 4, miss 6) stretched onto this word's own tiles. */
function remap(old: number): number {
  const from = [1, 4, 6];
  const to = [missed[0], stressed, missed[1]];
  for (let i = 0; i < 2; i++) {
    const a = from[i] ?? 0;
    const b = from[i + 1] ?? 0;
    if (old <= b) return (to[i] ?? 0) + ((old - a) / (b - a)) * ((to[i + 1] ?? 0) - (to[i] ?? 0));
  }
  return stressed;
}

/**
 * The mark's path over the row: frames, then the tile it is over (fractional
 * between tiles) and its lift above a tile's top in tile sizes (0 touches).
 */
const path = {
  frames: [12, 46, 52, 58, 65, 72, 80, 88, 95, 104, 128, 144, 149, 153, 159],
  over: [3, 3, 2, 1, 1, 2.2, 4.6, 6, 6, 5.4, 4.7, 4.3, 4, 4, 4].map(remap),
  lift: [-0.8, -0.8, -0.85, 0, -0.6, -0.8, -0.85, 0, -0.6, -0.8, -0.8, -0.8, -0.85, 0.04, -0.1],
};

/**
 * «Де наголос?»: one 10.5 s 9:16 video. ЦИМБАЛИ stands in red tiles from the first frame; the big
 * Stress mark waits a second over them («Твій варіант?»), hops like a
 * dulcimer hammer, hits И twice and misses, Рупор shouts, the mark slams
 * onto А; «сухоре́брий», «не су́хоребрий» and the meaning; the shared end card.
 * Everything stays in the 9:16 safe zone, Рупор in his band under the text.
 */
export function StressSukhorebryi() {
  return (
    <AbsoluteFill style={{ background: THEMES.light.background }}>
      <Sequence durationInFrames={beats.end} name="Where is the Stress">
        <Row />
        <Sequence from={beats.ruporIn} name="Рупор shouts">
          <Shouter />
        </Sequence>
      </Sequence>
      <EndCardAt from={beats.end} line="А як кажеш ти?" />
      <Bed beatFrom={beats.shout} />
      {[...lemma].map((_, i) => (
        <Knock key={i} index={i} at={knockAt(i)} />
      ))}
      <Sfx src={SFX.pop} at={beats.guess} volume={0.35} />
      {beats.misses.map((at) => (
        <Sfx key={at} src={SFX.miss} at={at} volume={0.45} />
      ))}
      <Sfx src={SFX.whoosh} at={beats.ruporIn - 2} volume={0.55} />
      <Horn at={beats.shout} />
      {/* The right Stress: louder than a miss, and after the horn has rung out. */}
      <Sfx src={SFX.chord} at={beats.slam} volume={0.8} />
      {/* «Рупор вимовляє слово»: «сухоре́брий» said aloud right after the chord's attack, as the answer appears. Nothing is recorded yet (SOUNDS.md). */}
      <Voice at={beats.slam + 12} />
    </AbsoluteFill>
  );
}

/** Рупор's width in layout units: he stands at the bottom of his band, the meaning right of him. */
const ruporSize = 360;

/** The question, the word in tiles, the hopping mark, the guess prompt and the answer; the meaning right of Рупор. */
function Row() {
  const frame = useCurrentFrame();
  const { s, safe } = useSafe();
  const letters = [...lemma.toUpperCase()];
  const gap = 0.06;
  // A little narrower than a row may be: the leaning mark over the last tile stays in the safe zone too.
  const size = tileSizeFor(letters.length, safe.rowWidth - 20 * s, gap, 150 * s);
  // The row's width is bound by the safe zone, so a long word gets tall tiles with big letters instead.
  const tall = Math.min(size * 1.4, 170 * s);
  const step = size * (1 + gap);
  const total = letters.length * size + (letters.length - 1) * size * gap;
  const titleFont = 100 * s;
  // As big as the safe width lets the whole word be: Unbounded is about 0.83 em a letter.
  const answerFont = Math.min(140 * s, (safe.width - 20 * s) / (0.83 * letters.length));
  const wrongFont = 80 * s;
  // Room over the tiles for the mark at its highest hover.
  const markRoom = size * 2.1 + 30 * s;
  const ruporHeight = (ruporSize * s * 112) / 150;
  const ruporTop = safe.rupor.bottom - ruporHeight - 6 * s;
  const block =
    titleFont * 1.1 + markRoom + tall + 40 * s + answerFont * 1.15 + 10 * s + wrongFont * 1.2;
  const titleTop = safe.top + Math.max(0, (ruporTop - 20 * s - safe.top - block) / 2);
  const top = titleTop + titleFont * 1.1 + markRoom;
  const under = top + tall + 40 * s;
  const guess =
    interpolate(frame, [beats.guess, beats.guess + 10], [0, 1], { ...clamp, easing: pop }) *
    interpolate(frame, [beats.shout, beats.shout + 6], [1, 0], clamp);
  const answer = interpolate(frame, [beats.answer, beats.answer + 10], [0, 1], {
    ...clamp,
    easing: pop,
  });
  const wrong = interpolate(frame, [beats.wrong, beats.wrong + 8], [0, 1], clamp);
  const define = interpolate(frame, [beats.define, beats.define + 10], [0, 1], clamp);
  const column = {
    position: 'absolute',
    left: safe.left,
    width: safe.width,
    textAlign: 'center',
  } as const;
  const besideRupor = safe.left + (ruporSize + 50) * s;
  return (
    <AbsoluteFill>
      <div
        style={{
          ...column,
          top: titleTop,
          fontFamily: FAMILIES.word,
          fontWeight: 900,
          fontSize: titleFont,
          lineHeight: 1.1,
          letterSpacing: '-0.02em',
          color: THEMES.light.ink,
          rotate: '-3deg',
        }}
      >
        Де наголос?
      </div>
      <div
        style={{
          position: 'absolute',
          left: safe.centerX - total / 2,
          top,
          display: 'flex',
          gap: size * gap,
        }}
      >
        {letters.map((letter, i) => (
          <LetterTile key={i} letter={letter} index={i} size={size} tall={tall} frame={frame} />
        ))}
        <Mark size={size} step={step} frame={frame} />
      </div>
      <div
        style={{
          ...column,
          top: under + 20 * s,
          fontFamily: FAMILIES.ui,
          fontWeight: 600,
          fontSize: 96 * s,
          lineHeight: 1.2,
          color: THEMES.light.ink,
          scale: String(guess),
          opacity: guess > 0 ? 1 : 0,
        }}
      >
        Твій варіант?
      </div>
      <div
        style={{
          ...column,
          top: under,
          fontFamily: FAMILIES.word,
          fontWeight: 900,
          fontSize: answerFont,
          lineHeight: 1.15,
          letterSpacing: '-0.01em',
          color: THEMES.light.ink,
          scale: String(answer),
          opacity: answer > 0 ? 1 : 0,
        }}
      >
        <Accented text={lemma} at={stressed} color={THEMES.light.accent} />
      </div>
      <div
        style={{
          ...column,
          top: under + answerFont * 1.15 + 10 * s,
          fontFamily: FAMILIES.ui,
          fontWeight: 600,
          fontSize: wrongFont,
          lineHeight: 1.2,
          color: THEMES.light.muted,
          opacity: wrong,
          translate: `0px ${(1 - wrong) * 16 * s}px`,
        }}
      >
        не <Accented text={lemma} at={wrongStress} color={THEMES.light.muted} />
      </div>
      <div
        style={{
          position: 'absolute',
          left: besideRupor,
          width: safe.right - besideRupor,
          top: ruporTop - 20 * s,
          height: ruporHeight + 26 * s,
          display: 'flex',
          alignItems: 'center',
          whiteSpace: 'pre-line',
          fontFamily: FAMILIES.ui,
          fontWeight: 600,
          fontSize: 56 * s,
          lineHeight: 1.18,
          color: THEMES.light.ink,
          opacity: define,
          translate: `0px ${(1 - define) * 16 * s}px`,
        }}
      >
        {meaning}
      </div>
    </AbsoluteFill>
  );
}

/**
 * A word with the Stress mark drawn over its letter `at`: the mark is ours,
 * not a combining acute, so it looks the same in both fonts.
 */
function Accented({ text, at, color }: { text: string; at: number; color: string }) {
  const letters = [...text];
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      {letters.slice(0, at).join('')}
      <span style={{ position: 'relative', display: 'inline-block', color }}>
        {letters[at]}
        <span
          style={{
            position: 'absolute',
            left: '50%',
            top: '-0.06em',
            width: '0.1em',
            height: '0.3em',
            marginLeft: '-0.02em',
            borderRadius: '0.05em',
            background: color,
            rotate: '35deg',
          }}
        />
      </span>
      {letters.slice(at + 1).join('')}
    </span>
  );
}

/** One tile: it lands, shakes and greys when the mark misses on it, turns ink when the mark hits it. */
function LetterTile({
  letter,
  index,
  size,
  tall,
  frame,
}: {
  letter: string;
  index: number;
  size: number;
  tall: number;
  frame: number;
}) {
  const { s } = useSafe();
  const missAt = beats.misses[missed.findIndex((tile) => tile === index)];
  const shakeFor = (since: number) =>
    since >= 0 && since < 14 ? Math.sin(since * 2.5) * 12 * s * (1 - since / 14) : 0;
  let face = THEMES.light.accent;
  let edge = THEMES.light.accentEdge;
  let shake = 0;
  let squash = interpolate(
    frame,
    [knockAt(index), knockAt(index) + 3, knockAt(index) + 8],
    [1, 0.88, 1],
    clamp,
  );
  if (missAt !== undefined) {
    const grey = interpolate(
      frame,
      [missAt, missAt + 3, missAt + 14, missAt + 22],
      [0, 1, 1, 0],
      clamp,
    );
    face = interpolateColors(grey, [0, 1], [THEMES.light.accent, THEMES.light.muted]);
    edge = interpolateColors(grey, [0, 1], [THEMES.light.accentEdge, THEMES.light.ink]);
    shake = shakeFor(frame - missAt);
    squash = interpolate(frame, [missAt, missAt + 2, missAt + 7], [1, 0.92, 1], clamp);
  }
  if (index === stressed && frame >= beats.slam) {
    face = THEMES.light.ink;
    edge = THEMES.dark.background;
    squash = interpolate(frame, [beats.slam, beats.slam + 3, beats.slam + 10], [1, 0.82, 1], clamp);
  }
  return (
    <div
      style={{
        translate: `${shake}px 0px`,
        scale: `1 ${squash}`,
        transformOrigin: 'center bottom',
      }}
    >
      <Tile letter={letter} size={size} height={tall} face={face} edge={edge} ink={THEMES.light.background} />
    </div>
  );
}

/**
 * The red Stress mark with an ink outline, big enough to follow on a phone:
 * it hops along `path` like a dulcimer hammer and rests over the stressed tile.
 */
function Mark({ size, step, frame }: { size: number; step: number; frame: number }) {
  const over = interpolate(frame, path.frames, path.over, {
    ...clamp,
    easing: Easing.inOut(Easing.sin),
  });
  const lift = interpolate(frame, path.frames, path.lift, {
    ...clamp,
    easing: Easing.inOut(Easing.quad),
  });
  const hovering = frame < 46 || (frame > 104 && frame < 144);
  const bob = hovering ? Math.sin(frame / 5) * 0.05 : 0;
  const swing = hovering ? Math.sin(frame / 6) * 10 : 0;
  const appear = interpolate(frame, [beats.markIn, beats.markIn + 8], [0, 1], {
    ...clamp,
    easing: pop,
  });
  const markWidth = size * 0.38;
  const markHeight = size * 1.08;
  return (
    <div
      style={{
        position: 'absolute',
        // The mark leans right, so its foot is left of its middle: shift it so the foot lands on the tile's middle.
        left: over * step + size / 2 - markWidth / 2 + markHeight * 0.12,
        top: -markHeight - size * 0.04 + (lift + bob) * size,
        width: markWidth,
        height: markHeight,
        boxSizing: 'border-box',
        borderRadius: markWidth / 2,
        background: THEMES.light.accent,
        border: `${size * 0.055}px solid ${THEMES.light.ink}`,
        rotate: `${35 + swing}deg`,
        scale: String(appear),
        opacity: appear > 0 ? 1 : 0,
      }}
    />
  );
}

/** Рупор bursts into his band, shouts up at the word, then is glad under the answer. */
function Shouter() {
  const frame = useCurrentFrame();
  const { s, safe } = useSafe();
  const shoutAt = beats.shout - beats.ruporIn;
  const enter = interpolate(frame, [0, shoutAt], [-700 * s, 0], { ...clamp, easing: pop });
  const shake = frame > shoutAt && frame < shoutAt + 24 ? Math.sin(frame * 2.2) * 8 * s : 0;
  const calm = frame >= beats.answer - beats.ruporIn;
  const ruporWidth = ruporSize * s;
  const ruporHeight = (ruporWidth * 112) / 150;
  const left = safe.left + 20 * s;
  const top = safe.rupor.bottom - ruporHeight - 6 * s;
  const mouth = { x: left + ruporWidth * 0.95, y: top + ruporWidth * 0.2 };
  return (
    <AbsoluteFill>
      {[0, 1, 2].map((ring) => {
        const t = interpolate(frame, [shoutAt + ring * 6, shoutAt + 30 + ring * 6], [0, 1], clamp);
        return (
          <div
            key={ring}
            style={{
              position: 'absolute',
              left: mouth.x - 60 * s,
              top: mouth.y - 60 * s,
              width: 120 * s,
              height: 120 * s,
              borderRadius: '50%',
              border: `${10 * s}px solid ${THEMES.light.accent}`,
              scale: String(1 + t * 8),
              opacity: t === 0 ? 0 : 1 - t,
            }}
          />
        );
      })}
      <div
        style={{
          position: 'absolute',
          left,
          top,
          translate: `${enter + shake}px 0px`,
          rotate: calm ? `${-4 + Math.sin(frame / 8) * 3}deg` : '-14deg',
        }}
      >
        <Rupor mood={calm ? 'happy' : 'shouts'} width={ruporWidth} />
      </div>
    </AbsoluteFill>
  );
}

export const stressSukhorebryiLength = beats.length;
