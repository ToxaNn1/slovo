import { AbsoluteFill, Img, interpolate, Sequence, useCurrentFrame } from 'remotion';
import { clamp, FAMILIES, pop, Rupor, SFX, THEMES } from '@slovo/studio-scenes';

import { EndCardAt, endCardFrom } from '../EndCard';
import { useSafe } from '../safe';
import { Bed, Sfx } from '../sound';
import { Tile } from '../Tile';
import shotDay from './shots/02.png';
import shotStress from './shots/04.png';
import shotSets from './shots/06.png';

const brandRed = THEMES.light.accent;
const ink = THEMES.light.ink;

const big = {
  fontFamily: FAMILIES.word,
  fontWeight: 900,
  letterSpacing: '-0.02em',
  color: ink,
  lineHeight: 1.08,
} as const;
const body = { fontFamily: FAMILIES.ui, fontWeight: 600, color: ink, lineHeight: 1.25 } as const;

function Brand() {
  return (
    <div
      style={{
        fontFamily: FAMILIES.word,
        fontWeight: 900,
        fontSize: 40,
        letterSpacing: '0.12em',
        color: brandRed,
      }}
    >
      SLOVO
    </div>
  );
}

function Dots({ n }: { n: number }) {
  return (
    <div style={{ position: 'absolute', left: 80, bottom: 56, display: 'flex', gap: 14 }}>
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div
          key={i}
          style={{
            width: i === n ? 44 : 14,
            height: 14,
            borderRadius: 7,
            background: i === n ? brandRed : '#d8cfc4',
          }}
        />
      ))}
    </div>
  );
}

const rubrics: readonly [string, string][] = [
  ['Слово дня', 'рідкісне слово, значення, приклад'],
  ['Вгадай значення', 'три варіанти, одна правда'],
  ['Де наголос?', 'перевір себе'],
  ['Слова тижня', 'усі сім разом'],
];

/** One slide of the intro carousel, 1080×1350: brand look of the day-0 card, no word of the week. */
export function IntroSlide({ slide }: { slide: number }) {
  const red = slide === 6;
  return (
    <AbsoluteFill
      style={{
        background: red ? brandRed : THEMES.light.background,
        padding: '70px 80px',
        boxSizing: 'border-box',
      }}
    >
      {slide === 1 && (
        <>
          <Brand />
          <div style={{ ...big, fontSize: 150, marginTop: 160 }}>
            Привіт,
            <br />
            це <span style={{ color: brandRed }}>SLOVO</span>
          </div>
          <div style={{ ...body, fontSize: 46, marginTop: 50 }}>Гортай: розкажемо, хто ми.</div>
          <div style={{ position: 'absolute', right: 70, bottom: 110 }}>
            <Rupor mood="happy" width={340} />
          </div>
        </>
      )}
      {slide === 2 && (
        <>
          <Brand />
          <div style={{ ...big, fontSize: 54, marginTop: 24, color: brandRed }}>Хто ми</div>
          <div style={{ ...big, fontSize: 86, marginTop: 70 }}>
            Рідкісні українські слова,
            <br />
            <span style={{ color: brandRed }}>яких не вчили в школі.</span>
          </div>
          <div style={{ ...body, fontSize: 44, marginTop: 56, color: THEMES.light.muted }}>
            Українська, якою ти ще не говорив(-ла).
          </div>
        </>
      )}
      {slide === 3 && (
        <>
          <Brand />
          <div style={{ ...big, fontSize: 54, marginTop: 24, color: brandRed }}>Чим займаємось</div>
          <div style={{ ...big, fontSize: 100, marginTop: 70 }}>
            Щодня одне слово.
          </div>
          <div style={{ marginTop: 70, display: 'flex', flexDirection: 'column', gap: 26 }}>
            {['значення', 'наголос', 'приклад'].map((t, i) => (
              <div
                key={t}
                style={{
                  ...big,
                  fontSize: 64,
                  background: i === 1 ? ink : brandRed,
                  color: THEMES.light.background,
                  borderRadius: 24,
                  padding: '22px 44px',
                  alignSelf: 'flex-start',
                  boxShadow: `0 8px 0 ${i === 1 ? '#1a0f0c' : THEMES.light.accentEdge}`,
                }}
              >
                {t}
              </div>
            ))}
          </div>
        </>
      )}
      {slide === 4 && (
        <>
          <Brand />
          <div style={{ ...big, fontSize: 54, marginTop: 24, color: brandRed }}>
            Що буде в стрічці
          </div>
          <div style={{ display: 'flex', gap: 14, marginTop: 40 }}>
            {[...'СЛОВО'].map((l, i) => (
              <Tile
                key={i}
                letter={l}
                size={100}
                face={i === 1 ? ink : brandRed}
                edge={i === 1 ? '#1a0f0c' : THEMES.light.accentEdge}
                ink={THEMES.light.background}
              />
            ))}
          </div>
          <div style={{ marginTop: 56, display: 'flex', flexDirection: 'column', gap: 30 }}>
            {rubrics.map(([name, line]) => (
              <div key={name}>
                <div style={{ ...big, fontSize: 56 }}>{name}</div>
                <div style={{ ...body, fontSize: 36, color: THEMES.light.muted, marginTop: 6 }}>
                  {line}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {slide === 5 && (
        <>
          <Brand />
          <div style={{ ...big, fontSize: 54, marginTop: 24, color: brandRed }}>Застосунок</div>
          <div style={{ ...big, fontSize: 70, marginTop: 24 }}>Скоро в App Store</div>
          <div style={{ display: 'flex', gap: 24, marginTop: 50, justifyContent: 'center' }}>
            {[shotDay, shotStress, shotSets].map((src, i) => (
              <Img
                key={i}
                src={src}
                style={{
                  width: 290,
                  borderRadius: 30,
                  boxShadow: '0 10px 0 rgba(20,12,10,0.25)',
                  marginTop: i === 1 ? 40 : 0,
                }}
              />
            ))}
          </div>
        </>
      )}
      {slide === 6 && (
        <>
          <div
            style={{
              fontFamily: FAMILIES.word,
              fontWeight: 900,
              fontSize: 40,
              letterSpacing: '0.12em',
              color: ink,
            }}
          >
            SLOVO
          </div>
          <div style={{ ...big, fontSize: 130, marginTop: 140, color: THEMES.light.background }}>
            Підпишись.
          </div>
          <div style={{ ...big, fontSize: 70, marginTop: 40 }}>Перше слово завтра.</div>
          <div style={{ ...body, fontSize: 52, marginTop: 50 }}>slovoapp.org</div>
          <div style={{ ...body, fontSize: 52, marginTop: 14 }}>Тримай слово.</div>
          <div style={{ position: 'absolute', right: 70, bottom: 90 }}>
            <Rupor mood="happy" width={300} ground="red" />
          </div>
        </>
      )}
      {slide !== 6 && <Dots n={slide} />}
    </AbsoluteFill>
  );
}

/** The story: 9:16, 14 s, music and text, no voice. */
const storyBeats = { hello: 6, who: 100, what: 200, end: endCardFrom(420), length: 420 } as const;
export const introStoryLength = storyBeats.length;

export function IntroStory() {
  const frame = useCurrentFrame();
  const { s, safe } = useSafe();
  const show = (from: number, to: number) =>
    interpolate(frame, [from, from + 10, to - 8, to], [0, 1, 1, 0], clamp);
  const grow = (from: number) =>
    interpolate(frame, [from, from + 12], [0, 1], { ...clamp, easing: pop });
  const col = {
    position: 'absolute',
    left: safe.left,
    width: safe.width,
    textAlign: 'center',
  } as const;
  return (
    <AbsoluteFill style={{ background: THEMES.light.background }}>
      <Sequence durationInFrames={storyBeats.end}>
        <div
          style={{
            ...col,
            top: safe.top + 300 * s,
            ...big,
            fontSize: 130 * s,
            opacity: show(storyBeats.hello, storyBeats.who),
            scale: String(grow(storyBeats.hello)),
          }}
        >
          Привіт,
          <br />
          це <span style={{ color: brandRed }}>SLOVO</span>
        </div>
        <div
          style={{
            ...col,
            top: safe.top + 260 * s,
            ...big,
            fontSize: 78 * s,
            opacity: show(storyBeats.who, storyBeats.what),
            scale: String(grow(storyBeats.who)),
          }}
        >
          Рідкісні українські слова,
          <br />
          <span style={{ color: brandRed }}>яких не вчили в школі</span>
        </div>
        <div
          style={{
            ...col,
            top: safe.top + 240 * s,
            ...big,
            fontSize: 92 * s,
            opacity: show(storyBeats.what, storyBeats.end + 8),
            scale: String(grow(storyBeats.what)),
          }}
        >
          Щодня одне слово
          <div style={{ ...body, fontSize: 52 * s, marginTop: 40 * s }}>
            значення, наголос, приклад
          </div>
        </div>
      </Sequence>
      <EndCardAt from={storyBeats.end} line="Перше слово завтра." />
      <Bed beatFrom={storyBeats.hello} />
      <Sfx src={SFX.pop} at={storyBeats.hello} volume={0.5} />
      <Sfx src={SFX.pop} at={storyBeats.who} volume={0.5} />
      <Sfx src={SFX.pop} at={storyBeats.what} volume={0.5} />
    </AbsoluteFill>
  );
}
