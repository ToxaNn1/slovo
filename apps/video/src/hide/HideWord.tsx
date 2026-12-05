import { clamp, FAMILIES, pop, Rupor, SFX, THEMES } from '@slovo/studio-scenes';
import {
  AbsoluteFill,
  Freeze,
  interpolate,
  OffthreadVideo,
  Sequence,
  useCurrentFrame,
} from 'remotion';

import { EndCardAt, endCardLength } from '../EndCard';
import { Bed, Horn, Knock, levels, Sfx } from '../sound';
import { Tile } from '../Tile';
import source from './drymba-source.mp4';

/**
 * «Сховай слово», level 5: the owner's recording of the game (a floor plan,
 * Рупор walks from room to room and every room he enters drops out) cut for
 * 9:16. The countdown is gone, the walk runs faster, the rules are said on the
 * first frame, and the word is revealed with its Stress, then explained.
 */

const fps = 30;
const sec = (s: number) => Math.round(s * fps);

/** The source clip's moments, in seconds of the source. */
const src = {
  clean: 4.6, // the countdown and «Поїхали» are gone
  slowFrom: 18.2,
  ffFrom: 23.0, // the last room is out; Рупор only wanders before the zoom
  zoomFrom: 28.4,
  zoomTo: 30.4, // the zoom ends on cream
};

/** The rooms in the order Рупор knocks them out, with the source second each number vanishes. */
const outs = [
  { room: 1, at: 5.6 },
  { room: 9, at: 7.2 },
  { room: 2, at: 10.0 },
  { room: 3, at: 13.1 },
  { room: 5, at: 15.1 },
  { room: 7, at: 18.8 },
  { room: 6, at: 22.7 },
] as const;
const winners = '4 і 8';

/** The output timeline, in frames. */
const intro = sec(2.6);
const fast = { from: intro, rate: 2, length: sec((src.slowFrom - src.clean) / 2) };
const slow = { from: fast.from + fast.length, rate: 1.25, length: sec((src.ffFrom - src.slowFrom) / 1.25) };
const ff = { from: slow.from + slow.length, rate: 4, length: sec((src.zoomFrom - src.ffFrom) / 4) };
const zoom = { from: ff.from + ff.length, length: sec(src.zoomTo - src.zoomFrom) };
const reveal = { from: zoom.from + zoom.length, length: sec(3.2) };
const card = { from: reveal.from + reveal.length, length: sec(6) };
const endFrom = card.from + card.length;

export const hideWordLength = endFrom + endCardLength;

/** The output frame a source second lands on (only inside the fast and slow parts). */
function outFrame(sourceSecond: number): number {
  if (sourceSecond < src.slowFrom) return fast.from + Math.round(((sourceSecond - src.clean) * fps) / fast.rate);
  return slow.from + Math.round(((sourceSecond - src.slowFrom) * fps) / slow.rate);
}
const outsAt = outs.map((out) => ({ ...out, frame: outFrame(out.at) }));

const word = {
  letters: ['д', 'р', 'и', 'м', 'б', 'а'],
  stress: 2,
  shown: 'дри́мба',
  grammar: 'ім., ж. р.',
  topic: 'Мистецтво і культура',
  meaning: 'Народний інструмент: металева підківка з язичком, яку притискають до зубів.',
  example: 'Гуцул притиснув дримбу до зубів, і над полониною задзвеніла тиха мелодія.',
};

/** The plan sits in the 9:16 safe zone, 880 wide (source 800×848). */
const plan = { left: 60, top: 470, width: 880, height: 933 };

function Clip({ from, rate }: { from: number; rate: number }) {
  return (
    <OffthreadVideo src={source} trimBefore={sec(from)} playbackRate={rate} muted style={{ width: '100%', height: '100%' }} />
  );
}

function Game() {
  const frame = useCurrentFrame();
  const left = 9 - outsAt.filter((out) => frame >= out.frame).length;
  const lastOut = outsAt.filter((out) => frame >= out.frame).at(-1);
  const bump = lastOut === undefined ? 0 : interpolate(frame, [lastOut.frame, lastOut.frame + 8], [1, 0], clamp);
  const hook = interpolate(frame, [0, 8], [0, 1], { ...clamp, easing: pop });
  const status =
    frame >= zoom.from - 4
      ? `Вціліли ${winners}!`
      : left === 2
        ? `Лишились ${winners}`
        : `Лишилось кімнат: ${left}`;
  return (
    <AbsoluteFill style={{ background: THEMES.dark.background }}>
      <div
        style={{
          position: 'absolute',
          left: 60,
          right: 140,
          top: 240,
          transform: `scale(${0.9 + 0.1 * hook})`,
          transformOrigin: 'left top',
          opacity: hook,
        }}
      >
        <div style={{ fontFamily: FAMILIES.word, fontWeight: 900, fontSize: 64, lineHeight: 1.05, color: THEMES.dark.ink }}>
          Обери кімнату <span style={{ color: THEMES.dark.accent }}>1–9</span>
        </div>
        <div style={{ marginTop: 14, fontFamily: FAMILIES.ui, fontWeight: 600, fontSize: 34, lineHeight: 1.25, color: THEMES.dark.muted }}>
          Куди зайде Рупор — та вибуває. Хто вціліє, дізнається таємне слово.
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          ...plan,
          borderRadius: 36,
          overflow: 'hidden',
          boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
        }}
      >
        <Sequence durationInFrames={intro} layout="none">
          <Freeze frame={0}>
            <Clip from={src.clean} rate={1} />
          </Freeze>
        </Sequence>
        <Sequence from={fast.from} durationInFrames={fast.length} layout="none">
          <Clip from={src.clean} rate={fast.rate} />
        </Sequence>
        <Sequence from={slow.from} durationInFrames={slow.length} layout="none">
          <Clip from={src.slowFrom} rate={slow.rate} />
        </Sequence>
        <Sequence from={ff.from} durationInFrames={ff.length} layout="none">
          <Clip from={src.ffFrom} rate={ff.rate} />
        </Sequence>
        <Sequence from={zoom.from} durationInFrames={zoom.length} layout="none">
          <Clip from={src.zoomFrom} rate={1} />
        </Sequence>
      </div>

      {frame >= fast.from && (
        <div
          style={{
            position: 'absolute',
            left: 60,
            right: 140,
            top: plan.top + plan.height + 30,
            fontFamily: FAMILIES.word,
            fontWeight: 900,
            fontSize: 46,
            color: left === 2 ? THEMES.dark.accent : THEMES.dark.ink,
            transform: `scale(${1 + 0.12 * bump})`,
            transformOrigin: 'left center',
          }}
        >
          {status}
        </div>
      )}
    </AbsoluteFill>
  );
}

function Reveal() {
  const frame = useCurrentFrame();
  const at = (start: number) => interpolate(frame, [start, start + 9], [0, 1], { ...clamp, easing: pop });
  const size = 132;
  return (
    <AbsoluteFill style={{ background: THEMES.light.background, alignItems: 'center' }}>
      <div style={{ marginTop: 360, fontFamily: FAMILIES.word, fontWeight: 900, fontSize: 72, color: THEMES.light.accent, opacity: at(0) }}>
        Вітаємо, {winners}!
      </div>
      <div style={{ marginTop: 24, fontFamily: FAMILIES.ui, fontWeight: 600, fontSize: 40, color: THEMES.light.tagline, opacity: at(6) }}>
        Таємне слово було
      </div>
      <div style={{ display: 'flex', gap: 12, marginTop: 60 }}>
        {word.letters.map((letter, i) => (
          <Tile
            key={i}
            letter={letter.toUpperCase()}
            size={size}
            face={i === word.stress ? THEMES.light.ink : THEMES.light.accent}
            edge={i === word.stress ? '#1a0f0c' : THEMES.light.accentEdge}
            ink={THEMES.light.background}
            style={{ transform: `translateY(${(1 - at(14 + i * 4)) * -80}px)`, opacity: at(14 + i * 4) }}
          />
        ))}
      </div>
      <div style={{ marginTop: 40, fontFamily: FAMILIES.ui, fontWeight: 600, fontSize: 38, color: THEMES.light.muted, opacity: at(44) }}>
        наголос на «и»: {word.shown}
      </div>
      <div style={{ position: 'absolute', top: 930, transform: `scale(${at(4)})` }}>
        <Rupor mood="celebrates" width={440} />
      </div>
    </AbsoluteFill>
  );
}

function WordCard() {
  const frame = useCurrentFrame();
  const at = (start: number) => interpolate(frame, [start, start + 10], [0, 1], { ...clamp, easing: pop });
  const ask = sec(3);
  return (
    <AbsoluteFill style={{ background: THEMES.light.accent, padding: '240px 140px 0 60px', boxSizing: 'border-box' }}>
      <div style={{ fontFamily: FAMILIES.ui, fontWeight: 600, fontSize: 30, letterSpacing: '0.12em', color: THEMES.light.ink, textTransform: 'uppercase', opacity: at(0) }}>
        {word.topic}
      </div>
      <div style={{ marginTop: 10, fontFamily: FAMILIES.word, fontWeight: 900, fontSize: 150, lineHeight: 1.05, color: THEMES.light.ink, opacity: at(2) }}>
        {word.shown}
      </div>
      <div style={{ fontFamily: FAMILIES.ui, fontWeight: 500, fontSize: 32, color: THEMES.light.ink, opacity: at(4) }}>{word.grammar}</div>
      <div style={{ marginTop: 40, fontFamily: FAMILIES.ui, fontWeight: 600, fontSize: 46, lineHeight: 1.3, color: THEMES.light.background, opacity: at(8) }}>
        {word.meaning}
      </div>
      <div style={{ marginTop: 40, borderLeft: `8px solid ${THEMES.light.ink}`, paddingLeft: 28, opacity: at(16) }}>
        <div style={{ fontFamily: FAMILIES.ui, fontWeight: 600, fontSize: 30, color: THEMES.light.ink }}>Приклад</div>
        <div style={{ marginTop: 8, fontFamily: FAMILIES.ui, fontWeight: 500, fontSize: 38, lineHeight: 1.35, color: THEMES.light.ink }}>
          {word.example}
        </div>
      </div>
      <div
        style={{
          position: 'absolute',
          left: 60,
          right: 140,
          top: 1270,
          padding: '28px 34px',
          borderRadius: 28,
          background: THEMES.light.background,
          fontFamily: FAMILIES.word,
          fontWeight: 900,
          fontSize: 44,
          lineHeight: 1.2,
          color: THEMES.light.ink,
          transform: `scale(${at(ask)})`,
          transformOrigin: 'left center',
        }}
      >
        А ти знав це слово?
        <span style={{ display: 'block', marginTop: 6, fontFamily: FAMILIES.ui, fontWeight: 600, fontSize: 34, color: THEMES.light.muted }}>Пиши в коментарях 👇</span>
      </div>
    </AbsoluteFill>
  );
}

export function HideWord() {
  return (
    <AbsoluteFill style={{ background: THEMES.dark.background }}>
      <Sequence durationInFrames={reveal.from} name="Game">
        <Game />
      </Sequence>
      <Sequence from={reveal.from} durationInFrames={reveal.length} name="Reveal">
        <Reveal />
      </Sequence>
      <Sequence from={card.from} durationInFrames={card.length} name="Word card">
        <WordCard />
      </Sequence>
      <EndCardAt from={endFrom} line="Більше рідкісних слів — у SLOVO" />

      <Bed beatFrom={fast.from} volume={0.8} />
      <Sfx src={SFX.pop} at={4} volume={0.5} />
      {outsAt.map((out, i) => (
        <Sfx key={out.room} src={i === outsAt.length - 1 ? SFX.stamp : SFX.miss} at={out.frame} volume={0.6} />
      ))}
      <Sfx src={SFX.whoosh} at={ff.from} volume={0.4} />
      <Horn at={zoom.from + 10} />
      <Sfx src={SFX.chime} at={reveal.from + 2} volume={levels.endChime} />
      {word.letters.map((_, i) => (
        <Knock key={i} at={reveal.from + 14 + i * 4 + 6} index={i} />
      ))}
      <Sfx src={SFX.pluck} at={reveal.from + 44} volume={levels.stress} />
      <Sfx src={SFX.swish} at={card.from - 2} volume={levels.endSwish} />
      <Sfx src={SFX.pop} at={card.from + sec(3)} volume={0.5} />
    </AbsoluteFill>
  );
}
