import { describe, expect, it } from 'vitest';

import { openComposition, type Composition } from '../index';
import { createMemoryContentPort } from '../testing';
import { fakeClock, testEdition, word } from '../test-support';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { syncs } from '../user-state-schema';

/** Words whose Lemmas sort apart only by the Ukrainian alphabet: г before ґ, е before є, і before ї. */
const words = [
  word('w_gh', { lemma: 'ґанок' }),
  word('w_g', { lemma: 'гай' }),
  word('w_ye', { lemma: 'єдність' }),
  word('w_e', { lemma: 'еліта' }),
  word('w_yi', { lemma: 'їжак' }),
  word('w_i', { lemma: 'іній' }),
];
const content = createMemoryContentPort({ words });
const ukrainian = testEdition({
  languageTraits: { ...testEdition().languageTraits, sortLocale: 'uk' },
});

async function run(records = new Map<string, string>()) {
  const time = fakeClock();
  const app = await openComposition({
    content,
    edition: ukrainian,
    userState: await openUserState({ port: createMemoryUserStatePort(records) }),
    clock: time.clock,
    random: { next: () => 0.25 },
  });
  return { app, time, records };
}

/** Adds the Words to Favorites a minute apart, in the order given. */
async function favor({ app, time }: { app: Composition; time: ReturnType<typeof fakeClock> }) {
  for (const { id } of words) {
    await app.favorites.add(id);
    time.advance(60_000);
  }
}

const ids = (list: readonly { entryId: string }[]) => list.map(({ entryId }) => entryId);

describe('the order of Favorites', () => {
  it('lists the newest first, the oldest first, or by the Edition’s alphabet', async () => {
    const opened = await run();
    await favor(opened);
    const { favorites } = opened.app;

    expect(ids(favorites.inOrder('newest'))).toEqual(ids(favorites.list));
    expect(ids(favorites.inOrder('newest'))).toEqual(['w_i', 'w_yi', 'w_e', 'w_ye', 'w_g', 'w_gh']);
    expect(ids(favorites.inOrder('oldest'))).toEqual(['w_gh', 'w_g', 'w_ye', 'w_e', 'w_yi', 'w_i']);
    expect(ids(favorites.inOrder('alphabet'))).toEqual([
      'w_g',
      'w_gh',
      'w_e',
      'w_ye',
      'w_i',
      'w_yi',
    ]);
  });

  it('gives the same array for an order until the list changes, so a long list is sorted once', async () => {
    const opened = await run();
    await favor(opened);
    const { favorites } = opened.app;

    const first = favorites.inOrder('alphabet');
    expect(favorites.inOrder('alphabet')).toBe(first);
    await favorites.remove('w_g');
    expect(favorites.inOrder('alphabet')).not.toBe(first);
    expect(ids(favorites.inOrder('alphabet'))).not.toContain('w_g');
  });
});

describe('the order the reader picks', () => {
  it('starts as the newest first and is kept on this device alone', async () => {
    const opened = await run();
    expect(opened.app.favorites.order).toBe('newest');
    let told = 0;
    opened.app.favorites.subscribe(() => {
      told += 1;
    });

    await opened.app.favorites.setOrder('alphabet');

    expect(opened.app.favorites.order).toBe('alphabet');
    expect(told).toBe(1);
    expect((await run(opened.records)).app.favorites.order).toBe('alphabet');
    expect(syncs('favoritesOrder')).toBe(false);
  });
});

describe('removing several Favorites', () => {
  it('takes them out in one change and puts them back with the days they were added', async () => {
    const opened = await run();
    await favor(opened);
    const { favorites } = opened.app;
    const before = favorites.list;
    let told = 0;
    favorites.subscribe(() => {
      told += 1;
    });

    const removed = await favorites.removeMany(['w_g', 'w_e', 'w_absent']);

    expect(ids(removed)).toEqual(expect.arrayContaining(['w_g', 'w_e']));
    expect(removed).toHaveLength(2);
    expect(ids(favorites.list)).toEqual(['w_i', 'w_yi', 'w_ye', 'w_gh']);
    expect(told).toBe(1);

    opened.time.advance(3_600_000);
    await favorites.restore(removed);

    expect(favorites.list.map(({ entryId, addedAt }) => [entryId, addedAt])).toEqual(
      before.map(({ entryId, addedAt }) => [entryId, addedAt]),
    );
    expect(told).toBe(2);
  });

  it('keeps the removal and the restore in the user state', async () => {
    const opened = await run();
    await favor(opened);
    const removed = await opened.app.favorites.removeMany(['w_i', 'w_yi']);

    const again = await run(opened.records);
    expect(ids(again.app.favorites.list)).toEqual(['w_e', 'w_ye', 'w_g', 'w_gh']);

    await again.app.favorites.restore(removed);
    const third = await run(opened.records);
    expect(ids(third.app.favorites.list)).toEqual(['w_i', 'w_yi', 'w_e', 'w_ye', 'w_g', 'w_gh']);
  });
});

describe('adding several Entries to a Collection', () => {
  it('adds every one in one change, skipping those already in and ids the Language Pack lacks', async () => {
    const { app } = await run();
    const made = await app.collections.create('Бабусині', 'w_g');
    if (!made.ok) throw new Error('not made');
    let told = 0;
    app.collections.subscribe(() => {
      told += 1;
    });

    const added = await app.collections.addMany(made.collection.id, [
      'w_g',
      'w_e',
      'w_i',
      'w_nope',
    ]);

    expect(added).toBe(2);
    expect(told).toBe(1);
    expect(ids(app.collections.entries(made.collection.id)).sort()).toEqual(['w_e', 'w_g', 'w_i']);
  });
});
