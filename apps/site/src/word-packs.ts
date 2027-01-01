import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { packPath } from '../public/_worker.js';

/**
 * The Word pages that stay files of their own. With the packs and the site's
 * other files the build stays under the 20,000 files of Cloudflare Pages' free
 * plan, however many Words are live.
 */
const PAGES_AS_FILES = 17_000;

/**
 * Moves the Word pages past the limit out of `dist/slovo/` into packs, JSON
 * files of pages by slug, which public/_worker.js serves at the same addresses.
 * Gives back how many it moved.
 */
export function packWordPages(dist: string, keep = PAGES_AS_FILES): number {
  const folder = join(dist, 'slovo');
  const packed = readdirSync(folder)
    .filter((file) => file.endsWith('.html'))
    .sort()
    .slice(keep);
  const packs = new Map<string, Record<string, string>>();
  for (const file of packed) {
    const slug = file.slice(0, -'.html'.length);
    const path = packPath(slug);
    const pages = packs.get(path) ?? {};
    pages[slug] = readFileSync(join(folder, file), 'utf8');
    packs.set(path, pages);
  }
  for (const [path, pages] of packs) {
    const file = join(dist, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(pages));
  }
  for (const file of packed) rmSync(join(folder, file));
  return packed.length;
}
