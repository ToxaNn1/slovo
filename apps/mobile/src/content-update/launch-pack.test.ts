import { readFileSync } from 'node:fs';

import { createContentUpdate, systemRandom, type Edition } from '@slovo/core';
import { createFakeBackend, createMemoryContentStore, loadEdition } from '@slovo/core/testing';
import { PACK_FORMAT } from '@slovo/language-pack/reader';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ukrainian, ukrainianFolder } from '../test-support';
import { openLaunchPack, packFailureIsTransient } from './launch-pack';

/** The UA Edition with its `contentUpdates` Feature Switch off. */
function withContentUpdatesOff(): Edition {
  const config = JSON.parse(readFileSync(ukrainianFolder.path('config'), 'utf8')) as {
    featureSwitches: Record<string, string>;
  };
  return loadEdition({
    ...config,
    featureSwitches: { ...config.featureSwitches, contentUpdates: 'off' },
  });
}

/** A pack file on the device: the Edition it is of and its content version. */
interface PackFile {
  readonly editionId: string;
  readonly contentVersion: number;
}

/**
 * The app on a device at launch: the pack bundled with it and the patched pack
 * the run before left, if any. The reader it opens is named by what it reads.
 */
function device({
  bundled,
  patched,
  failing,
}: {
  bundled: number;
  patched?: PackFile;
  /** A failure opening the patched pack meets once, such as a busy database, in place of reading it. */
  failing?: Error | undefined;
}) {
  let onDevice = patched;
  let failure = failing;
  let copies = 0;
  const closed: string[] = [];
  const errors: unknown[] = [];
  const replacedAfter: unknown[] = [];
  const nameOf = (file: PackFile) => `${file.editionId} v${String(file.contentVersion)}`;
  const launch = (edition: Edition = ukrainian) =>
    openLaunchPack({
      edition,
      bundledContentVersion: bundled,
      openPatched() {
        if (failure !== undefined) {
          const error = failure;
          failure = undefined;
          return Promise.reject(error);
        }
        const file = onDevice;
        if (file === undefined) return Promise.reject(new Error('no such table: metadata'));
        if (file.editionId !== 'uk') return Promise.reject(new Error('Another Edition'));
        return Promise.resolve({
          reader: nameOf(file),
          version: { contentVersion: file.contentVersion, packFormat: PACK_FORMAT },
          store: createMemoryContentStore({ contentVersion: file.contentVersion }),
          close() {
            closed.push(nameOf(file));
            return Promise.resolve();
          },
        });
      },
      replaceWithBundled() {
        copies += 1;
        onDevice = { editionId: 'uk', contentVersion: bundled };
        return Promise.resolve();
      },
      openContentUpdate: (store) =>
        createContentUpdate({
          backend: createFakeBackend().backend,
          edition,
          store,
          random: systemRandom,
          schedule: () => () => undefined,
          readableFormats: [1],
        }),
      onError(error) {
        errors.push(error);
      },
      onReplaced(error) {
        replacedAfter.push(error);
      },
    });
  return { launch, closed, errors, replacedAfter, copies: () => copies };
}

describe('openLaunchPack', () => {
  it('opens the bundled pack on the first launch', async () => {
    const pack = await device({ bundled: 9 }).launch();

    expect(pack.reader).toBe('uk v9');
    expect(pack.contentVersion()).toBe(9);
  });

  it('keeps the patched pack when it is newer than the bundled one', async () => {
    const pack = await device({
      bundled: 9,
      patched: { editionId: 'uk', contentVersion: 12 },
    }).launch();

    expect(pack.reader).toBe('uk v12');
    expect(pack.contentVersion()).toBe(12);
  });

  it('puts a newer bundled pack over an older patched one, as after an app update', async () => {
    const phone = device({ bundled: 9, patched: { editionId: 'uk', contentVersion: 7 } });

    const pack = await phone.launch();

    expect(pack.reader).toBe('uk v9');
    expect(phone.closed).toEqual(['uk v7']);
  });

  it('puts the bundled pack over a pack of another Edition', async () => {
    const pack = await device({
      bundled: 9,
      patched: { editionId: 'en', contentVersion: 30 },
    }).launch();

    expect(pack.reader).toBe('uk v9');
  });

  it('opens content updates over the open pack while the Edition switches them on', async () => {
    const phone = device({ bundled: 9, patched: { editionId: 'uk', contentVersion: 12 } });

    expect((await phone.launch()).contentUpdate?.contentVersion()).toBe(12);
    expect((await phone.launch(withContentUpdatesOff())).contentUpdate).toBeUndefined();
    expect(phone.errors).toEqual([]);
  });

  it.each([
    ['a malformed database', () => new Error('database disk image is malformed')],
    [
      'metadata it cannot parse',
      () => z.object({ contentVersion: z.number() }).safeParse({}).error,
    ],
    ['no metadata at all', () => new Error('The pack read no metadata')],
  ])('puts the bundled pack over a patched pack with %s', async (_, failure) => {
    const phone = device({
      bundled: 9,
      patched: { editionId: 'uk', contentVersion: 12 },
      failing: failure(),
    });

    expect((await phone.launch()).reader).toBe('uk v9');
    expect(phone.copies()).toBe(1);
  });

  it('tells what failure the bundled pack was put over, so it is never swallowed', async () => {
    const malformed = new Error('database disk image is malformed');
    const phone = device({
      bundled: 9,
      patched: { editionId: 'uk', contentVersion: 12 },
      failing: malformed,
    });

    await phone.launch();

    expect(phone.replacedAfter).toEqual([malformed]);
  });

  it('tells of no failure when it keeps the patched pack', async () => {
    const phone = device({ bundled: 9, patched: { editionId: 'uk', contentVersion: 12 } });

    await phone.launch();

    expect(phone.replacedAfter).toEqual([]);
  });

  it.each([
    'database is locked',
    'Error code 5: database is locked',
    'database table is locked',
    'SQLITE_BUSY: database is busy',
    'disk I/O error',
    'database or disk is full',
  ])('keeps the patched pack, and rejects, when it fails to open with «%s»', async (message) => {
    const phone = device({
      bundled: 9,
      patched: { editionId: 'uk', contentVersion: 12 },
      failing: new Error(message),
    });

    await expect(phone.launch()).rejects.toThrow(message);
    expect(phone.copies()).toBe(0);
    // The next try opens the patched pack with its Patches.
    expect((await phone.launch()).reader).toBe('uk v12');
  });
});

describe('packFailureIsTransient', () => {
  it.each(['database is locked', 'disk I/O error', 'database or disk is full', 'SQLITE_BUSY'])(
    'reads «%s» as a failure of the moment',
    (message) => {
      expect(packFailureIsTransient(new Error(message))).toBe(true);
    },
  );

  it.each([
    'file is not a database',
    'no such table: metadata',
    'The pack read no metadata',
    'Another Edition',
  ])('reads «%s» as a pack that is missing or broken', (message) => {
    expect(packFailureIsTransient(new Error(message))).toBe(false);
  });
});
