import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

// Cloudflare Pages' _headers: a path pattern on its own line, its headers
// indented under it, `#` comments.
function parseHeaders(text: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  let current: Map<string, string> | undefined;
  for (const line of text.split('\n')) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      current = new Map();
      rules.set(line.trim(), current);
      continue;
    }
    const colon = line.indexOf(':');
    if (current === undefined || colon < 0) throw new Error(`A header outside a rule: ${line}`);
    current.set(line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim());
  }
  return rules;
}

function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .filter(([name]) => name !== undefined && name !== '')
      .map(([name = '', ...sources]) => [name, sources]),
  );
}

const sha256 = (script: string) =>
  `'sha256-${createHash('sha256').update(script).digest('base64')}'`;

// Every page renders the Theme script of Base.astro verbatim (is:inline).
function themeScript(): string {
  const base = readFileSync(new URL('layouts/Base.astro', import.meta.url), 'utf8');
  const match = /<script is:inline>([\s\S]*?)<\/script>/.exec(base);
  if (match?.[1] === undefined) throw new Error('No inline Theme script in Base.astro');
  return match[1];
}

// Astro inlines its island runtime and one script per client directive in
// front of a page's first island: the scripts of the installed Astro.
async function astroIslandScripts(): Promise<string[]> {
  const fromAstro = createRequire(createRequire(import.meta.url).resolve('astro'));
  const load = async (path: string) => {
    const module: unknown = await import(
      pathToFileURL(fromAstro.resolve(`@astrojs/runtime/_internal/${path}`)).href
    );
    if (typeof module !== 'object' || module === null || !('default' in module)) {
      throw new Error(`No script in ${path}`);
    }
    return String(module.default);
  };
  return Promise.all([
    load('server/astro-island.prebuilt.js'),
    ...['load', 'idle', 'visible', 'media', 'only'].map((directive) =>
      load(`client/${directive}.prebuilt.js`),
    ),
  ]);
}

const rules = parseHeaders(
  readFileSync(new URL('../public/_headers', import.meta.url), 'utf8'),
);
const everyPage = rules.get('/*') ?? new Map<string, string>();
const csp = directives(everyPage.get('content-security-policy') ?? '');

describe('the headers of every page', () => {
  it('keeps the long cache of the hashed assets and the videos', () => {
    expect(rules.get('/_astro/*')?.get('cache-control')).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(rules.get('/video/*')?.get('cache-control')).toBe('public, max-age=604800');
  });

  it('forbids sniffing, framing and full referrers, and keeps the site on HTTPS', () => {
    expect(everyPage.get('x-content-type-options')).toBe('nosniff');
    expect(everyPage.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(everyPage.get('x-frame-options')).toBe('DENY');
    expect(everyPage.get('strict-transport-security')).toBe(
      'max-age=31536000',
    );
  });

  it('lets no other site frame a page, take a form, plug in or move the base', () => {
    expect(csp.get('frame-ancestors')).toEqual(["'none'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'self'"]);
    expect(csp.get('form-action')).toEqual(["'self'"]);
    expect(csp.get('default-src')).toEqual(["'self'"]);
  });

  it('runs the site’s own scripts, the analytics beacon and no other script', () => {
    const scripts = csp.get('script-src') ?? [];

    expect(scripts.filter((source) => !source.startsWith("'sha256-"))).toEqual([
      "'self'",
      'https://static.cloudflareinsights.com',
    ]);
    expect(csp.get('connect-src')).toEqual(["'self'", 'https://cloudflareinsights.com']);
  });

  it('loads styles, images and fonts from the site itself or inline', () => {
    expect(csp.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(csp.get('img-src')).toEqual(["'self'", 'data:']);
    expect(csp.get('font-src')).toEqual(["'self'", 'data:']);
  });

  it('allows exactly the inline scripts the pages carry', async () => {
    const inline = [themeScript(), ...(await astroIslandScripts())].map(sha256);

    const hashes = (csp.get('script-src') ?? []).filter((source) =>
      source.startsWith("'sha256-"),
    );

    expect(new Set(hashes)).toEqual(new Set(inline));
  });
});
