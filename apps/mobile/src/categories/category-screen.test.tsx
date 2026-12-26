import { describe, expect, it, jest } from '@jest/globals';
import type { Schedule } from '@slovo/core';

import { crafts, nature, renderOverComposition, settled } from '../hook-test/test-support';
import { useCategoryScreen } from './category-screen';

/** A Schedule whose runs wait until the test lets the time pass. */
function fakeSchedule() {
  const waiting: { run: () => void; delay: number }[] = [];
  const schedule: Schedule = (run, delay) => {
    const at = { run, delay };
    waiting.push(at);
    return () => {
      waiting.splice(waiting.indexOf(at), 1);
    };
  };
  return {
    schedule,
    delays: () => waiting.map(({ delay }) => delay),
    pass: () => {
      for (const { run } of waiting.splice(0)) run();
    },
  };
}

describe("a Category screen's «У ТЕМАХ»", () => {
  it('shows a tap at once and keeps it in the Mix once the taps settle (1.0 (9))', async () => {
    const time = fakeSchedule();
    const { hook, composition } = await renderOverComposition(
      () => useCategoryScreen('word', nature),
      {},
      { schedule: time.schedule },
    );
    expect(hook.result.current.share).toBe('all');

    await settled(() => {
      hook.result.current.toggleMix();
    });

    expect(hook.result.current.share).toBe('none');
    expect(composition.mix.state.categoryIds).toContain(nature.id);
    expect(time.delays()).toEqual([600]);
    await settled(time.pass);
    expect(composition.mix.state.categoryIds).not.toContain(nature.id);
    expect(hook.result.current.share).toBe('none');
  });

  it('writes nothing for a tap taken back before the taps settle', async () => {
    const time = fakeSchedule();
    const { hook, composition } = await renderOverComposition(
      () => useCategoryScreen('word', nature),
      {},
      { schedule: time.schedule },
    );
    const changes = jest.fn();
    composition.mix.subscribe(changes);

    await settled(() => {
      hook.result.current.toggleMix();
    });
    await settled(() => {
      hook.result.current.toggleMix();
    });
    await settled(time.pass);

    expect(hook.result.current.share).toBe('all');
    expect(changes).not.toHaveBeenCalled();
  });

  it('keeps the last Category shown in as the last before the Mix keeps the taps', async () => {
    const time = fakeSchedule();
    const { hook, composition } = await renderOverComposition(
      () => ({
        nature: useCategoryScreen('word', nature),
        crafts: useCategoryScreen('word', crafts),
      }),
      {},
      { schedule: time.schedule },
    );

    await settled(() => {
      hook.result.current.crafts.toggleMix();
    });
    await settled(() => {
      hook.result.current.nature.toggleMix();
    });
    await settled(time.pass);

    expect(hook.result.current.nature.share).toBe('all');
    expect(composition.mix.state.categoryIds).toEqual([nature.id]);
  });
});
