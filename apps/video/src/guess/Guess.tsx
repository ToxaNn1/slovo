import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from 'remotion';

import { EndCardAt, endCardFrom } from '../EndCard';
import { light, uiFont, wordFont } from '../look';
import { tileSizeFor, useSafe } from '../safe';
import { Bed, Knock, Sfx, sfx } from '../sound';
import { clamp, pop } from '../shared/motion';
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

const beats = {
  title: 4,
  options: [96, 116, 136],
  /** «Твій варіант?» holds until the answer. */
  think: 160,
  /** The answer, 8 s in. */
  answer: 240,
  meaning: 256,
  example: 312,
  length: 600,
} as const;
const end = endCardFrom(beats.length);
export const guessLength = beats.length;
const landAt = (i: number) => 14 + i * 5;
const letterOf = ['А', 'Б', 'В'] as const;

export function Guess({ episode = 0 }: { episode?: number }) {
  const item = guessEpisodes[episode] ?? guessEpisodes[0];
  if (item === undefined) return null;
  return (
    <AbsoluteFill style={{ background: light.background }}>
      <Sequence durationInFrames={end} name="Guess">
        <Scene item={item} />
      </Sequence>
      <EndCardAt from={end} line="Який твій варіант?" />
      <Bed beatFrom={beats.options[0]} />
      <Sfx src={sfx.pop} at={beats.title} volume={0.5} />
      {[...item.lemma].map((_, i) => (
        <Knock key={i} index={i} at={landAt(i)} />
      ))}
      {beats.options.map((at) => (
        <Sfx key={at} src={sfx.pop} at={at} volume={0.4} />
      ))}
      <Sfx src={sfx.chord} at={beats.answer} volume={0.8} />
    </AbsoluteFill>
  );
}

function Scene({ item }: { item: GuessEpisode }) {
  const frame = useCurrentFrame();
  const { s, safe } = useSafe();
  const letters = [...item.lemma.toUpperCase()];
  const gap = 0.08;
  const size = Math.min(tileSizeFor(letters.length, safe.rowWidth, gap), 124 * s);
  const total = letters.length * size + (letters.length - 1) * size * gap;
  const grow = (start: number) =>
    interpolate(frame, [start, start + 10], [0, 1], { ...clamp, easing: pop });
  const fade = (start: number) => interpolate(frame, [start, start + 10], [0, 1], clamp);
  const answered = frame >= beats.answer;
  const column = {
    position: 'absolute',
    left: safe.left,
    width: safe.width,
    textAlign: 'center',
  } as const;
  const optionTop = safe.top + 380 * s;
  const optionHeight = 128 * s;
  const optionStep = optionHeight + 22 * s;
  const below = optionTop + 3 * optionStep + 10 * s;
  const think =
    grow(beats.think) * interpolate(frame, [beats.answer - 6, beats.answer], [1, 0], clamp);
  return (
    <AbsoluteFill>
      <div
        style={{
          ...column,
          top: safe.top + 10 * s,
          fontFamily: wordFont,
          fontWeight: 900,
          fontSize: 66 * s,
          lineHeight: 1.1,
          whiteSpace: 'nowrap',
          letterSpacing: '-0.02em',
          color: light.ink,
          rotate: '-3deg',
          scale: String(grow(beats.title)),
        }}
      >
        Вгадай значення
      </div>
      <div
        style={{
          position: 'absolute',
          left: safe.centerX - total / 2,
          top: safe.top + 150 * s,
          display: 'flex',
          gap: size * gap,
        }}
      >
        {letters.map((letter, i) => {
          const land = interpolate(frame, [landAt(i) - 8, landAt(i)], [0, 1], {
            ...clamp,
            easing: pop,
          });
          const hit = answered && i === item.stress;
          return (
            <div
              key={i}
              style={{ translate: `0px ${(1 - land) * -500 * s}px`, opacity: land > 0 ? 1 : 0 }}
            >
              <Tile
                letter={letter}
                size={size}
                face={hit ? light.ink : light.accent}
                edge={hit ? '#1a0f0c' : light.accentEdge}
                ink={light.background}
              />
            </div>
          );
        })}
      </div>
      {item.options.map((option, i) => {
        const appear = grow(beats.options[i] ?? 0);
        const isRight = i === item.correct;
        const dim = answered && !isRight ? 0.28 : 1;
        return (
          <div
            key={option}
            style={{
              position: 'absolute',
              left: safe.left + 10 * s,
              width: safe.width - 20 * s,
              top: optionTop + i * optionStep,
              height: optionHeight,
              boxSizing: 'border-box',
              borderRadius: 28 * s,
              border: `${6 * s}px solid ${light.ink}`,
              background: answered && isRight ? light.accent : 'transparent',
              color: answered && isRight ? light.background : light.ink,
              display: 'flex',
              alignItems: 'center',
              gap: 24 * s,
              padding: `0 ${28 * s}px`,
              fontFamily: uiFont,
              fontWeight: 600,
              fontSize: 40 * s,
              lineHeight: 1.1,
              scale: String(appear),
              opacity: appear > 0 ? dim : 0,
            }}
          >
            <span style={{ fontFamily: wordFont, fontWeight: 900, fontSize: 56 * s }}>
              {letterOf[i]}
            </span>
            <span>{option}</span>
          </div>
        );
      })}
      <div
        style={{
          ...column,
          top: below,
          fontFamily: uiFont,
          fontWeight: 600,
          fontSize: 64 * s,
          color: light.ink,
          scale: String(think),
          opacity: think > 0 ? 1 : 0,
        }}
      >
        Твій варіант?
      </div>
      <div
        style={{
          ...column,
          top: below,
          whiteSpace: 'pre-line',
          fontFamily: uiFont,
          fontWeight: 600,
          fontSize: 48 * s,
          lineHeight: 1.2,
          color: light.ink,
          opacity: fade(beats.meaning),
          translate: `0px ${(1 - fade(beats.meaning)) * 16 * s}px`,
        }}
      >
        {`Правильно: ${letterOf[item.correct]}\n${item.meaning.join('\n')}`}
      </div>
      <div
        style={{
          ...column,
          top: below + 230 * s,
          whiteSpace: 'pre-line',
          fontFamily: uiFont,
          fontWeight: 500,
          fontSize: 34 * s,
          lineHeight: 1.25,
          color: light.muted,
          opacity: fade(beats.example),
        }}
      >
        {item.example.join('\n')}
      </div>
    </AbsoluteFill>
  );
}
