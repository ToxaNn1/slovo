import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { inlineJson } from './inline-json';

const SOURCE = fileURLToPath(new URL('.', import.meta.url));
const COMPONENTS = readdirSync(SOURCE, { recursive: true, encoding: 'utf8' }).filter((file) =>
  file.endsWith('.astro'),
);

describe('the site’s components', () => {
  it('inline JSON through the helper alone', () => {
    expect(COMPONENTS).toContain(join('components', 'Hero.astro'));
    const plain = COMPONENTS.filter((file) =>
      /set:html=\{\s*JSON\.stringify/.test(readFileSync(join(SOURCE, file), 'utf8')),
    );
    expect(plain).toEqual([]);
  });
});

describe('JSON inlined in a script element', () => {
  it('cannot close its script element, whatever a text holds, and reads back as the same data', () => {
    const data = { name: '</script><script>alert(1)</script>', note: 'a <!-- b' };

    const text = inlineJson(data);

    expect(text).not.toContain('</script>');
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toEqual(data);
  });

  it('reads back as the same value when it runs as a script', () => {
    const data = { words: ['<b>', 'хиря', 'a b'], count: 3 };

    const text = inlineJson(data);

    const value: unknown = runInNewContext(`(${text})`);

    expect(value).toEqual(data);
  });
});
