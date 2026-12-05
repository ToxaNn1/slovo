import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { clamp, FAMILIES, pop, SFX, THEMES } from '@slovo/studio-scenes';

import { dailyEndCardLength, EndCardAt, endCardFrom } from '../EndCard';
import { tileSizeFor, useSafe } from '../safe';
import { Bed, Knock, Sfx } from '../sound';
import { Tile } from '../Tile';

/** One episode of «Вгадай значення»: the word, three meanings, one of them true. */
export type GuessEpisode = {
  /** The Entry's lemma, as in the live Edition. */
  lemma: string;
  /** Index of the letter that carries the Stress. */
  stress: number;
  options: readonly [string, string, string];
  /** 0, 1 or 2: which option is the Entry's meaning. */
  correct: 0 | 1 | 2;
  /** The Entry's meaning, shortened and not bent; one string per line. */
  meaning: readonly string[];
  /** A line from the Entry's own example, shortened; one string per line. */
  example: readonly string[];
};

/** Week 1 (live Edition, 28.11). The options and the lines are the Copywriter's draft in the plan. */
export const guessEpisodes: readonly GuessEpisode[] = [
  {
    lemma: 'опецьок',
    stress: 2,
    options: ['Крихта на столі', 'Товста незграбна дитина', 'Дрібна монета'],
    correct: 1,
    meaning: ['Товста, незграбна', 'дитина.'],
    example: ['«Онук ріс справжнім опецьком:', 'щоки круглі, ручки як пампушки.»'],
  },
  {
    lemma: 'лабардан',
    stress: 6,
    options: ['Гірський вітер', 'Тріска, просолена й провʼялена', 'Східний танець'],
    correct: 1,
    meaning: ['Тріска, просолена', 'й провʼялена, без кісток.'],
    example: ['«До столу подали лабардан', 'і печену картоплю.»'],
  },
];

/** The beats in frames at 30 fps, 12.5 s in all: the hook from frame 0, the answer at 5.5 s, a 1.5 s end card. */
const beats = {
  options: [30, 45, 60],
  /** «Твій варіант?» holds until the answer. */
  think: 80,
  /** The answer, 5.5 s in. */
  answer: 165,
  meaning: 175,
  example: 215,
  length: 375,
} as const;
const end = endCardFrom(beats.length, dailyEndCardLength);
export const guessLength = beats.length;
/** The frame the i-th tile knocks on: the tiles stand from frame 0 and only bounce. */
const knockAt = (i: number) => 2 + i * 4;
const letterOf = ['А', 'Б', 'В'] as const;

export function Guess({ episode = 0 }: { episode?: number }) {
  const item = guessEpisodes[episode] ?? guessEpisodes[0];
  if (item === undefined) return null;
  return (
    <AbsoluteFill style={{ background: THEMES.light.background }}>
      <Sequence durationInFrames={end} name="Guess">
        <Scene item={item} />
      </Sequence>
      <EndCardAt from={end} line="Який твій варіант?" />
      <Bed beatFrom={beats.options[0]} />
      {[...item.lemma].map((_, i) => (
        <Knock key={i} index={i} at={knockAt(i)} />
      ))}
      {beats.options.map((at) => (
        <Sfx key={at} src={SFX.pop} at={at} volume={0.4} />
      ))}
      <Sfx src={SFX.chord} at={beats.answer} volume={0.8} />
    </AbsoluteFill>
  );
}

function Scene({ item }: { item: GuessEpisode }) {
  const frame = useCurrentFrame();
  const { s, safe } = useSafe();
  const letters = [...item.lemma.toUpperCase()];
  const gap = 0.06;
  // The row's width is bound by the safe zone, so a long word gets tall tiles with big letters instead.
  const size = tileSizeFor(letters.length, safe.rowWidth, gap, 150 * s);
  const tall = Math.min(size * 1.45, 180 * s);
  const total = letters.length * size + (letters.length - 1) * size * gap;
  const grow = (start: number) =>
    interpolate(frame, [start, start + 10], [0, 1], { ...clamp, easing: pop });
  const fade = (start: number) => interpolate(frame, [start, start + 10], [0, 1], clamp);
  const answered = frame >= beats.answer;
  // Once the meaning comes, the wrong options fold away and the right one rises to make room for it.
  const fold = interpolate(frame, [beats.meaning, beats.meaning + 12], [0, 1], {
    ...clamp,
    easing: Easing.inOut(Easing.cubic),
  });
  const titleFont = 82 * s;
  const optionHeight = 184 * s;
  const optionGap = 20 * s;
  const meaningFont = 70 * s;
  const exampleFont = 56 * s;
  // The tallest the part under the tiles gets: three options and the prompt, or one option, the meaning and the example.
  const lower = Math.max(
    3 * (optionHeight + optionGap) + 130 * s,
    optionHeight + optionGap + (item.meaning.length + 1.5) * meaningFont * 1.18 + 24 * s +
      (item.example.length + 0.5) * exampleFont * 1.25,
  );
  const block = titleFont * 1.1 + 40 * s + tall + 12 * s + 56 * s + lower;
  const top = safe.top + Math.max(0, (safe.height - block) / 2);
  const tilesTop = top + titleFont * 1.1 + 40 * s;
  const optionTop = tilesTop + tall + 12 * s + 56 * s;
  const think =
    grow(beats.think) * interpolate(frame, [beats.answer - 6, beats.answer], [1, 0], clamp);
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: safe.left,
          width: safe.width,
          textAlign: 'center',
          top,
          fontFamily: FAMILIES.word,
          fontWeight: 900,
          fontSize: titleFont,
          lineHeight: 1.1,
          whiteSpace: 'nowrap',
          letterSpacing: '-0.02em',
          color: THEMES.light.ink,
          rotate: '-3deg',
        }}
      >
        Вгадай значення
      </div>
      <div
        style={{
          position: 'absolute',
          left: safe.centerX - total / 2,
          top: tilesTop,
          display: 'flex',
          gap: size * gap,
        }}
      >
        {letters.map((letter, i) => {
          const squash = interpolate(
            frame,
            [knockAt(i), knockAt(i) + 3, knockAt(i) + 8],
            [1, 0.88, 1],
            clamp,
          );
          const hit = answered && i === item.stress;
          return (
            <div key={i} style={{ scale: `1 ${squash}`, transformOrigin: 'center bottom' }}>
              <Tile
                letter={letter}
                size={size}
                height={tall}
                face={hit ? THEMES.light.ink : THEMES.light.accent}
                edge={hit ? '#1a0f0c' : THEMES.light.accentEdge}
                ink={THEMES.light.background}
              />
            </div>
          );
        })}
      </div>
      <div
        style={{
          position: 'absolute',
          left: safe.left,
          width: safe.width,
          top: optionTop,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        {item.options.map((option, i) => {
          const appear = grow(beats.options[i] ?? 0);
          const isRight = i === item.correct;
          const dim = answered && !isRight ? 0.28 * (1 - fold) : 1;
          const keep = isRight ? 1 : 1 - fold;
          return (
            <div
              key={option}
              style={{
                width: safe.width - 20 * s,
                height: optionHeight * keep,
                marginBottom: optionGap * keep,
                boxSizing: 'border-box',
                borderRadius: 30 * s,
                border: `${6 * s}px solid ${THEMES.light.ink}`,
                background: answered && isRight ? THEMES.light.accent : 'transparent',
                color: answered && isRight ? THEMES.light.background : THEMES.light.ink,
                display: 'flex',
                alignItems: 'center',
                gap: 26 * s,
                padding: `0 ${30 * s}px`,
                overflow: 'hidden',
                fontFamily: FAMILIES.ui,
                fontWeight: 600,
                fontSize: 64 * s,
                lineHeight: 1.08,
                scale: String(appear),
                opacity: appear > 0 && keep > 0 ? dim : 0,
              }}
            >
              <span style={{ fontFamily: FAMILIES.word, fontWeight: 900, fontSize: 88 * s }}>
                {letterOf[i]}
              </span>
              <span>{option}</span>
            </div>
          );
        })}
        <div style={{ position: 'relative', width: '100%', textAlign: 'center' }}>
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 24 * s,
              fontFamily: FAMILIES.ui,
              fontWeight: 600,
              fontSize: 96 * s,
              lineHeight: 1.1,
              color: THEMES.light.ink,
              scale: String(think),
              opacity: think > 0 ? 1 : 0,
            }}
          >
            Твій варіант?
          </div>
          <div
            style={{
              marginTop: 10 * s,
              whiteSpace: 'pre-line',
              fontFamily: FAMILIES.ui,
              fontWeight: 600,
              fontSize: meaningFont,
              lineHeight: 1.18,
              color: THEMES.light.ink,
              opacity: fade(beats.meaning),
              translate: `0px ${(1 - fade(beats.meaning)) * 16 * s}px`,
            }}
          >
            {`Правильно: ${letterOf[item.correct]}\n${item.meaning.join('\n')}`}
          </div>
          <div
            style={{
              marginTop: 24 * s,
              whiteSpace: 'pre-line',
              fontFamily: FAMILIES.ui,
              fontWeight: 500,
              fontSize: exampleFont,
              lineHeight: 1.25,
              color: THEMES.light.muted,
              opacity: fade(beats.example),
            }}
          >
            {item.example.join('\n')}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
}
