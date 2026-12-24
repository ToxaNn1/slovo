import { describe, expect, it, vi } from 'vitest';

import type { Composition } from './index';
import { openUserState, createMemoryUserStatePort } from './user-state/user-state';
import { userStateRecords } from './user-state-schema';
import { settle } from './test-support';
import { twoDevices } from './composition-changed-outside.test-support';

const favoriteIds = (app: Composition) => app.favorites.list.map(({ entryId }) => entryId).sort();
const cardIds = (app: Composition) => app.feed.cards.map((card) => card.entryId);

/** A Word on a card of the Feed past the one on screen. */
function laterCard(app: Composition): string {
  const entryId = cardIds(app).at(-1);
  if (entryId === undefined) throw new Error('The Feed has no card');
  return entryId;
}

describe('changedOutside', () => {
  it('reads Favorites again and tells their subscribers', async () => {
    const { app, other } = await twoDevices();
    await app.favorites.add('w_01');
    const told = vi.fn();
    app.favorites.subscribe(told);

    await other.favorites.add('w_03');
    await app.changedOutside();

    expect(favoriteIds(app)).toEqual(['w_01', 'w_03']);
    expect(told).toHaveBeenCalled();
  });

  it('keeps a Favorite added while Favorites are read again', async () => {
    const { app, other, hold } = await twoDevices();
    await other.favorites.add('w_03');
    const held = hold(userStateRecords.favorites.prefix);

    const reading = app.changedOutside();
    await held.reached;
    const adding = app.favorites.add('w_05');
    await settle();
    held.release();
    await Promise.all([reading, adding]);

    expect(favoriteIds(app)).toEqual(['w_03', 'w_05']);
  });

  it('tells no one when nothing it shows changed', async () => {
    const { app } = await twoDevices();
    await app.favorites.add('w_01');
    const told = vi.fn();
    for (const module of [
      app.favorites,
      app.hiddenEntries,
      app.knowledge,
      app.mood,
      app.collections,
      app.mix,
      app.history,
      app.game,
    ])
      module.subscribe(told);

    await app.changedOutside();

    expect(told).not.toHaveBeenCalled();
  });

  it('reads the Hidden Entries again, and the Feed follows them', async () => {
    const { app, other } = await twoDevices();
    await app.onboarding.finish();
    const entryId = laterCard(app);

    await other.hide({ kind: 'entry', entryId });
    await app.changedOutside();

    expect(app.hiddenEntries.has(entryId)).toBe(true);
    expect(cardIds(app)).not.toContain(entryId);
  });

  it('reads the records at once under the open onboarding, and the Feed follows them once it ends', async () => {
    const writeWidgetSnapshot = vi.fn();
    const { app, other } = await twoDevices(writeWidgetSnapshot);
    const entryId = laterCard(app);

    await other.hide({ kind: 'entry', entryId });
    await app.changedOutside();
    await app.changedOutside();
    await app.onboarding.next();

    expect(app.hiddenEntries.has(entryId)).toBe(true);
    expect(cardIds(app)).toContain(entryId);
    expect(writeWidgetSnapshot).toHaveBeenCalledTimes(1);

    await app.onboarding.finish();
    await vi.waitFor(() => {
      expect(cardIds(app)).not.toContain(entryId);
      expect(writeWidgetSnapshot).toHaveBeenCalledTimes(2);
    });
  });

  it('follows a change of the open onboarding at once when the read before it changed nothing', async () => {
    const { app } = await twoDevices();
    const entryId = laterCard(app);

    await app.changedOutside();
    await app.hiddenEntries.hide(entryId);

    expect(cardIds(app)).not.toContain(entryId);
  });

  it('keeps an Entry hidden while the Hidden Entries are read again', async () => {
    const { app, other, hold } = await twoDevices();
    await other.hide({ kind: 'entry', entryId: 'w_04' });
    const held = hold(userStateRecords.hiddenEntries.prefix);

    const reading = app.changedOutside();
    await held.reached;
    const hiding = app.hiddenEntries.hide('w_06');
    await settle();
    held.release();
    await Promise.all([reading, hiding]);

    expect(app.hiddenEntries.list.map(({ entryId }) => entryId).sort()).toEqual(['w_04', 'w_06']);
  });

  it('reads the Knowledge Marks again, a Game answer of another device among them', async () => {
    const { app, other } = await twoDevices();
    const told = vi.fn();
    app.knowledge.subscribe(told);

    await other.knowledge.set('w_02', 'known');
    await app.changedOutside();

    expect(app.knowledge.isKnown('w_02')).toBe(true);
    expect(told).toHaveBeenCalled();
  });

  it('keeps a Knowledge Mark set while the marks are read again', async () => {
    const { app, other, hold } = await twoDevices();
    await other.knowledge.set('w_02', 'known');
    const held = hold(userStateRecords.knowledge.prefix);

    const reading = app.changedOutside();
    await held.reached;
    const setting = app.knowledge.set('w_07', 'known');
    await settle();
    held.release();
    await Promise.all([reading, setting]);

    expect([app.knowledge.isKnown('w_02'), app.knowledge.isKnown('w_07')]).toEqual([true, true]);
  });

  it("reads today's Mood again", async () => {
    const { app, other } = await twoDevices();
    const [mood] = app.mood.moods;
    if (mood === undefined) throw new Error('The test Edition has no Mood');

    await other.mood.choose(mood.id);
    await app.changedOutside();

    expect(app.mood.today).toEqual({ state: 'chosen', mood });
  });

  it('keeps a Mood chosen while the Mood is read again', async () => {
    const { app, other, hold } = await twoDevices();
    const [first, second] = app.mood.moods;
    if (first === undefined || second === undefined)
      throw new Error('The test Edition needs two Moods');
    await other.mood.choose(first.id);
    const held = hold(userStateRecords.checkIns.prefix);

    const reading = app.changedOutside();
    await held.reached;
    const choosing = app.mood.choose(second.id);
    await settle();
    held.release();
    await Promise.all([reading, choosing]);

    expect(app.mood.today).toEqual({ state: 'chosen', mood: second });
  });

  it('reads the Collections again', async () => {
    const { app, other } = await twoDevices();
    const made = await other.collections.create('Від іншого', 'w_01');
    if (!made.ok) throw new Error('Not created');

    await app.changedOutside();

    expect(app.collections.list.map(({ name }) => name)).toEqual(['Від іншого']);
    expect(app.collections.has(made.collection.id, 'w_01')).toBe(true);
  });

  it('restores a Collection deleted before the read, as its undo does', async () => {
    const { app, other } = await twoDevices();
    const made = await app.collections.create('Своя', 'w_02');
    if (!made.ok) throw new Error('Not created');
    const deleted = await app.collections.delete(made.collection.id);
    if (deleted === undefined) throw new Error('Not deleted');

    await other.favorites.add('w_03');
    await app.changedOutside();
    await app.collections.restore(deleted);

    expect(app.collections.list.map(({ name }) => name)).toEqual(['Своя']);
    expect(app.collections.has(made.collection.id, 'w_02')).toBe(true);
  });

  it('keeps a Collection made while the Collections are read again', async () => {
    const { app, other, hold } = await twoDevices();
    await other.collections.create('Від іншого');
    const held = hold(userStateRecords.collections.prefix);

    const reading = app.changedOutside();
    await held.reached;
    const making = app.collections.create('Своя');
    await settle();
    held.release();
    await Promise.all([reading, making]);

    expect(app.collections.list.map(({ name }) => name).sort()).toEqual(['Від іншого', 'Своя']);
  });

  it('reads the Mix again', async () => {
    const { app, other } = await twoDevices();

    await other.mix.setQuickQuestionEvery(6);
    await app.changedOutside();

    expect(app.mix.quickQuestionEveryInEffect()).toBe(6);
  });

  it('keeps a Quick Question choice made while the Mix is read again', async () => {
    const { app, other, hold } = await twoDevices();
    await other.mix.setQuickQuestionEvery(6);
    const held = hold(userStateRecords.mixQuickQuestion.key);

    const reading = app.changedOutside();
    await held.reached;
    const choosing = app.mix.setQuickQuestionEvery(10);
    await settle();
    held.release();
    await Promise.all([reading, choosing]);

    expect(app.mix.quickQuestionEveryInEffect()).toBe(10);
  });

  it('reads the Rarity Range again, and keeps one set while it is read', async () => {
    const { app, other, hold } = await twoDevices();
    await other.rarityRange.set({ from: 1, to: 3 });
    await app.changedOutside();
    expect(app.rarityRange.state).toEqual({ from: 1, to: 3 });

    await other.rarityRange.set({ from: 2, to: 3 });
    const held = hold(userStateRecords.rarityRange.key);
    const reading = app.changedOutside();
    await held.reached;
    const setting = app.rarityRange.set({ from: 1, to: 4 });
    await settle();
    held.release();
    await Promise.all([reading, setting]);

    expect(app.rarityRange.state).toEqual({ from: 1, to: 4 });
  });

  it('keeps the History cleared while it is read again', async () => {
    const { app, other, hold, seeOnOther } = await twoDevices();
    await seeOnOther();
    expect(other.history.list).not.toEqual([]);
    const held = hold(userStateRecords.history.prefix);

    const reading = app.changedOutside();
    await held.reached;
    const clearing = app.history.clear();
    await settle();
    held.release();
    await Promise.all([reading, clearing]);

    expect(app.history.list).toEqual([]);
  });

  it('reads the History again', async () => {
    const { app, other, seeOnOther } = await twoDevices();

    await seeOnOther();
    const seen = other.history.list.map(({ entryId }) => entryId);
    await app.changedOutside();

    expect(seen).not.toEqual([]);
    expect(app.history.list.map(({ entryId }) => entryId)).toEqual(seen);
  });

  it("reads the Game's Best results again once the Game in play ends", async () => {
    const { app, records } = await twoDevices();
    const offer = app.game.state.modes.find((mode) => !('planning' in mode));
    if (offer === undefined) throw new Error('No Game Mode to play');
    await app.game.start(offer.modeId);
    expect(app.game.state.current).toBeDefined();

    const outside = await openUserState({ port: createMemoryUserStatePort(records) });
    await outside.write(userStateRecords.gameBest.record(offer.modeId).change(99));
    await app.changedOutside();
    expect(app.game.state.bestResults[offer.modeId]).toBeUndefined();

    const ended = new Promise<void>((resolve) => {
      app.game.subscribe(() => {
        if (app.game.state.current === undefined) resolve();
      });
    });
    app.game.leave();
    await ended;
    await vi.waitFor(() => {
      expect(app.game.state.bestResults[offer.modeId]).toBe(99);
    });
  });

  it('reads the rest after a read that fails, writes the Snapshot and rejects with the error', async () => {
    const writeWidgetSnapshot = vi.fn();
    const { app, other, fail, seeOnOther } = await twoDevices(writeWidgetSnapshot);
    await other.favorites.add('w_03');
    await seeOnOther();
    fail(userStateRecords.favorites.prefix);

    await expect(app.changedOutside()).rejects.toThrow(/could not list/);

    expect(app.history.list).toHaveLength(1);
    expect(writeWidgetSnapshot).toHaveBeenCalledTimes(1);
    expect(favoriteIds(app)).toEqual([]);
    await app.changedOutside();
    expect(favoriteIds(app)).toEqual(['w_03']);
  });

  it('writes the Widget Snapshot after a read that changed something, and only then', async () => {
    const writeWidgetSnapshot = vi.fn();
    const { app, other } = await twoDevices(writeWidgetSnapshot);

    await app.changedOutside();
    expect(writeWidgetSnapshot).not.toHaveBeenCalled();

    await other.favorites.add('w_03');
    await app.changedOutside();
    expect(writeWidgetSnapshot).toHaveBeenCalledTimes(1);
    expect(writeWidgetSnapshot).toHaveBeenCalledWith(app.widget);
  });
});
