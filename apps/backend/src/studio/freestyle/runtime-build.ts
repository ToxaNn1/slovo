import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * The build of the free-style runtime (`packages/studio-scenes`): a short
 * hash of its sources. A free-style Render is kept per module version and
 * this build, so a deploy that changes how a module is drawn renders anew
 * instead of handing back a video the old runtime drew.
 */

/** The file in `apps/backend` the image bakes the build into: the image has no studio-scenes. */
export const RUNTIME_BUILD_FILE = 'freestyle-runtime-build';

/** The build when neither the baked file nor the sources are there. */
export const UNKNOWN_RUNTIME = 'unknown';

const SCENES = 'packages/studio-scenes';

/** The build of a set of source files: their paths and texts, in any order. */
export function runtimeBuildOf(
  files: readonly { readonly path: string; readonly text: string }[],
): string {
  const hash = createHash('sha256');
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    hash.update(`${file.path}\0${file.text}\0`);
  }
  return hash.digest('hex').slice(0, 12);
}

function sourcesUnder(dir: string, root: string): { path: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcesUnder(path, root);
    if (/\.test\.tsx?$/.test(entry.name)) return [];
    return [{ path: relative(root, path), text: readFileSync(path, 'utf8') }];
  });
}

/** The build of the runtime in a checkout: its sources and its package.json (Remotion's version). */
export function runtimeBuildFromSources(repoDir: string): string | undefined {
  const scenes = join(repoDir, SCENES);
  if (!existsSync(join(scenes, 'src'))) return undefined;
  return runtimeBuildOf([
    ...sourcesUnder(join(scenes, 'src'), repoDir),
    { path: `${SCENES}/package.json`, text: readFileSync(join(scenes, 'package.json'), 'utf8') },
  ]);
}

/** The runtime build the backend runs with: baked by the image, else read from the checkout. */
export function readRuntimeBuild(repoDir: string): string {
  const baked = join(repoDir, 'apps/backend', RUNTIME_BUILD_FILE);
  if (existsSync(baked)) return readFileSync(baked, 'utf8').trim() || UNKNOWN_RUNTIME;
  return runtimeBuildFromSources(repoDir) ?? UNKNOWN_RUNTIME;
}
