import type { WidgetWish } from '@slovo/contracts';
import { describe, expect, it, vi } from 'vitest';

import {
  TAKEN_WIDGET_WISHES_FILE,
  WIDGET_WISHES_FILE,
  createWidgetWishesHandover,
} from './widget-wishes';
import type { SharedContainer } from './widget-snapshot';

/** The App Group's container in memory; `failing` makes that step throw. */
function fakeContainer(files = new Map<string, string>()) {
  const failure: { failing?: 'read' | 'replace' | 'remove' | undefined } = {};
  const container: SharedContainer = {
    async write(name, text) {
      await Promise.resolve();
      files.set(name, text);
    },
    async replace(from, to) {
      await Promise.resolve();
      if (failure.failing === 'replace') throw new Error('rename failed');
      const text = files.get(from);
      if (text === undefined) throw new Error(`no file ${from}`);
      files.delete(from);
      files.set(to, text);
    },
    async read(name) {
      await Promise.resolve();
      if (failure.failing === 'read') throw new Error('no App Group');
      return files.get(name);
    },
    async remove(name) {
      await Promise.resolve();
      if (failure.failing === 'remove') throw new Error('remove failed');
      files.delete(name);
    },
  };
  return { container, files, failure };
}

const wish = (entryId: string, favorite: boolean, at: string): WidgetWish => ({
  entryId,
  favorite,
  at,
});

/** The widget's side of the Core: every list of wishes it was handed, in order. */
function fakeWidget() {
  const applied: WidgetWish[][] = [];
  return {
    applied,
    widget: {
      applyWishes(wishes: readonly WidgetWish[]) {
        applied.push([...wishes]);
        return Promise.resolve();
      },
    },
  };
}

describe('taking the Widget Wishes over from the App Group', () => {
  it('applies the wishes file once and leaves no file behind', async () => {
    const first = wish('w_1', true, '2026-12-25T19:11:01.500Z');
    const { container, files } = fakeContainer(
      new Map([[WIDGET_WISHES_FILE, JSON.stringify([first])]]),
    );
    const { widget, applied } = fakeWidget();

    const taken = await createWidgetWishesHandover(container)(widget);

    expect(applied).toEqual([[first]]);
    expect(taken).toEqual([first]);
    expect(files.size).toBe(0);
  });

  it('applies a taken file left by a run that stopped first, then the new wishes', async () => {
    const left = wish('w_1', true, '2026-12-25T19:11:01.500Z');
    const fresh = wish('w_1', false, '2026-12-25T19:20:00.000Z');
    const { container, files } = fakeContainer(
      new Map([
        [TAKEN_WIDGET_WISHES_FILE, JSON.stringify([left])],
        [WIDGET_WISHES_FILE, JSON.stringify([fresh])],
      ]),
    );
    const { widget, applied } = fakeWidget();

    const taken = await createWidgetWishesHandover(container)(widget);

    expect(applied).toEqual([[left], [fresh]]);
    expect(taken).toEqual([left, fresh]);
    expect(files.size).toBe(0);
  });

  it('applies nothing and touches no file when the widget wished nothing', async () => {
    const { container, files } = fakeContainer();
    const { widget, applied } = fakeWidget();

    expect(await createWidgetWishesHandover(container)(widget)).toEqual([]);
    expect(applied).toEqual([]);
    expect(files.size).toBe(0);
  });

  it('drops a broken wishes file without applying it', async () => {
    const { container, files } = fakeContainer(new Map([[WIDGET_WISHES_FILE, '{not json']]));
    const { widget } = fakeWidget();

    expect(await createWidgetWishesHandover(container)(widget)).toEqual([]);
    expect(files.size).toBe(0);
  });

  it('keeps a wish the widget appends while the app applies the taken ones for the next time', async () => {
    const first = wish('w_1', true, '2026-12-25T19:11:01.500Z');
    const later = wish('w_2', true, '2026-12-25T19:11:02.000Z');
    const { container, files } = fakeContainer(
      new Map([[WIDGET_WISHES_FILE, JSON.stringify([first])]]),
    );
    const applied: WidgetWish[][] = [];
    const handOver = createWidgetWishesHandover(container);

    await handOver({
      applyWishes(wishes) {
        applied.push([...wishes]);
        // The widget writes a new wishes file meanwhile.
        files.set(WIDGET_WISHES_FILE, JSON.stringify([later]));
        return Promise.resolve();
      },
    });
    expect(files.get(WIDGET_WISHES_FILE)).toBe(JSON.stringify([later]));

    const { widget, applied: next } = fakeWidget();
    await handOver(widget);

    expect(applied).toEqual([[first]]);
    expect(next).toEqual([[later]]);
  });

  it('keeps the taken file when applying fails, so the next time applies it again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const first = wish('w_1', true, '2026-12-25T19:11:01.500Z');
    const { container, files } = fakeContainer(
      new Map([[WIDGET_WISHES_FILE, JSON.stringify([first])]]),
    );
    const handOver = createWidgetWishesHandover(container);

    const taken = await handOver({ applyWishes: () => Promise.reject(new Error('closed')) });

    expect(taken).toEqual([]);
    expect(files.get(TAKEN_WIDGET_WISHES_FILE)).toBe(JSON.stringify([first]));

    const { widget, applied } = fakeWidget();
    await handOver(widget);
    expect(applied).toEqual([[first]]);
    expect(files.size).toBe(0);
  });

  it.each(['read', 'replace', 'remove'] as const)(
    'never throws when a %s of the container fails',
    async (failing) => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { container, failure } = fakeContainer(
        new Map([
          [WIDGET_WISHES_FILE, JSON.stringify([wish('w_1', true, '2026-12-25T19:11:01.500Z')])],
        ]),
      );
      failure.failing = failing;
      const { widget } = fakeWidget();

      await expect(createWidgetWishesHandover(container)(widget)).resolves.toBeInstanceOf(Array);
    },
  );

  it('takes the wishes over one run at a time, so two moments never apply a file twice', async () => {
    const first = wish('w_1', true, '2026-12-25T19:11:01.500Z');
    const { container } = fakeContainer(new Map([[WIDGET_WISHES_FILE, JSON.stringify([first])]]));
    const { widget, applied } = fakeWidget();
    const handOver = createWidgetWishesHandover(container);

    await Promise.all([handOver(widget), handOver(widget)]);

    expect(applied).toEqual([[first]]);
  });

  it('takes nothing over without the native modules', async () => {
    const { widget, applied } = fakeWidget();

    expect(await createWidgetWishesHandover(undefined)(widget)).toEqual([]);
    expect(applied).toEqual([]);
  });
});
