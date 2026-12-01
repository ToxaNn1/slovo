import { FREESTYLE_SHADOWED } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { checkModule } from './check';

const video = (body: string) => `function Video({ h, width, height, frame }) {\n${body}\n}`;

/*
 * A key built in a variable (`f[key]`) is past any static check: the
 * browser's runner locks the function constructors for it (`lock.ts` in
 * `@slovo/studio-scenes`).
 */
describe('the static check of a free-style module', () => {
  it('passes plain drawing code, layout words as keys and properties included', () => {
    const module = video(`
      const items = [1, 2, 3];
      const box = { top: 0, open: true, parent: 'none' };
      const y = box.top + items[frame % items.length];
      return h('div', { style: { position: 'absolute', top: y, verticalAlign: 'top' } },
        h('svg', { width, height }, h('rect', { width, height, y })));
    `);

    expect(checkModule(module)).toEqual({ ok: true });
  });

  it('passes a storyboard comment, whatever words it uses', () => {
    const module = `/*\n  0–3 s: a phone in the window; fetch the word, the parent taps it\n*/\n${video(
      "return h('svg', { width, height });",
    )}`;

    expect(checkModule(module)).toEqual({ ok: true });
  });

  it.each([
    ['the constructor as a property', '(() => 0).constructor;'],
    ['the constructor taken apart', 'const { constructor: make } = () => 0;'],
    ['the constructor as a string key', "(() => 0)['constructor'];"],
    ['a property named by joined text', "(() => 0)['con' + 'structor'];"],
    ['the stack trace hook', 'Error.prepareStackTrace = (error, frames) => frames;'],
    ['the network as a property', 'h.fetch;'],
    ['a global by its name', 'window;'],
    ['a layout word as a global', 'const y = top;'],
    ['a shorthand of a global', 'const box = { top };'],
    ['an import', "import('x');"],
  ])('refuses %s', (_, body) => {
    expect(checkModule(video(`${body}\nreturn null;`))).toMatchObject({
      ok: false,
      kind: 'forbidden',
    });
  });

  it.each(FREESTYLE_SHADOWED)(
    'refuses %s as a variable, which the browser takes as a parameter',
    (name) => {
      expect(checkModule(video(`let ${name} = 1;\nreturn null;`))).toMatchObject({
        ok: false,
        kind: 'forbidden',
      });
    },
  );

  it('refuses a module with no top-level Video', () => {
    expect(checkModule('function Draw() { return null; }')).toMatchObject({
      ok: false,
      kind: 'compile',
    });
  });
});
