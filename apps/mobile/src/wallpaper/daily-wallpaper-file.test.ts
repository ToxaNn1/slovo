import type { DailyWallpaperDay } from '@slovo/core';
import { describe, expect, it, vi } from 'vitest';

import {
  DAILY_WALLPAPER_FILE,
  writeDailyWallpaper,
  type DailyWallpaperContainer,
} from './daily-wallpaper-file';

/** A container in memory: a file's text, or `picture:<drawn file>` for a picture kept. */
function memoryContainer(files: Record<string, string> = {}) {
  const held = new Map(Object.entries(files));
  const container: DailyWallpaperContainer = {
    read: (name) => Promise.resolve(held.get(name)),
    keep: (file, name) => {
      held.set(name, `picture:${file}`);
      return Promise.resolve();
    },
    write: (name, text) => {
      held.set(name, text);
      return Promise.resolve();
    },
    replace: (from, to) => {
      const text = held.get(from);
      if (text === undefined) return Promise.reject(new Error(`no ${from}`));
      held.delete(from);
      held.set(to, text);
      return Promise.resolve();
    },
    names: () => Promise.resolve([...held.keys()]),
    remove: (name) => {
      held.delete(name);
      return Promise.resolve();
    },
  };
  return { container, held };
}

const day = (date: string, entryId: string): DailyWallpaperDay => ({
  date,
  card: { kind: 'word', entryId, model: {} as DailyWallpaperDay['card']['model'] },
});

/** Draws each day as a file named by its Word, in the Theme named. */
const drawing = (theme = 'light') => ({
  shows: (shown: DailyWallpaperDay) => `${shown.card.entryId} ${theme}`,
  draw: vi.fn((shown: DailyWallpaperDay) => Promise.resolve(`/tmp/${shown.card.entryId}.jpg`)),
});

describe('writing the daily wallpaper', () => {
  it('keeps each day’s picture under its date and lists them in the file the App Intent reads', async () => {
    const { container, held } = memoryContainer();

    await writeDailyWallpaper(
      [day('2026-12-25', 'w1'), day('2026-12-26', 'w2')],
      drawing(),
      container,
    );

    expect(held.get('daily-wallpaper-2026-12-25.jpg')).toBe('picture:/tmp/w1.jpg');
    expect(held.get('daily-wallpaper-2026-12-26.jpg')).toBe('picture:/tmp/w2.jpg');
    expect(JSON.parse(held.get(DAILY_WALLPAPER_FILE) ?? '')).toEqual({
      days: [
        { date: '2026-12-25', picture: 'daily-wallpaper-2026-12-25.jpg', drawn: 'w1 light' },
        { date: '2026-12-26', picture: 'daily-wallpaper-2026-12-26.jpg', drawn: 'w2 light' },
      ],
    });
    expect([...held.keys()]).not.toContain('daily-wallpaper.staged.json');
  });

  it('draws again only a day whose Word or look changed, or whose picture is gone', async () => {
    const { container, held } = memoryContainer();
    const days = [day('2026-12-25', 'w1'), day('2026-12-26', 'w2')];
    await writeDailyWallpaper(days, drawing(), container);

    const same = drawing();
    await writeDailyWallpaper(days, same, container);
    expect(same.draw).not.toHaveBeenCalled();

    const otherWord = drawing();
    const changed = [day('2026-12-25', 'w1'), day('2026-12-26', 'w3')];
    await writeDailyWallpaper(changed, otherWord, container);
    expect(otherWord.draw.mock.calls).toEqual([[day('2026-12-26', 'w3')]]);
    expect(held.get('daily-wallpaper-2026-12-26.jpg')).toBe('picture:/tmp/w3.jpg');

    const dark = drawing('dark');
    await writeDailyWallpaper(changed, dark, container);
    expect(dark.draw).toHaveBeenCalledTimes(2);

    held.delete('daily-wallpaper-2026-12-25.jpg');
    const gone = drawing('dark');
    await writeDailyWallpaper(changed, gone, container);
    expect(gone.draw.mock.calls).toEqual([[day('2026-12-25', 'w1')]]);
  });

  it('removes the pictures of days it no longer lists, and nothing else', async () => {
    const { container, held } = memoryContainer({
      'daily-wallpaper-2026-12-24.jpg': 'picture:old',
      'widget-snapshot.json': '{}',
    });

    await writeDailyWallpaper([day('2026-12-25', 'w1')], drawing(), container);

    expect([...held.keys()].sort()).toEqual([
      'daily-wallpaper-2026-12-25.jpg',
      'daily-wallpaper.json',
      'widget-snapshot.json',
    ]);
  });

  it('removes every picture while its switch is off, and says in the file that it is off', async () => {
    const { container, held } = memoryContainer({
      'daily-wallpaper.json': '{"days":[]}',
      'daily-wallpaper-2026-12-25.jpg': 'picture:old',
    });

    await writeDailyWallpaper(undefined, drawing(), container);

    expect([...held.keys()]).toEqual([DAILY_WALLPAPER_FILE]);
    expect(JSON.parse(held.get(DAILY_WALLPAPER_FILE) ?? '')).toEqual({
      days: [],
      switchedOff: true,
    });
  });

  it('draws the days again once its switch is back on', async () => {
    const { container, held } = memoryContainer();
    await writeDailyWallpaper(undefined, drawing(), container);

    await writeDailyWallpaper([day('2026-12-26', 'w2')], drawing(), container);

    expect(JSON.parse(held.get(DAILY_WALLPAPER_FILE) ?? '')).toEqual({
      days: [{ date: '2026-12-26', picture: 'daily-wallpaper-2026-12-26.jpg', drawn: 'w2 light' }],
    });
  });

  it('leaves the last good file when a picture cannot be drawn', async () => {
    const { container, held } = memoryContainer({ 'daily-wallpaper.json': '{"days":[]}' });
    const failing = { ...drawing(), draw: () => Promise.reject(new Error('no view')) };

    await writeDailyWallpaper([day('2026-12-25', 'w1')], failing, container);

    expect(held.get(DAILY_WALLPAPER_FILE)).toBe('{"days":[]}');
  });
});
