import { describe, expect, it, jest } from '@jest/globals';
import type { Word } from '@slovo/contracts';
import { createFakeBackend, createMemoryContentPort, seedUserState } from '@slovo/core/testing';

import { compositionOpening } from './composition';
import { editionAtLaunch as edition } from './edition/edition-at-launch';
import { opened, packWithMedia } from './shell/test-support';

// A phone that never answered the notification prompt, so the composition plans nothing on the device.
jest.mock('./notifications/device-notifications', () => {
  const { createNotificationScheduler } = jest.requireActual<
    typeof import('./notifications/notification-scheduler')
  >('./notifications/notification-scheduler');
  return {
    deviceNotificationScheduler: createNotificationScheduler(undefined, {
      inExpoGo: false,
      now: () => new Date(),
      wait: () => Promise.resolve(),
    }),
  };
});

const categoryId = 'nature';

function word(id: string): Word {
  return {
    kind: 'word',
    id,
    lemma: id,
    stress: [],
    partOfSpeech: 'noun',
    primaryDefinition: 'A meaning.',
    extraDefinitions: [],
    examples: [],
    synonyms: [],
    antonyms: [],
    registers: [],
    categoryId,
    rarity: 3,
    sources: [{ title: 'Test source' }],
    correctionIds: [],
    outOfGame: false,
    retired: false,
  };
}

const clock = { now: () => new Date('2026-10-13T09:00:00Z'), timeZone: () => 'Europe/Kyiv' };

/** The composition of the app run over a user state whose writes the test can hold. */
async function openingOverHeldWrites() {
  const held: (() => void)[] = [];
  let holding = false;
  const stored = await seedUserState({}, { clock });
  const userState: typeof stored = {
    ...stored,
    async write(changes) {
      if (holding) await new Promise<void>((resolve) => held.push(resolve));
      return stored.write(changes);
    },
  };
  const bundled = await packWithMedia().opened();
  const content = createMemoryContentPort({
    categories: [{ id: categoryId, displayName: 'Природа', description: 'Природа.', tone: 'loud' }],
    words: Array.from({ length: 10 }, (_, index) => word(`w_${String(index)}`)),
  });
  const opening = compositionOpening({
    languagePack: opened({ ...bundled, reader: { ...bundled.reader, ...content } }),
    ports: opened({
      backend: createFakeBackend().backend,
      clock,
      schedule: () => () => undefined,
      random: { next: () => 0.5 },
      userState,
      edition,
      consent: { asks: () => false },
      writeWidgetSnapshot: () => undefined,
    }),
    account: undefined,
  });
  return {
    opening,
    hold: () => (holding = true),
    release: () => {
      holding = false;
      for (const resolve of held.splice(0)) resolve();
    },
    held: () => held.length,
  };
}

describe('the composition of the app run, reopened', () => {
  it('reads a Favorite added through the composition it closed', async () => {
    const { opening } = await openingOverHeldWrites();
    const before = await opening.opened();
    await opening.reopen();

    await before.favorites.add('w_3');
    const latest = await opening.latest();

    expect(latest).not.toBe(before);
    expect(latest.favorites.has('w_3')).toBe(true);
  });

  it('reads a Favorite whose write began before the reopen and ended after it', async () => {
    const { opening, hold, release, held } = await openingOverHeldWrites();
    const before = await opening.opened();
    hold();
    const added = before.favorites.add('w_4');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(held()).toBe(1);
    await opening.reopen();
    release();
    await added;
    const latest = await opening.latest();

    expect(latest.favorites.has('w_4')).toBe(true);
  });
});
