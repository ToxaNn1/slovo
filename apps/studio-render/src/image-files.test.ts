import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const SCENES = 'packages/studio-scenes';

/** The repo paths the image keeps: the sources of its last stage's `COPY --from=install`. */
function keptByTheImage(): string[] {
  const lines = readFileSync(join(REPO, 'studio-render.Dockerfile'), 'utf8').split('\n');
  const lastStage = lines.findLastIndex((line) => line.startsWith('FROM '));
  return lines
    .slice(lastStage)
    .filter((line) => line.startsWith('COPY --from=install '))
    .flatMap((line) => line.split(/\s+/).slice(2, -1))
    .filter((part) => !part.startsWith('--'))
    .map((part) => relative(REPO, join(REPO, part.replace(/^\/app\//, ''))));
}

function sourcesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcesUnder(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

// Remotion bundles studio-scenes inside the image, so every file it imports
// from outside the package (the Edition's tokens, Rupor and fonts, ADR 0223)
// must be in the image too, or every server Render stops at "Module not found".
it('keeps every file outside studio-scenes that its sources import', () => {
  const kept = keptByTheImage();
  const imported = sourcesUnder(join(REPO, SCENES, 'src')).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/from\s+'(\.{1,2}\/[^']+)'/g)].map(
      ([, specifier = '']) => relative(REPO, resolve(dirname(file), specifier)),
    ),
  );
  const outside = imported.filter((path) => !path.startsWith(`${SCENES}/`));
  expect(outside.length).toBeGreaterThan(0);
  expect(
    outside.filter((path) => !kept.some((root) => path === root || path.startsWith(`${root}/`))),
  ).toEqual([]);
});
