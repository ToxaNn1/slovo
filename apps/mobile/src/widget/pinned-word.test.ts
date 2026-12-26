import { describe, expect, it } from 'vitest';

import { togglePinnedWord, type PinnableWidget } from './pinned-word';

/** The Core's widget in memory, with every step it was asked in order. */
function fakeWidget(pinned: string | undefined) {
  const steps: string[] = [];
  let now = pinned;
  const widget: PinnableWidget = {
    pin(entryId) {
      steps.push(`pin ${entryId}`);
      now = entryId;
      return Promise.resolve();
    },
    unpin() {
      steps.push('unpin');
      now = undefined;
      return Promise.resolve();
    },
    pinned() {
      return Promise.resolve(
        now === undefined ? undefined : { entryId: now, until: new Date('2026-12-26T19:00:00Z') },
      );
    },
  };
  return { widget, steps };
}

describe("the «⋯» sheet's Pinned Word item", () => {
  it('pins the Entry, then writes the Widget Snapshot, and answers it pinned', async () => {
    const { widget, steps } = fakeWidget(undefined);

    const pinned = await togglePinnedWord(widget, 'w_1', () => steps.push('write'));

    expect(steps).toEqual(['pin w_1', 'write']);
    expect(pinned).toBe(true);
  });

  it('pins another Entry in place of the one pinned before', async () => {
    const { widget, steps } = fakeWidget('w_2');

    expect(await togglePinnedWord(widget, 'w_1', () => steps.push('write'))).toBe(true);
    expect(steps).toEqual(['pin w_1', 'write']);
  });

  it('unpins the Pinned Word, then writes the Widget Snapshot, and answers it not pinned', async () => {
    const { widget, steps } = fakeWidget('w_1');

    const pinned = await togglePinnedWord(widget, 'w_1', () => steps.push('write'));

    expect(steps).toEqual(['unpin', 'write']);
    expect(pinned).toBe(false);
  });
});
