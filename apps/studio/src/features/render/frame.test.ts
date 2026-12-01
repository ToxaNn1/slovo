import type { Scenario, Scene } from '@slovo/contracts/studio';
import { expect, test } from 'vitest';

import { drawFrame, sceneAt } from './frame';

const scene = (over: Partial<Scene>): Scene => ({
  type: 'meaning',
  text: '',
  sub: '',
  options: [],
  correct: 0,
  dur: 2,
  mascot: 'waits',
  sounds: [],
  ...over,
});

const scenario = (scenes: Scene[], theme: Scenario['theme'] = 'light'): Scenario => ({
  title: 'Т',
  format: 'missing',
  why: '',
  check: '',
  theme,
  bed: 'pad',
  scenes,
  caption: '',
  hashtags: [],
  emoji: [],
  music: null,
});

/** A 2D context that keeps what was written and in which colour; text is 10px a character wide. */
function paper() {
  const texts: { text: string; color: string; alpha: number }[] = [];
  const fills: { color: string; alpha: number }[] = [];
  const state = { fillStyle: '', globalAlpha: 1, font: '' };
  const stack: number[] = [];
  const c = {
    ...state,
    textAlign: 'start',
    textBaseline: 'alphabetic',
    setTransform: () => undefined,
    translate: () => undefined,
    beginPath: () => undefined,
    roundRect: () => undefined,
    fillRect() {
      fills.push({ color: c.fillStyle, alpha: c.globalAlpha });
    },
    fill() {
      fills.push({ color: c.fillStyle, alpha: c.globalAlpha });
    },
    save() {
      stack.push(c.globalAlpha);
    },
    restore() {
      c.globalAlpha = stack.pop() ?? 1;
    },
    measureText: (text: string) => ({ width: text.length * 10 }),
    fillText(text: string) {
      texts.push({ text, color: c.fillStyle, alpha: c.globalAlpha });
    },
  };
  // The fake implements the calls drawFrame makes; the rest of the interface is never touched.
  const context = c as unknown as CanvasRenderingContext2D;
  return { context, texts, fills };
}

test('the scene on screen is found by time, clamped inside it, and the last one holds', () => {
  const a = scene({ text: 'a', dur: 2 });
  const b = scene({ text: 'b', dur: 3 });
  const s = scenario([a, b]);
  expect(sceneAt(s, 0)).toEqual({ scene: a, local: 0 });
  expect(sceneAt(s, 1.5)).toEqual({ scene: a, local: 1.5 });
  expect(sceneAt(s, 2)).toEqual({ scene: b, local: 0 });
  expect(sceneAt(s, 4)).toEqual({ scene: b, local: 2 });
  expect(sceneAt(s, 99)).toEqual({ scene: b, local: 3 });
  expect(sceneAt(s, -1)).toEqual({ scene: a, local: 0 });
});

test('a Scenario with no scenes is an error', () => {
  expect(() => sceneAt(scenario([]), 0)).toThrow('at least one scene');
});

test('a frame paints the theme’s background and the scene’s text, wrapped to the width', () => {
  const long = Array.from({ length: 40 }, (_, i) => `слово${String(i)}`).join(' ');
  const s = scenario([scene({ text: long, sub: 'підпис', dur: 3 })], 'dark');
  const { context, texts, fills } = paper();
  drawFrame(context, s, '9:16', 2);
  expect(fills[0]?.color).toBe('#140C0A');
  const lines = texts.filter((t) => t.text !== 'підпис');
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.map((t) => t.text).join(' ')).toBe(long);
  expect(lines.every((t) => t.color === '#FFF4E6')).toBe(true);
  expect(texts.find((t) => t.text === 'підпис')?.color).toBe('#BDAE9F');
});

test('a shout is written in the accent colour; empty text writes nothing', () => {
  const { context, texts } = paper();
  drawFrame(context, scenario([scene({ type: 'shout', text: 'ГЕЙ', dur: 2 })]), '1:1', 1);
  expect(texts).toEqual([{ text: 'ГЕЙ', color: '#FF3B2F', alpha: 1 }]);
});

test('tiles show the word’s letters one by one, upper-cased, without spaces', () => {
  const s = scenario([scene({ type: 'tiles', text: 'ґа ва', dur: 4 })]);
  const early = paper();
  drawFrame(early.context, s, '9:16', 0.1);
  expect(early.texts).toEqual([]);
  const late = paper();
  drawFrame(late.context, s, '9:16', 3);
  expect(late.texts.map((t) => t.text)).toEqual(['Ґ', 'А', 'В', 'А']);
});

test('a question’s options appear in turn, and the right one turns red once revealed', () => {
  const question = scene({
    type: 'question',
    text: 'Що?',
    options: ['перше', 'друге'],
    correct: 1,
    dur: 4,
  });
  const s = scenario([question, scene({ text: 'далі' })]);
  const tile = (fills: { color: string }[]) => fills.map((f) => f.color);

  const first = paper();
  drawFrame(first.context, s, '9:16', 0.7);
  expect(first.texts.map((t) => t.text)).toEqual(['Що?', 'перше']);

  const asked = paper();
  drawFrame(asked.context, s, '9:16', 2);
  expect(asked.texts.map((t) => t.text)).toEqual(['Що?', 'перше', 'друге']);
  expect(tile(asked.fills)).not.toContain('#FF3B2F');

  const revealed = paper();
  drawFrame(revealed.context, s, '9:16', 3);
  expect(tile(revealed.fills).slice(1)).toEqual(['#FFFBF5', '#FF3B2F']);
});

test('a scene fades out before the next one, but the last scene and the end do not', () => {
  const s = scenario([
    scene({ text: 'a', dur: 2 }),
    scene({ type: 'end', text: 'кінець', dur: 2 }),
  ]);
  const fading = paper();
  drawFrame(fading.context, s, '9:16', 1.95);
  expect(fading.texts[0]?.alpha).toBeLessThan(0.5);
  const end = paper();
  drawFrame(end.context, s, '9:16', 2);
  expect(end.texts[0]).toMatchObject({ text: 'кінець', alpha: 1 });
});
