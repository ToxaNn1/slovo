import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, onTestFinished } from 'vitest';

import {
  readRuntimeBuild,
  RUNTIME_BUILD_FILE,
  runtimeBuildOf,
  UNKNOWN_RUNTIME,
} from './runtime-build';

function checkout(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'runtime-build-'));
  onTestFinished(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

const SCENES = {
  'packages/studio-scenes/package.json': '{"dependencies":{"remotion":"4.0.547"}}',
  'packages/studio-scenes/src/freestyle/freestyle-api.ts': 'export const a = 1;',
};

describe('the free-style runtime build', () => {
  it('is the same for the same sources in any order, and changes with a source', () => {
    const one = { path: 'a.ts', text: 'x' };
    const two = { path: 'b.ts', text: 'y' };
    expect(runtimeBuildOf([one, two])).toBe(runtimeBuildOf([two, one]));
    expect(runtimeBuildOf([one, two])).not.toBe(runtimeBuildOf([one, { ...two, text: 'z' }]));
  });

  it('changes when a runtime source or the Remotion version changes, not with a test', () => {
    const before = readRuntimeBuild(checkout(SCENES));
    expect(before).toMatch(/^[0-9a-f]{12}$/);
    const fixed = {
      ...SCENES,
      'packages/studio-scenes/src/freestyle/freestyle-api.ts': 'export const a = 2;',
    };
    expect(readRuntimeBuild(checkout(fixed))).not.toBe(before);
    const bumped = {
      ...SCENES,
      'packages/studio-scenes/package.json': '{"dependencies":{"remotion":"4.0.548"}}',
    };
    expect(readRuntimeBuild(checkout(bumped))).not.toBe(before);
    const tested = { ...SCENES, 'packages/studio-scenes/src/freestyle/a.test.ts': 'it()' };
    expect(readRuntimeBuild(checkout(tested))).toBe(before);
  });

  it('is read from the file the image baked when the sources are not there', () => {
    expect(readRuntimeBuild(checkout({ [`apps/backend/${RUNTIME_BUILD_FILE}`]: 'abc123\n' }))).toBe(
      'abc123',
    );
    expect(readRuntimeBuild(checkout({}))).toBe(UNKNOWN_RUNTIME);
  });
});
