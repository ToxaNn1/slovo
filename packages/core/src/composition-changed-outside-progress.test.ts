import { describe, expect, it, vi } from 'vitest';

import { settle } from './test-support';
import { twoDevices } from './composition-changed-outside.test-support';
import { settingsRecords } from './settings/records';
import { createMemoryUserStatePort, openUserState } from './user-state/user-state';
import { userStateRecords } from './user-state-schema';

/** Two devices whose reader chose a Daily Goal of 10 Words, so a Word Seen earns XP. */
async function withGoal() {
  const devices = await twoDevices();
  await devices.app.xpLog.setDailyGoal(10);
  await devices.other.xpLog.setDailyGoal(10);
  return devices;
}

describe('changedOutside: the XP log and what follows it', () => {
  it('reads the XP of another device again, and the Progress follows it', async () => {
    const { app, other, seeOnApp, seeOnOther } = await withGoal();
    await seeOnApp(0);
    await seeOnOther(1);
    const own = app.xpLog.state.total;
    const others = other.xpLog.state.total;
    expect(own).toBeGreaterThan(0);
    const told = vi.fn();
    app.progress.subscribe(told);

    await app.changedOutside();
    await other.changedOutside();

    expect(app.xpLog.state.total).toBe(own + others);
    expect(other.xpLog.state.total).toBe(own + others);
    expect(app.progress.state.seenToday).toBe(2);
    expect(told).toHaveBeenCalled();
  });

  it('never counts an XP twice, however often it is read again', async () => {
    const { app, seeOnApp, seeOnOther } = await withGoal();
    await seeOnApp();
    await seeOnOther();
    await app.changedOutside();
    const total = app.xpLog.state.total;

    await app.changedOutside();
    await app.changedOutside();

    expect(app.xpLog.state.total).toBe(total);
  });

  it('keeps an XP earned while the XP log is read again', async () => {
    const { app, other, seeOnApp, seeOnOther, hold } = await withGoal();
    await seeOnOther();
    const held = hold(userStateRecords.xpLog.prefix);

    const reading = app.changedOutside();
    await held.reached;
    const seeing = seeOnApp();
    await settle();
    held.release();
    await Promise.all([reading, seeing]);
    await other.changedOutside();

    expect(app.xpLog.state.total).toBeGreaterThan(0);
    expect(app.xpLog.state.total).toBe(other.xpLog.state.total);
  });

  it('celebrates no Level reached and no Daily Goal met on another device', async () => {
    const { app, seeOnOther } = await withGoal();
    const reached = vi.fn();
    const met = vi.fn();
    app.xpLog.onLevelReached(reached);
    app.xpLog.subscribeGoalMet(met);
    for (let card = 0; card < 12; card += 1) await seeOnOther(card);

    await app.changedOutside();

    expect(app.xpLog.state.total).toBeGreaterThan(0);
    expect(reached).not.toHaveBeenCalled();
    expect(met).not.toHaveBeenCalled();
  });

  it('reads the Active Days and the Streak of another device again', async () => {
    const { app, other, seeOnOther } = await withGoal();
    const told = vi.fn();
    app.badges.subscribe(told);
    // Ten Words meet the Daily Goal, which makes today an Active Day.
    for (let card = 0; card < 12; card += 1) await seeOnOther(card);
    expect(other.progress.state.streak).toBe(1);
    expect(app.progress.state.streak).toBe(0);

    await app.changedOutside();

    expect(app.progress.state.streak).toBe(1);
    expect(told).toHaveBeenCalled();
  });

  it('tells the XP log, the Badges and the Progress nothing when nothing changed', async () => {
    const { app, seeOnApp } = await withGoal();
    await seeOnApp();
    // The other device's Daily Goal is read once.
    await app.changedOutside();
    const told = vi.fn();
    for (const module of [app.xpLog, app.badges, app.progress, app.streakBreak])
      module.subscribe(told);

    await app.changedOutside();

    expect(told).not.toHaveBeenCalled();
  });
});

describe('changedOutside: the settings and lists read once', () => {
  it('reads the Word of the Day Archive again', async () => {
    const { app, records } = await twoDevices();
    const told = vi.fn();
    app.wordOfTheDayArchive.subscribe(told);
    const outside = await openUserState({ port: createMemoryUserStatePort(records) });
    await outside.write(userStateRecords.wordOfTheDayArchive.record('2026-10-13').change('w_02'));

    await app.changedOutside();

    expect(app.wordOfTheDayArchive.list.map(({ row }) => row.entryId)).toEqual(['w_02']);
    expect(told).toHaveBeenCalledTimes(1);
    await app.changedOutside();
    expect(told).toHaveBeenCalledTimes(1);
  });

  it("reads the reader's name again", async () => {
    const { app, other } = await twoDevices();
    const told = vi.fn();
    app.readerName.subscribe(told);
    await other.readerName.change('Оксана');

    await app.changedOutside();

    expect(app.readerName.state).toBe('Оксана');
    expect(told).toHaveBeenCalledTimes(1);
  });

  it("keeps the reader's name changed while it is read again", async () => {
    const { app, other, hold } = await twoDevices();
    await other.readerName.change('Оксана');
    const held = hold(settingsRecords.readerName.key);

    const reading = app.changedOutside();
    await held.reached;
    const changing = app.readerName.change('Тарас');
    await settle();
    held.release();
    await Promise.all([reading, changing]);

    expect(app.readerName.state).toBe('Тарас');
  });

  it('reads the Notification times and the sound again', async () => {
    const { app, other } = await twoDevices();
    const told = vi.fn();
    app.notifications.subscribe(told);
    await other.notifications.setOn(false);
    await other.notifications.setSound(false);

    await app.changedOutside();

    expect(app.notifications.state.times).toEqual({ kind: 'off' });
    expect(app.notifications.state.sound).toBe(false);
    expect(told).toHaveBeenCalled();
    // Switched on again, the times the other device kept come back.
    await app.notifications.setOn(true);
    expect(app.notifications.state.times.kind).toBe('on');
  });

  it('needs no read of the Recent queries: each list reads the user state', async () => {
    const { app, other } = await twoDevices();
    await other.recentQueries.resultOpened('сумирний');

    expect(await app.recentQueries.list()).toEqual(['сумирний']);
  });
});
