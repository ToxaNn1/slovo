import { describe, expect, it } from 'vitest';

import type { Composition } from './index';
import { openUserState, createMemoryUserStatePort } from './user-state/user-state';
import { userStateRecords } from './user-state-schema';
import { twoDevices } from './composition-changed-outside/test-support';

const { cycle: cycleRecord, seen: seenRecords } = userStateRecords;

/** The user state over the records, as a sync pull writes it behind a device's back. */
const storeOf = (records: Map<string, string>) =>
  openUserState({ port: createMemoryUserStatePort(records) });

/** Writes the Account's Cycle and its Seen marks into the records, as a pull does. */
async function pull(
  records: Map<string, string>,
  cycle: { id: number; seed: number },
  seenIds: readonly string[],
): Promise<void> {
  const store = await storeOf(records);
  await store.write(
    new Map([
      ...cycleRecord.change(cycle),
      ...seenIds.flatMap((id) => [...seenRecords.record(id).change(cycle.id)]),
    ]),
  );
}

/** Reads the Feed card by card, each long enough to be Seen, up to the end-of-Cycle card or `most` cards; the ids of the Entries read. */
async function readFeed(
  app: Composition,
  see: (card: number) => Promise<void>,
  most = 30,
): Promise<string[]> {
  const read: string[] = [];
  for (let position = 0; position < most; position += 1) {
    const card = app.feed.cards[position];
    if (card === undefined || card.kind === 'end-of-cycle') break;
    await see(position);
    if (card.entryId !== undefined) read.push(card.entryId);
  }
  return read;
}

describe('changedOutside: the Cycle', () => {
  it("takes the Account's further Cycle and its Seen marks from a pull", async () => {
    const { app, records, seeOnApp } = await twoDevices();
    await app.onboarding.finish();
    const seenInAccount = ['w_00', 'w_01', 'w_02', 'w_03', 'w_04'];

    await pull(records, { id: 3, seed: 12345 }, seenInAccount);
    await app.changedOutside();
    const read = await readFeed(app, seeOnApp, 15);

    // The cards already on screen before the pull may stay; none after it comes back.
    const later = read.slice(app.feed.startPosition + 3);
    expect(later.filter((id) => seenInAccount.includes(id))).toEqual([]);
    const store = await storeOf(records);
    expect((await store.read(cycleRecord))?.id).toBe(3);
    const marks = [...(await store.list(seenRecords)).values()];
    expect(marks.length).toBeGreaterThan(seenInAccount.length);
    expect(marks.every((seenIn) => seenIn === 3)).toBe(true);
  });

  it('never shows again an Entry another device Seen in the same Cycle', async () => {
    const { app, records, seeOnApp } = await twoDevices();
    await app.onboarding.finish();
    const store = await storeOf(records);
    const cycle = await store.read(cycleRecord);
    if (cycle === undefined) throw new Error('No Cycle was written');
    const shown = new Set(app.feed.cards.map(({ entryId }) => entryId));
    const seenElsewhere = Array.from(
      { length: 20 },
      (_, index) => `w_${String(index).padStart(2, '0')}`,
    ).find((id) => !shown.has(id));
    if (seenElsewhere === undefined) throw new Error('Every Word is on a card');

    await pull(records, cycle, [seenElsewhere]);
    await app.changedOutside();
    const read = await readFeed(app, seeOnApp);

    expect(read).not.toContain(seenElsewhere);
  });

  it('takes, at the end of its Cycle, the next Cycle another device started, and keeps its Seen marks', async () => {
    // Over the tracked user state, as the app opens it: a lower Seen mark is dropped there.
    const { app, other, records, seeOnApp, seeOnOther } = await twoDevices(undefined, {
      tracked: true,
    });
    await app.onboarding.finish();
    await other.onboarding.finish();
    // The other device reads its whole Cycle 1, starts Cycle 2 and Sees its first Entries.
    await readFeed(other, seeOnOther);
    const endCard = other.feed.cards.findIndex(({ kind }) => kind === 'end-of-cycle');
    await seeOnOther(endCard);
    await seeOnOther(endCard + 1);
    await seeOnOther(endCard + 2);
    const store = await storeOf(records);
    const started = await store.read(cycleRecord);
    const seenInTwo = [...(await store.list(seenRecords))].filter(([, seenIn]) => seenIn === 2);
    expect(started?.id).toBe(2);
    expect(seenInTwo.length).toBeGreaterThan(0);

    // This device, never told of the pull, reads to the end of its Cycle 1 and goes on.
    await readFeed(app, seeOnApp);
    const appEnd = app.feed.cards.findIndex(({ kind }) => kind === 'end-of-cycle');
    await seeOnApp(appEnd);
    await seeOnApp(appEnd + 1);

    expect(await store.read(cycleRecord)).toEqual(started);
    for (const [id] of seenInTwo) expect(await store.read(seenRecords.record(id))).toBe(2);
  });
});
