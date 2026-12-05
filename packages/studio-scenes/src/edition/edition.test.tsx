import { MASCOT_MOODS } from '@slovo/contracts/studio';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import decor from '../../../../editions/uk/decor/decor.json';
import tokens from '../../../../editions/uk/tokens.json';
import {
  FAMILIES,
  FONT_FILES,
  Fonts,
  layout,
  PALETTES,
  RED,
  Rupor,
  RUPOR_FRAME,
  ruporShapes,
  SFX,
  SOUND_IDS,
  SOUNDS,
  textWidth,
  THEMES,
} from '../index';

/* The Edition's video look, read through the package's exports: every video draws with it. */

const moods = MASCOT_MOODS.filter((mood) => mood !== '');

describe("the Edition's palette", () => {
  it('is the Edition’s Theme colours', () => {
    expect(THEMES).toEqual(tokens.colors);
  });

  it('paints the videos as it did before it was read from the Edition', () => {
    expect(PALETTES.light).toEqual({
      bg: '#FFF4E6',
      surface: '#FFFBF5',
      ink: '#140C0A',
      muted: '#6B5D55',
      accent: '#FF3B2F',
      accentText: '#C4271D',
      tile: '#FFFBF5',
      tileEdge: '#DCC2A6',
      highlight: '#F2D3AE',
      line: 'rgba(20, 12, 10, 0.13)',
      ground: 'cream',
    });
    expect(PALETTES.dark).toEqual({
      bg: '#140C0A',
      surface: '#221714',
      ink: '#FFF4E6',
      muted: '#BDAE9F',
      accent: '#FF3B2F',
      accentText: '#FF5247',
      tile: '#33241F',
      tileEdge: '#050302',
      highlight: '#5A3C33',
      line: 'rgba(255, 244, 230, 0.13)',
      ground: 'dark',
    });
    expect(RED).toEqual({ bg: '#FF3B2F', ink: '#140C0A', cream: '#FFF4E6' });
  });
});

describe('the Mascot Рупор', () => {
  const paths = (html: string) => [...html.matchAll(/ d="([^"]+)"/g)].map((match) => match[1]);

  it.each(moods)('draws the Edition’s vector when he %s', (mood) => {
    const drawn = paths(renderToStaticMarkup(<Rupor mood={mood} width={300} ground="cream" />));
    const loud = mood === 'shouts' || mood === 'celebrates';
    expect(drawn).toEqual(
      [
        ...(loud ? decor.mascot.rays : []),
        ...decor.mascot.figure,
        ...decor.mascot.shine,
        ...decor.mascot.eyes[mood],
        ...decor.mascot.hat,
        ...(mood === 'celebrates' ? decor.mascot.confetti : []),
      ].map((shape) => shape.path),
    );
  });

  it('keeps the vector’s proportions at any width', () => {
    const html = renderToStaticMarkup(<Rupor mood="happy" width={300} ground="cream" />);
    expect(html).toContain(`height="${String((300 * decor.mascot.height) / decor.mascot.width)}"`);
    expect(html).toContain(
      `viewBox="0 0 ${String(decor.mascot.width)} ${String(decor.mascot.height)}"`,
    );
  });

  it.each([
    ['cream', '#FF3B2F'],
    ['red', '#FFF4E6'],
    ['dark', '#FF3B2F'],
  ] as const)('paints his body for the %s ground', (ground, body) => {
    const html = renderToStaticMarkup(<Rupor mood="happy" width={300} ground={ground} />);
    expect(html).toContain(`fill="${body}"`);
    expect(html).not.toMatch(/="(body|ink|accent)"/);
  });

  it('stands on cream unless told otherwise', () => {
    expect(renderToStaticMarkup(<Rupor mood="happy" width={300} />)).toBe(
      renderToStaticMarkup(<Rupor mood="happy" width={300} ground="cream" />),
    );
  });
});

describe('Рупор for a canvas', () => {
  it('is the same painted vector the drawing shows', () => {
    const { rays, body } = ruporShapes('celebrates', 'cream');
    const html = renderToStaticMarkup(<Rupor mood="celebrates" width={150} ground="cream" />);
    for (const shape of [...rays, ...body]) {
      expect(html).toContain(`d="${shape.path}"`);
      const paint = shape.kind === 'fill' ? shape.fill : shape.stroke;
      expect(paint).not.toMatch(/^(body|ink|accent)$/);
    }
    expect(rays.map((shape) => shape.path)).toEqual(decor.mascot.rays.map((shape) => shape.path));
  });

  it('has no rays when he is calm, and stands in the vector’s frame', () => {
    expect(ruporShapes('happy', 'cream').rays).toEqual([]);
    expect(RUPOR_FRAME).toEqual({
      width: decor.mascot.width,
      height: decor.mascot.height,
      pivot: decor.mascot.pivot,
    });
  });
});

describe('the faces', () => {
  it('are the Edition’s own font files', () => {
    expect(FONT_FILES.map(({ url }) => url.split('/').slice(-4).join('/'))).toEqual([
      'uk/assets/fonts/Unbounded-Black.ttf',
      'uk/assets/fonts/Unbounded-ExtraBold.ttf',
      'uk/assets/fonts/Onest-Medium.ttf',
      'uk/assets/fonts/Onest-SemiBold.ttf',
      'uk/assets/fonts/Onest-Bold.ttf',
    ]);
  });

  it('are declared for the page under the families the videos name', () => {
    const css = renderToStaticMarkup(<Fonts />);
    for (const file of FONT_FILES) {
      expect(css).toContain(`font-family:${file.family};src:url("${file.url}")`);
      expect(FAMILIES.word.startsWith(file.family) || FAMILIES.ui.startsWith(file.family)).toBe(
        true,
      );
    }
  });

  it('measure a text by the advances of the face it is set in', () => {
    // Onest SemiBold: П 0.736, р 0.613, и 0.606, в 0.559, і 0.257, т 0.489.
    expect(textWidth('Привіт', 'uiSemiBold', 100)).toBeCloseTo(326, 0);
    // Unbounded Black capitals: Р 0.837, У 0.94, П 0.952, О 0.976, Р 0.837.
    expect(textWidth('РУПОР', 'word', 10)).toBeCloseTo(45.42, 2);
    expect(textWidth('Привіт', 'ui', 100)).toBeGreaterThan(textWidth('Привіт', 'uiSemiBold', 100));
  });
});

describe('the sound set', () => {
  it('has one file for every sound a free-style video may name', () => {
    for (const id of SOUND_IDS)
      expect(SOUNDS[id]).toMatch(new RegExp(`/sounds/${id}\\.(wav|mp3)$`));
  });

  it('gives the videos the synthesised effects from the same files', () => {
    expect(Object.keys(SFX).sort()).toEqual(
      [
        'beat',
        'chime',
        'chord',
        'crack',
        'deflate',
        'flap',
        'horn',
        'inflate',
        'knock-1',
        'knock-2',
        'knock-3',
        'miss',
        'pad',
        'pluck',
        'pop',
        'rubble',
        'stamp',
        'swish',
        'whoosh',
      ].sort(),
    );
    for (const [id, url] of Object.entries(SFX)) {
      expect(url).toMatch(new RegExp(`/sounds/${id}\\.wav$`));
      if (id in SOUNDS) expect(SOUNDS[id as keyof typeof SOUNDS]).toBe(url);
    }
  });
});

describe('the safe zone', () => {
  it('keeps 9:16 clear of the feeds’ interface and 16:9 in 5% margins', () => {
    expect(layout('9:16').safe).toEqual({ left: 60, top: 240, right: 940, bottom: 1450 });
    expect(layout('16:9').safe).toEqual({ left: 96, top: 54, right: 1824, bottom: 1026 });
  });
});
