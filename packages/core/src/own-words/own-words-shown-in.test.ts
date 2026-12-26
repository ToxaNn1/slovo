import { describe, expect, it } from 'vitest';

import { openComposition } from '../index';
import { analyticsInto, fakeClock, testEdition, word } from '../test-support';
import { createMemoryContentPort } from '../testing';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { OWN_WORD_PLACES } from './own-words';

async function run({
  records = new Map<string, string>(),
  off = [] as readonly string[],
  sent = [] as unknown[],
} = {}) {
  let seed = 0;
  const userState = await openUserState({ port: createMemoryUserStatePort(records) });
  const app = await openComposition({
    content: createMemoryContentPort({ words: [word('w_one'), word('w_two')] }),
    edition: testEdition({ isFeatureEnabled: (feature) => !off.includes(feature) }),
    userState,
    clock: fakeClock('2026-10-19T09:00:00.000Z').clock,
    random: { next: () => (seed = (seed + 0.137) % 1) },
    analytics: analyticsInto({
      track: (event, properties) => void sent.push([event, properties]),
      stop: () => undefined,
    }),
  });
  return { app, records, sent, userState };
}
const draft = { text: 'накастлик', meaning: 'Тумбочка біля ліжка.', partOfSpeech: 'noun' } as const;

describe('where Own Words are shown', () => {
  it('is nowhere until the reader turns a place on, each on its own and kept', async () => {
    const { app, records } = await run();
    await app.ownWords.add(draft);
    for (const place of OWN_WORD_PLACES) expect(app.ownWords.shownIn(place)).toEqual([]);

    await app.ownWords.setPlace('feed', true);

    const next = (await run({ records })).app.ownWords;
    expect(next.places).toEqual({ feed: true, games: false, widget: false, notifications: false });
    expect(next.shownIn('feed')).toMatchObject([{ text: 'накастлик' }]);
    expect(next.shownIn('notifications')).toEqual([]);
  });

  it('empties the place and tells the subscribers once it is turned off', async () => {
    const { app } = await run();
    await app.ownWords.add(draft);
    await app.ownWords.setPlace('notifications', true);
    const seen: number[] = [];
    app.ownWords.subscribe(() => seen.push(app.ownWords.shownIn('notifications').length));

    await app.ownWords.setPlace('notifications', false);

    expect(seen).toEqual([0]);
  });

  it('takes a place turned on by another device', async () => {
    const { app, userState } = await run();
    await app.ownWords.add(draft);
    let told = 0;
    app.ownWords.subscribe(() => (told += 1));
    await userState.write(userStateRecords.ownWordsInGames.change(true));

    await app.changedOutside();

    expect(app.ownWords.shownIn('games')).toHaveLength(1);
    expect(told).toBe(1);
  });

  it('shows nothing with `ownWords` off, and the choice is not lost', async () => {
    const { app, records } = await run();
    await app.ownWords.add(draft);
    await app.ownWords.setPlace('widget', true);

    expect((await run({ records, off: ['ownWords'] })).app.ownWords.shownIn('widget')).toEqual([]);
    expect((await run({ records })).app.ownWords.shownIn('widget')).toHaveLength(1);
  });

  it('tells Analytics the switch alone, never a word', async () => {
    const { app, sent } = await run();
    await app.ownWords.add(draft);
    await app.ownWords.setPlace('feed', true);

    const told = JSON.stringify(sent);
    expect(told).toContain('ownWordsInFeed');
    expect(told).not.toContain('накастлик');
    expect(told).not.toContain('Тумбочка');
  });
});
