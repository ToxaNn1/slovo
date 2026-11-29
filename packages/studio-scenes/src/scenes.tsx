import type { Scene } from '@slovo/contracts/studio';
import type { CSSProperties, ReactNode } from 'react';

import { BLANK, type Face, type Fit, fitRich, fitText, type RichFit, textWidth } from './fit';
import type { Box, Layout } from './layout';
import { FAMILIES, type Palette, PALETTES, RED } from './look';
import { cl, eBack, eOut, prog } from './motion';
import { type Mood, Rupor, ruporHeight } from './rupor';
import { answers, tileLetters } from './timeline';

/** What a scene is drawn from: its time `t` and length `d` in seconds, the size's layout and the palette. */
export interface SceneProps {
  readonly scene: Scene;
  readonly t: number;
  readonly d: number;
  readonly layout: Layout;
  readonly pal: Palette;
}

/** The types that set Рупор in his corner; the shout and the end card stage him in the middle. */
const cornered = (scene: Scene) =>
  scene.mascot !== '' && scene.type !== 'shout' && scene.type !== 'end';

/** Where a scene's text goes: beside Рупор's corner when he stands there, else the whole safe area. */
export const areaOf = (scene: Scene, layout: Layout): Box =>
  cornered(scene) ? layout.text : layout.safe;

const height = (box: Box) => box.bottom - box.top;
const width = (box: Box) => box.right - box.left;
const centre = (box: Box) => (box.left + box.right) / 2;

/** A layer over the whole frame, scaled and moved around one point. */
function Layer({
  children,
  opacity = 1,
  scale = 1,
  dy = 0,
  origin = [0, 0],
}: {
  children: ReactNode;
  opacity?: number;
  scale?: number;
  dy?: number;
  origin?: readonly [number, number];
}) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity: cl(opacity),
        transform: `translateY(${String(dy)}px) scale(${String(scale)})`,
        transformOrigin: `${String(origin[0])}px ${String(origin[1])}px`,
      }}
    >
      {children}
    </div>
  );
}

const faceStyle = (face: Face, weight: number, size: number): CSSProperties => ({
  fontFamily: FAMILIES[face],
  fontWeight: weight,
  fontSize: size,
});

/** A fitted block of lines, its top at `top`, centred on `x` (or starting there, left-aligned). */
function Lines({
  fit,
  face,
  weight,
  x,
  top,
  span,
  color,
  align = 'center',
  opacity = 1,
}: {
  fit: Fit;
  face: Face;
  weight: number;
  x: number;
  top: number;
  span: number;
  color: string;
  align?: 'center' | 'left';
  opacity?: number;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        left: align === 'center' ? x - span / 2 : x,
        top,
        width: span,
        color,
        opacity: cl(opacity),
        lineHeight: fit.lineHeight,
        textAlign: align,
        whiteSpace: 'pre',
        ...faceStyle(face, weight, fit.size),
      }}
    >
      {fit.lines.map((line, index) => (
        <div key={index} style={{ height: fit.size * fit.lineHeight }}>
          {line || ' '}
        </div>
      ))}
    </div>
  );
}

/** Рупор standing in his corner of the layout, rising in as the scene starts. */
function Corner({ scene, t, d, layout, pal }: SceneProps) {
  if (!cornered(scene) || scene.mascot === '') return null;
  const mood: Mood =
    scene.type === 'question' && scene.mascot === 'waits' && t > d * 0.62 ? 'happy' : scene.mascot;
  const box = layout.rupor;
  const w = Math.min(width(box), (height(box) * 150) / 112);
  const k = eBack(prog(t, 0.05, 0.4));
  return (
    <div
      style={{
        position: 'absolute',
        left: centre(box) - w / 2,
        top: box.bottom - ruporHeight(w) + (1 - k) * 80 * layout.unit,
        opacity: cl(k),
      }}
    >
      <Rupor mood={mood} width={w} ground={pal.ground} wobble={Math.sin(t * 3) * 0.04} />
    </div>
  );
}

function Text({ scene, t, layout, pal }: SceneProps) {
  const u = layout.unit;
  const area = areaOf(scene, layout);
  const span = width(area);
  const b = fitText(scene.text || ' ', {
    face: 'word',
    max: 132 * u,
    min: 44 * u,
    width: span,
    maxLines: 4,
    height: height(area) * 0.6,
  });
  const sb = scene.sub
    ? fitText(scene.sub, {
        face: 'ui',
        max: 50 * u,
        min: 30 * u,
        width: span,
        maxLines: 4,
        height: height(area) * 0.36,
        lineHeight: 1.3,
      })
    : null;
  const total = b.height + (sb ? sb.height + 34 * u : 0);
  const y = area.top + (height(area) - total) / 2;
  return (
    <>
      <Lines
        fit={b}
        face="word"
        weight={900}
        x={centre(area)}
        top={y}
        span={span}
        color={pal.ink}
      />
      {sb && (
        <Lines
          fit={sb}
          face="ui"
          weight={600}
          x={centre(area)}
          top={y + b.height + 34 * u}
          span={span}
          color={pal.muted}
          opacity={prog(t, 0.35, 0.4)}
        />
      )}
    </>
  );
}

function Shout({ scene, t, layout, pal }: SceneProps) {
  const u = layout.unit;
  const area = layout.safe;
  const span = width(area);
  const portrait = layout.height > layout.width;
  const w = Math.min((portrait ? 520 : 460) * u, (height(area) * 0.42 * 150) / 112);
  const rh = ruporHeight(w);
  const b = fitText((scene.text || 'СЛОВО').toUpperCase(), {
    face: 'word',
    max: 210 * u,
    min: 60 * u,
    width: span,
    maxLines: 2,
    height: height(area) * 0.36,
  });
  const sb = scene.sub
    ? fitText(scene.sub, {
        face: 'ui',
        max: 46 * u,
        min: 28 * u,
        width: span,
        maxLines: 2,
        height: height(area) * 0.14,
        lineHeight: 1.3,
      })
    : null;
  const total = rh + 40 * u + b.height + (sb ? 30 * u + sb.height : 0);
  const y = area.top + (height(area) - total) / 2;
  const ki = eBack(prog(t, 0, 0.18));
  const shake = t > 0.15 && t < 0.6 ? Math.sin(t * 70) * 0.05 : 0;
  const mood: Mood =
    t > 0.12
      ? scene.mascot === '' || scene.mascot === 'waits'
        ? 'shouts'
        : scene.mascot
      : 'waits';
  const kw = prog(t, 0.75, 0.35);
  const wordTop = y + rh + 40 * u;
  const cx = centre(area);
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: cx - w / 2,
          top: y + (1 - ki) * 120 * u,
          opacity: cl(ki),
        }}
      >
        <Rupor
          mood={mood}
          width={w}
          ground={pal.ground}
          wobble={shake}
          pulse={1 + 0.06 * Math.sin(t * 14)}
        />
      </div>
      {kw > 0 && (
        <Layer scale={eBack(kw)} origin={[cx, wordTop + b.height / 2]}>
          <Lines
            fit={b}
            face="word"
            weight={900}
            x={cx}
            top={wordTop}
            span={span}
            color={pal.accent}
          />
        </Layer>
      )}
      {sb && (
        <Lines
          fit={sb}
          face="ui"
          weight={600}
          x={cx}
          top={wordTop + b.height + 30 * u}
          span={span}
          color={pal.muted}
          opacity={prog(t, 1.2, 0.4)}
        />
      )}
    </>
  );
}

function Tiles({ scene, t, layout, pal }: SceneProps) {
  const u = layout.unit;
  const area = areaOf(scene, layout);
  const span = width(area);
  const letters = tileLetters(scene.text);
  const n = letters.length;
  const gap = 14 * u;
  let rows = 1;
  let per = n;
  let tw = Math.min(180 * u, (span - gap * (n - 1)) / n);
  if (tw < 92 * u && n > 5) {
    rows = 2;
    per = Math.ceil(n / 2);
    tw = Math.min(180 * u, (span - gap * (per - 1)) / per);
  }
  tw = Math.min(tw, (height(area) * 0.6 - gap * (rows - 1)) / (rows * 1.12));
  const th = tw * 1.12;
  const edge = tw * 0.07;
  const sb = scene.sub
    ? fitText(scene.sub, {
        face: 'ui',
        max: 50 * u,
        min: 30 * u,
        width: span,
        maxLines: 4,
        height: height(area) * 0.3,
        lineHeight: 1.3,
      })
    : null;
  const tilesH = rows * th + (rows - 1) * gap;
  const total = tilesH + (sb ? sb.height + 50 * u : 0);
  const y0 = area.top + (height(area) - total) / 2;
  const cx = centre(area);
  return (
    <>
      {letters.map((char, i) => {
        const r = Math.floor(i / per);
        const col = i % per;
        const inRow = r === rows - 1 ? n - per * (rows - 1) : per;
        const x = cx - (inRow * tw + (inRow - 1) * gap) / 2 + col * (tw + gap);
        const y = y0 + r * (th + gap);
        const land = 0.2 + i * 0.09;
        const k = prog(t, land - 0.25, 0.25);
        if (k <= 0) return null;
        const dy = (1 - eOut(k)) * -260 * u;
        const squash =
          t > land && t < land + 0.12 ? 1 - 0.06 * Math.sin(((t - land) / 0.12) * Math.PI) : 1;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: x,
              top: y + dy,
              width: tw,
              height: th,
              opacity: cl(k * 2),
              transform: `scale(${String(1 / squash)}, ${String(squash)})`,
              transformOrigin: '50% 100%',
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: edge,
                width: tw,
                height: th - edge,
                borderRadius: tw * 0.16,
                background: pal.tileEdge,
              }}
            />
            <div
              style={{
                position: 'absolute',
                inset: 0,
                bottom: edge,
                borderRadius: tw * 0.16,
                background: pal.tile,
                color: pal.ink,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1,
                ...faceStyle('word', 900, tw * 0.58),
              }}
            >
              {char}
            </div>
          </div>
        );
      })}
      {sb && (
        <Lines
          fit={sb}
          face="ui"
          weight={600}
          x={cx}
          top={y0 + tilesH + 50 * u}
          span={span}
          color={pal.muted}
          opacity={prog(t, 0.3 + n * 0.09, 0.4)}
        />
      )}
    </>
  );
}

/** A quote's lines: highlighted words on a band, the blank a pulsing bar. */
function Rich({
  fit,
  cx,
  top,
  t,
  pal,
}: {
  fit: RichFit;
  cx: number;
  top: number;
  t: number;
  pal: Palette;
}) {
  const s = fit.size;
  const lineH = s * fit.lineHeight;
  const pulse = 0.55 + 0.45 * Math.sin(t * 5);
  return (
    <>
      {fit.lines.map((line, i) => {
        const last = line.at(-1);
        const x0 = cx - (last ? last.x + last.width : 0) / 2;
        const lineTop = top + i * lineH;
        return line.map((token, j) => {
          const x = x0 + token.x;
          const text: CSSProperties = {
            position: 'absolute',
            top: lineTop,
            height: lineH,
            lineHeight: fit.lineHeight,
            whiteSpace: 'pre',
            color: pal.ink,
            ...faceStyle('ui', 600, s),
          };
          const before = textWidth(token.before, 'ui', s);
          return (
            <div key={`${String(i)}-${String(j)}`}>
              {token.highlight && (
                <div
                  style={{
                    position: 'absolute',
                    left: x - s * 0.14,
                    top: lineTop + (lineH - s * 1.22) / 2,
                    width: token.width + s * 0.28,
                    height: s * 1.22,
                    borderRadius: s * 0.22,
                    background: pal.highlight,
                  }}
                />
              )}
              {token.blank ? (
                <>
                  <div style={{ ...text, left: x }}>{token.before}</div>
                  <div
                    style={{
                      position: 'absolute',
                      left: x + before + s * 0.2,
                      top: lineTop + lineH / 2 + s * 0.38,
                      width: s * 2.8,
                      height: Math.max(4, s * 0.09) * (0.8 + pulse * 0.4),
                      background: pal.accent,
                    }}
                  />
                  <div style={{ ...text, left: x + before + s * BLANK }}>{token.text}</div>
                </>
              ) : (
                <div style={{ ...text, left: x }}>{token.text}</div>
              )}
            </div>
          );
        });
      })}
    </>
  );
}

function Quote({ scene, t, layout, pal }: SceneProps) {
  const u = layout.unit;
  const area = areaOf(scene, layout);
  const cw = width(area);
  const pad = 56 * u;
  const lay = fitRich(scene.text || ' ', {
    max: 66 * u,
    min: 30 * u,
    width: cw - pad * 2,
    maxLines: 9,
    height: height(area) * 0.62,
  });
  const sb = scene.sub
    ? fitText(scene.sub, {
        face: 'ui',
        max: 38 * u,
        min: 26 * u,
        width: cw - pad * 2,
        maxLines: 2,
        height: height(area) * 0.16,
        lineHeight: 1.3,
      })
    : null;
  const ch = lay.height + pad * 2 + (sb ? sb.height + 24 * u : 0);
  const y = area.top + (height(area) - ch) / 2;
  const cx = centre(area);
  const k = eBack(prog(t, 0.08, 0.35));
  return (
    <Layer opacity={k} scale={0.9 + 0.1 * k} origin={[cx, y + ch / 2]}>
      <div
        style={{
          position: 'absolute',
          left: cx - cw / 2,
          top: y,
          width: cw,
          height: ch,
          borderRadius: 40 * u,
          background: pal.surface,
          border: `${String(3 * u)}px solid ${pal.line}`,
          boxSizing: 'border-box',
        }}
      />
      <Rich fit={lay} cx={cx} top={y + pad} t={t} pal={pal} />
      {sb && (
        <Lines
          fit={sb}
          face="ui"
          weight={600}
          x={cx}
          top={y + pad + lay.height + 24 * u}
          span={cw - pad * 2}
          color={pal.muted}
        />
      )}
    </Layer>
  );
}

const LETTERS = ['А', 'Б', 'В', 'Г'] as const;

function Question({ scene, t, d, layout, pal }: SceneProps) {
  const u = layout.unit;
  const area = areaOf(scene, layout);
  const span = width(area);
  const opts = answers(scene);
  const b = fitText(scene.text || 'Що означає?', {
    face: 'word',
    max: 88 * u,
    min: 40 * u,
    width: span,
    maxLines: 3,
    height: height(area) * 0.28,
    lineHeight: 1.15,
  });
  const sb = scene.sub
    ? fitText(scene.sub, {
        face: 'ui',
        max: 42 * u,
        min: 28 * u,
        width: span,
        maxLines: 3,
        height: height(area) * 0.12,
        lineHeight: 1.3,
      })
    : null;
  const og = 22 * u;
  const oh = Math.min(120 * u, (height(area) * 0.5 - og * (opts.length - 1)) / opts.length);
  const reveal = d * 0.62;
  const rv = prog(t, reveal, 0.25);
  const total =
    b.height + 50 * u + opts.length * oh + (opts.length - 1) * og + (sb ? 40 * u + sb.height : 0);
  const y = area.top + (height(area) - total) / 2;
  const cx = centre(area);
  const x = cx - span / 2;
  const optionsTop = y + b.height + 50 * u;
  return (
    <>
      <Lines fit={b} face="word" weight={800} x={cx} top={y} span={span} color={pal.ink} />
      {opts.map((option, i) => {
        const k = eBack(prog(t, 0.55 + i * 0.28, 0.3));
        if (k <= 0) return null;
        const top = optionsTop + i * (oh + og);
        const shown = i === scene.correct && rv > 0;
        const pop = shown ? 1 + 0.04 * Math.sin(rv * Math.PI) : 1;
        const cr = oh * 0.32;
        const ob = fitText(option, {
          face: 'ui',
          max: 46 * u,
          min: 26 * u,
          width: span - oh * 1.2 - 30 * u,
          maxLines: 2,
          height: oh * 0.9,
          lineHeight: 1.15,
        });
        return (
          <Layer
            key={i}
            opacity={cl(k) * (rv > 0 && !shown ? 1 - 0.55 * rv : 1)}
            scale={(0.85 + 0.15 * k) * pop}
            origin={[cx, top + oh / 2]}
          >
            <div
              style={{
                position: 'absolute',
                left: x,
                top,
                width: span,
                height: oh,
                borderRadius: oh * 0.32,
                background: shown ? pal.accent : pal.surface,
                border: `${String(3 * u)}px solid ${pal.line}`,
                boxSizing: 'border-box',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: x + oh * 0.52 - cr,
                top: top + oh / 2 - cr,
                width: cr * 2,
                height: cr * 2,
                borderRadius: cr,
                background: shown ? pal.ink : pal.accent,
                color: shown ? pal.accent : pal.ground === 'dark' ? PALETTES.light.ink : RED.cream,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                lineHeight: 1,
                ...faceStyle('word', 900, cr * 1.1),
              }}
            >
              {LETTERS[i]}
            </div>
            <Lines
              fit={ob}
              face="ui"
              weight={600}
              x={x + oh * 1.08}
              top={top + (oh - ob.height) / 2}
              span={span - oh * 1.2 - 30 * u}
              color={shown ? PALETTES.light.ink : pal.ink}
              align="left"
            />
          </Layer>
        );
      })}
      {sb && (
        <Lines
          fit={sb}
          face="ui"
          weight={600}
          x={cx}
          top={optionsTop + opts.length * (oh + og) - og + 40 * u}
          span={span}
          color={pal.muted}
          opacity={prog(t, reveal + 0.3, 0.4)}
        />
      )}
    </>
  );
}

function Meaning({ scene, t, layout, pal }: SceneProps) {
  const u = layout.unit;
  const area = areaOf(scene, layout);
  const span = width(area);
  const b = fitText(scene.text || 'слово', {
    face: 'word',
    max: 150 * u,
    min: 52 * u,
    width: span,
    maxLines: 2,
    height: height(area) * 0.32,
  });
  const sb = fitText(scene.sub || ' ', {
    face: 'ui',
    max: 58 * u,
    min: 30 * u,
    width: span,
    maxLines: 6,
    height: height(area) * 0.48,
    lineHeight: 1.3,
  });
  const total = b.height + 80 * u + sb.height;
  const y = area.top + (height(area) - total) / 2;
  const cx = centre(area);
  const k = eOut(prog(t, 0, 0.35));
  const barTop = y + b.height + 30 * u;
  return (
    <>
      <Layer opacity={k} dy={(1 - k) * 40 * u}>
        <Lines fit={b} face="word" weight={900} x={cx} top={y} span={span} color={pal.accent} />
        <div
          style={{
            position: 'absolute',
            left: cx - 60 * u,
            top: barTop,
            width: 120 * u * prog(t, 0.3, 0.3),
            height: 10 * u,
            borderRadius: 5 * u,
            background: pal.ink,
          }}
        />
      </Layer>
      <Lines
        fit={sb}
        face="ui"
        weight={600}
        x={cx}
        top={barTop + 50 * u}
        span={span}
        color={pal.ink}
        opacity={eOut(prog(t, 0.55, 0.4))}
      />
    </>
  );
}

const VOWELS = 'аеєиіїоуюяАЕЄИІЇОУЮЯ';

/** The stressed word in lower case and the index of its stressed vowel, the last capital vowel; -1 when none. */
export function stressOf(raw: string): { word: string; index: number } {
  const letters = Array.from(raw || 'словО');
  let index = -1;
  letters.forEach((char, i) => {
    if (VOWELS.includes(char) && char === char.toUpperCase()) index = i;
  });
  return { word: letters.map((char) => char.toLowerCase()).join(''), index };
}

function Stress({ scene, t, d, layout, pal }: SceneProps) {
  const u = layout.unit;
  const area = areaOf(scene, layout);
  const span = width(area);
  const { word, index } = stressOf(scene.text);
  const s = Math.min(170 * u, span / textWidth(word, 'word', 1));
  const sb = scene.sub
    ? fitText(scene.sub, {
        face: 'ui',
        max: 50 * u,
        min: 28 * u,
        width: span,
        maxLines: 3,
        height: height(area) * 0.3,
        lineHeight: 1.3,
      })
    : null;
  const total = s * 1.5 + (sb ? 60 * u + sb.height : 0);
  const y = area.top + (height(area) - total) / 2 + s * 0.4;
  const base = y + s * 0.9;
  const cx = centre(area);
  const hit = d * 0.4;
  const km = prog(t, hit - 0.3, 0.3);
  const letters = Array.from(word);
  let x = cx - textWidth(word, 'word', s) / 2;
  return (
    <>
      {letters.map((char, i) => {
        const left = x;
        const w = textWidth(char, 'word', s);
        x += w;
        const stressed = i === index;
        const mx = left + w / 2;
        const my = base - s * 0.98 - (1 - eOut(km)) * s * 1.2;
        return (
          <div key={i}>
            <div
              style={{
                position: 'absolute',
                left,
                top: base - s * 0.86,
                lineHeight: 1,
                whiteSpace: 'pre',
                color: stressed && t >= hit ? pal.accent : pal.ink,
                ...faceStyle('word', 900, s),
              }}
            >
              {char}
            </div>
            {stressed && km > 0 && (
              <svg
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  overflow: 'visible',
                  opacity: cl(km * 1.5),
                }}
                width={1}
                height={1}
              >
                <line
                  x1={mx - s * 0.08}
                  y1={my + s * 0.12}
                  x2={mx + s * 0.16}
                  y2={my - s * 0.16}
                  stroke={pal.accent}
                  strokeWidth={s * 0.13}
                  strokeLinecap="round"
                />
              </svg>
            )}
          </div>
        );
      })}
      {sb && (
        <Lines
          fit={sb}
          face="ui"
          weight={600}
          x={cx}
          top={base + 60 * u}
          span={span}
          color={pal.muted}
          opacity={prog(t, hit + 0.25, 0.4)}
        />
      )}
    </>
  );
}

function Fix({ scene, t, d, layout, pal }: SceneProps) {
  const u = layout.unit;
  const area = areaOf(scene, layout);
  const span = width(area);
  const was = scene.options[0] ?? 'Так кажуть';
  const now = scene.options[1] ?? 'Правильно';
  const b1 = fitText(scene.text || ' ', {
    face: 'ui',
    max: 64 * u,
    min: 30 * u,
    width: span,
    maxLines: 4,
    height: height(area) * 0.28,
    lineHeight: 1.25,
  });
  const b2 = fitText(scene.sub || ' ', {
    face: 'word',
    max: 70 * u,
    min: 30 * u,
    width: span,
    maxLines: 4,
    height: height(area) * 0.3,
    lineHeight: 1.2,
  });
  const label = (text: string) =>
    fitText(text.toUpperCase(), {
      face: 'ui',
      max: 34 * u,
      min: 20 * u,
      width: span,
      maxLines: 1,
      height: 40 * u,
    });
  const l1 = label(was);
  const l2 = label(`✓ ${now}`);
  const total = l1.height + 16 * u + b1.height + 90 * u + l2.height + 16 * u + b2.height;
  const y = area.top + (height(area) - total) / 2;
  const cx = centre(area);
  const strike = d * 0.35;
  const right = d * 0.6;
  const yb = y + l1.height + 16 * u;
  const ks = prog(t, strike - 0.25, 0.25);
  const y2 = yb + b1.height + 90 * u;
  const kr = eBack(prog(t, right - 0.05, 0.35));
  return (
    <>
      <Layer opacity={eOut(prog(t, 0, 0.3))}>
        <Lines fit={l1} face="ui" weight={700} x={cx} top={y} span={span} color={pal.muted} />
        <Lines
          fit={b1}
          face="ui"
          weight={600}
          x={cx}
          top={yb}
          span={span}
          color={t > strike ? pal.muted : pal.ink}
        />
        {ks > 0 &&
          b1.lines.map((line, i) => {
            const w = textWidth(line, 'ui', b1.size);
            return (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left: cx - w / 2 - 10 * u,
                  top: yb + (i + 0.5) * b1.size * b1.lineHeight - 6 * u,
                  width: (w + 20 * u) * eOut(ks),
                  height: 12 * u,
                  borderRadius: 6 * u,
                  background: pal.accent,
                }}
              />
            );
          })}
      </Layer>
      {kr > 0 && (
        <Layer opacity={kr} scale={0.8 + 0.2 * kr} origin={[cx, y2 + 50 * u]}>
          <Lines
            fit={l2}
            face="ui"
            weight={700}
            x={cx}
            top={y2}
            span={span}
            color={pal.accentText}
          />
          <Lines
            fit={b2}
            face="word"
            weight={800}
            x={cx}
            top={y2 + l2.height + 16 * u}
            span={span}
            color={pal.ink}
          />
        </Layer>
      )}
    </>
  );
}

function End({ scene, t, layout }: SceneProps) {
  const u = layout.unit;
  const area = layout.safe;
  const span = width(area);
  const portrait = layout.height > layout.width;
  const badge = scene.options[0] ?? '';
  const b = fitText(scene.text || 'Тримай слово.', {
    face: 'word',
    max: 118 * u,
    min: 50 * u,
    width: span,
    maxLines: 2,
    height: height(area) * 0.26,
  });
  const sb = fitText(scene.sub || ' ', {
    face: 'ui',
    max: 46 * u,
    min: 28 * u,
    width: span * 0.9,
    maxLines: 3,
    height: height(area) * 0.18,
    lineHeight: 1.3,
  });
  const badgeSize = 42 * u;
  const badgeH = 110 * u;
  const badgeW = Math.min(span, textWidth(badge, 'ui', badgeSize) + 90 * u);
  const rest = 50 * u + b.height + 30 * u + sb.height + (badge ? 60 * u + badgeH : 0);
  const w = Math.min((portrait ? 420 : 360) * u, (Math.max(0, height(area) - rest) * 150) / 112);
  const rh = ruporHeight(w);
  const y = area.top + (height(area) - rh - rest) / 2;
  const cx = centre(area);
  const k = eBack(prog(t, 0, 0.35));
  const kt = eBack(prog(t, 0.35, 0.3));
  const kb = eBack(prog(t, 1.0, 0.3));
  const textTop = y + rh + 50 * u;
  const subTop = textTop + b.height + 30 * u;
  const badgeTop = subTop + sb.height + 60 * u;
  const mood: Mood = scene.mascot === '' ? 'celebrates' : scene.mascot;
  return (
    <>
      <div style={{ position: 'absolute', inset: 0, background: RED.bg }} />
      <div
        style={{
          position: 'absolute',
          left: cx - w / 2,
          top: y + (1 - k) * 100 * u,
          opacity: cl(k),
        }}
      >
        <Rupor
          mood={mood}
          width={w}
          ground="red"
          wobble={Math.sin(t * 4) * 0.05}
          pulse={1 + 0.06 * Math.sin(t * 14)}
        />
      </div>
      {kt > 0 && (
        <Layer scale={kt} origin={[cx, textTop + b.height / 2]}>
          <Lines
            fit={b}
            face="word"
            weight={900}
            x={cx}
            top={textTop}
            span={span}
            color={RED.ink}
          />
        </Layer>
      )}
      <Lines
        fit={sb}
        face="ui"
        weight={600}
        x={cx}
        top={subTop}
        span={span * 0.9}
        color={RED.ink}
        opacity={prog(t, 0.6, 0.4)}
      />
      {badge && kb > 0 && (
        <Layer scale={kb} origin={[cx, badgeTop + badgeH / 2]}>
          <div
            style={{
              position: 'absolute',
              left: cx - badgeW / 2,
              top: badgeTop,
              width: badgeW,
              height: badgeH,
              borderRadius: badgeH / 2,
              background: RED.ink,
              color: RED.cream,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              whiteSpace: 'pre',
              ...faceStyle('ui', 700, badgeSize),
            }}
          >
            {badge}
          </div>
        </Layer>
      )}
    </>
  );
}

const SCENES = {
  text: Text,
  shout: Shout,
  tiles: Tiles,
  quote: Quote,
  question: Question,
  meaning: Meaning,
  stress: Stress,
  fix: Fix,
  end: End,
} as const;

/** One scene at its time `t`, with Рупор in his corner when the scene shows him there. */
export function SceneView(props: SceneProps) {
  const Draw = SCENES[props.scene.type];
  return (
    <>
      <Draw {...props} />
      <Corner {...props} />
    </>
  );
}
