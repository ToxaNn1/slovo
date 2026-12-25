import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { EditionFolderError } from '@slovo/language-pack/edition';

import { here, opened, openedEdition, terminal, usage, USAGE } from './cli-shared';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the CLI’s shared helpers', () => {
  it('reads a named path from where pnpm was run, else from the current folder', () => {
    vi.stubEnv('INIT_CWD', '/somewhere/else');
    expect(here('drafts')).toBe('/somewhere/else/drafts');
    vi.stubEnv('INIT_CWD', undefined);
    expect(here('drafts')).toBe(resolve(process.cwd(), 'drafts'));
  });

  it('prints the usage to stderr and exits 2', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(usage()).toBe(2);
    expect(error).toHaveBeenCalledWith(USAGE);
  });

  it('prints lines to stdout and problems to stderr', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    terminal.print('рядок');
    terminal.problem('біда');
    expect(log).toHaveBeenCalledWith('рядок');
    expect(error).toHaveBeenCalledWith('біда');
  });

  it('opens a shipped Edition from its config', () => {
    const edition = openedEdition('uk');
    expect(typeof edition).not.toBe('number');
  });

  it('exits 2 for an unknown Edition and 1 for a broken one, saying why', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dir = mkdtempSync(join(tmpdir(), 'slovo-cli-shared-'));
    try {
      vi.stubEnv('SLOVO_EDITIONS_DIR', dir);
      expect(openedEdition('uk')).toBe(2);
      expect(error).toHaveBeenCalledTimes(1);
      const broken = () => {
        throw new EditionFolderError('invalid', 'uk', [], 'config.json is wrong');
      };
      expect(opened(broken)).toBe(1);
      expect(error).toHaveBeenLastCalledWith('config.json is wrong');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('lets an error that is not the Edition folder’s through', () => {
    expect(() =>
      opened(() => {
        throw new Error('disk');
      }),
    ).toThrow('disk');
  });
});
