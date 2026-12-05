import { onTestFinished, describe, expect, it } from 'vitest';

import { createDatabase } from '../database/database';
import { collectionLinks, favoritesAdds } from '../database/schema';
import { importedDatabases, signedInAdmin, silentLogger, testApp } from '../test-support';

const importedDatabase = importedDatabases();

/** A backend on a database of its own with the Editions' content, and an Адмін signed in to it. */
async function contentBackend() {
  const own = await importedDatabase();
  onTestFinished(() => own.drop());
  const database = createDatabase(own.url, silentLogger);
  onTestFinished(() => database.close());
  const app = testApp({ database });
  await signedInAdmin(app, 'owner');
  const { client } = await signedInAdmin(app, 'admin');
  const words = (await app.client.content.snapshot({ editionId: 'uk' })).words;
  const [one, two, three] = words;
  if (one === undefined || two === undefined || three === undefined) {
    throw new Error('too few Words');
  }
  return { app, client, database, words: [one, two, three] as const };
}

describe('the weekly Favorites adds on «Вміст»', () => {
  it('names the Words most added in each week of the period by their Lemma, the newest week first', async () => {
    const { client, database, words } = await contentBackend();
    const [one, two, three] = words;
    await database.db.insert(favoritesAdds).values([
      // The week before the period, and the week the period starts inside.
      { editionId: 'uk', week: '2026-10-19', entryId: one.id, adds: 9 },
      { editionId: 'uk', week: '2026-10-26', entryId: one.id, adds: 2 },
      { editionId: 'uk', week: '2026-10-26', entryId: two.id, adds: 5 },
      { editionId: 'uk', week: '2026-11-02', entryId: three.id, adds: 4 },
      // An Idiom is added, but it is no Word.
      { editionId: 'uk', week: '2026-11-02', entryId: 'i_notaword', adds: 7 },
      // A week after the period.
      { editionId: 'uk', week: '2026-11-09', entryId: two.id, adds: 3 },
    ]);

    const answer = await client.admin.analyticsFavoritesAdds({
      editionId: 'uk',
      from: '2026-11-01',
      to: '2026-11-07',
    });

    expect(answer).toEqual({
      weeks: [
        { week: '2026-11-02', words: [{ entryId: three.id, lemma: three.lemma, adds: 4 }] },
        {
          week: '2026-10-26',
          words: [
            { entryId: two.id, lemma: two.lemma, adds: 5 },
            { entryId: one.id, lemma: one.lemma, adds: 2 },
          ],
        },
      ],
    });
    expect(
      await client.admin.analyticsFavoritesAdds({
        editionId: 'all',
        from: '2026-11-01',
        to: '2026-11-07',
      }),
    ).toEqual(answer);
  });

  it('answers no week when nobody added a Word in the period', async () => {
    const { client } = await contentBackend();

    await expect(
      client.admin.analyticsFavoritesAdds({
        editionId: 'uk',
        from: '2026-11-01',
        to: '2026-11-07',
      }),
    ).resolves.toEqual({ weeks: [] });
  });

  it('names at most 5 Words of a week, the most added first', async () => {
    const { client, database, app } = await contentBackend();
    const words = (await app.client.content.snapshot({ editionId: 'uk' })).words.slice(0, 7);
    await database.db.insert(favoritesAdds).values(
      words.map(({ id }, at) => ({
        editionId: 'uk',
        week: '2026-11-02',
        entryId: id,
        adds: at + 1,
      })),
    );

    const { weeks } = await client.admin.analyticsFavoritesAdds({
      editionId: 'uk',
      from: '2026-11-02',
      to: '2026-11-08',
    });

    expect(weeks[0]?.words.map(({ adds }) => adds)).toEqual([7, 6, 5, 4, 3]);
  });
});

describe('the Collection Links on «Вміст»', () => {
  const link = (id: string, name: string, entryIds: string[], createdAt: string) => ({
    id,
    editionId: 'uk',
    name,
    entryIds,
    createdAt: new Date(createdAt),
  });

  it('lists the name, the number of Entries and the date of each link, newest first, with no Entry id', async () => {
    const { client, database } = await contentBackend();
    await database.db
      .insert(collectionLinks)
      .values([
        link('aaaaaaaaa1', 'Осінь', ['w_one', 'w_two'], '2026-11-01T10:00:00Z'),
        link('aaaaaaaaa2', 'Море', ['w_three'], '2026-11-03T10:00:00Z'),
        { ...link('aaaaaaaaa3', 'Чуже', ['w_one'], '2026-11-04T10:00:00Z'), editionId: 'xx' },
      ]);

    const answer = await client.admin.collectionLinks({ editionId: 'uk' });

    expect(answer).toEqual({
      links: [
        { name: 'Море', entries: 1, createdAt: '2026-11-03T10:00:00.000Z' },
        { name: 'Осінь', entries: 2, createdAt: '2026-11-01T10:00:00.000Z' },
      ],
      total: 2,
    });
    expect(JSON.stringify(answer)).not.toMatch(/w_one|aaaaaaaaa/);
  });

  it('pages the links, 50 to a page', async () => {
    const { client, database } = await contentBackend();
    await database.db
      .insert(collectionLinks)
      .values(
        Array.from({ length: 51 }, (_, at) =>
          link(
            `p${String(at).padStart(9, '0')}`,
            `Добірка ${String(at)}`,
            ['w_one'],
            new Date(Date.UTC(2026, 10, 1, 0, at)).toISOString(),
          ),
        ),
      );

    const first = await client.admin.collectionLinks({ editionId: 'all' });
    const second = await client.admin.collectionLinks({ editionId: 'all', page: 2 });

    expect(first.links).toHaveLength(50);
    expect(first.links[0]?.name).toBe('Добірка 50');
    expect(second).toEqual({
      links: [{ name: 'Добірка 0', entries: 1, createdAt: '2026-11-01T00:00:00.000Z' }],
      total: 51,
    });
  });
});

describe('the «Вміст» lists', () => {
  it('answer 404 for an Edition the backend does not serve', async () => {
    const { client } = await contentBackend();

    await expect(
      client.admin.analyticsFavoritesAdds({
        editionId: 'xx',
        from: '2026-11-01',
        to: '2026-11-07',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(client.admin.collectionLinks({ editionId: 'xx' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
