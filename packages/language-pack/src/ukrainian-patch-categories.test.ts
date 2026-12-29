import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { categoryAlone, type Word } from '@slovo/contracts';
import { PATCH_FORMAT, type Patch } from '@slovo/contracts/api';
import { openComposition, type Clock, type Random, type TrackedUserState } from '@slovo/core';
import { seedUserState } from '@slovo/core/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { applyPatch, openLanguagePack, type NodeLanguagePack } from './index';
import { buildUkrainianPack, ukrainian, ukrainianFolder, ukrainianSnapshot } from './test-support';

// A Category new to the Edition reaching an installed app by a Patch (#2685):
// the device's pack was built before «Якості й ознаки», and the Mix, the Category
// screen and the Feed of the Core read it once the Patch is applied.

const NEW_CATEGORY = 'qualities';

const snapshot = ukrainianSnapshot();
// A Patch carries each Category without its Subcategories (ADR 0239).
const categories = ukrainianFolder.config.categories.map(categoryAlone);
const { correctionCategories } = ukrainianFolder.config;
let dir: string;
let pack: NodeLanguagePack;

const clock: Clock = {
  now: () => new Date('2026-12-11T09:00:00+02:00'),
  timeZone: () => 'Europe/Kyiv',
};
const random: Random = { next: () => 0.5 };

const live = snapshot.words.find((word) => !word.retired && word.categoryId !== NEW_CATEGORY);
if (live === undefined) throw new Error('The UA snapshot has no live Word');
/** A Word the editor moved into the new Category. */
const moved: Word = { ...live, categoryId: NEW_CATEGORY };

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'slovo-patch-categories-'));
  const built = join(dir, 'built.db');
  if (!buildUkrainianPack(built).ok) throw new Error('No UA pack');
  const file = join(dir, 'device.db');
  copyFileSync(built, file);
  // The pack of a build before the Category: its list lacks it.
  const db = new DatabaseSync(file);
  db.prepare('DELETE FROM categories WHERE id = ?').run(NEW_CATEGORY);
  db.close();
  pack = openLanguagePack(file, { writable: true });
});

afterAll(() => {
  pack.close();
  rmSync(dir, { recursive: true, force: true });
});

const open = (userState: TrackedUserState) =>
  openComposition({ content: pack, edition: ukrainian, userState, clock, random });

const patch: Patch = {
  editionId: snapshot.editionId,
  since: snapshot.contentVersion,
  contentVersion: snapshot.contentVersion + 1,
  patchFormat: PATCH_FORMAT,
  words: [moved],
  idioms: [],
  corrections: [],
  tips: [],
  synonymRows: [],
  curatedCollections: [],
  crosswordDays: [],
  mediaBase: 'https://media.slovo.test',
  recordings: [],
  illustrations: [],
  categories,
  correctionCategories,
};

describe('a Category new to the Edition, brought by a Patch', () => {
  it('joins the Mix with its Words, opens on its Category screen and reaches the Feed', async () => {
    const userState = await seedUserState();
    const before = await open(userState);
    const idsBefore = before.mix.state.allCategories.map(({ id }) => id);
    expect(idsBefore).not.toContain(NEW_CATEGORY);
    expect(before.mix.state.categoryIds).toEqual(idsBefore);

    await applyPatch(pack.writer, patch, '"with-categories"');

    const after = await open(userState);
    const { allCategories, categoryIds } = after.mix.state;
    // Every Category with a live Word, the new one among them; the Mix offers no empty one.
    const filled = new Set(
      [...snapshot.words, moved].flatMap(({ retired, categoryId }) => (retired ? [] : categoryId)),
    );
    const offered = categories.filter(({ id }) => filled.has(id));
    expect(offered.length).toBeLessThan(categories.length);
    expect(allCategories).toEqual(offered);
    expect(allCategories.find(({ id }) => id === NEW_CATEGORY)?.displayName).toBe(
      'Якості й ознаки',
    );
    expect(categoryIds).toEqual(offered.map(({ id }) => id));
    expect((await after.categoryEntries('word', NEW_CATEGORY)).map(({ id }) => id)).toEqual([
      moved.id,
    ]);

    // The new Category alone in the Mix: its Word is the Feed's.
    await after.mix.setCategories(
      categoryIds.filter((id) => id !== NEW_CATEGORY),
      false,
    );
    const onlyNew = await open(userState);
    expect(onlyNew.mix.state.categoryIds).toEqual([NEW_CATEGORY]);
    expect(onlyNew.feed.cards.flatMap((card) => card.entryId ?? [])).toContain(moved.id);
  });
});
