import { describe, expect, it } from 'vitest';

import { createWordChipsOpened } from '../index';
import { createMemoryUserStatePort, openUserState } from '../user-state/user-state';

/** The count over user-state records that survive between app runs. */
async function openedOver(records: Map<string, string>) {
  const userState = await openUserState({ port: createMemoryUserStatePort(records) });
  return createWordChipsOpened({ userState });
}

describe('the opened Word Chips', () => {
  it('are none on the first launch', async () => {
    expect(await (await openedOver(new Map())).count()).toBe(0);
  });

  it('are counted across a restart', async () => {
    const records = new Map<string, string>();
    await (await openedOver(records)).markOpened();
    await (await openedOver(records)).markOpened();

    expect(await (await openedOver(records)).count()).toBe(2);
  });

  it('are each counted when two open at once', async () => {
    const opened = await openedOver(new Map());
    await Promise.all([opened.markOpened(), opened.markOpened()]);

    expect(await opened.count()).toBe(2);
  });

  it('stop at 3', async () => {
    const opened = await openedOver(new Map([['feed.wordChipsOpened', '2']]));
    await opened.markOpened();
    await opened.markOpened();

    expect(await opened.count()).toBe(3);
  });
});
