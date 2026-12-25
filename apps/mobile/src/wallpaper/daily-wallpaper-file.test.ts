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

const draw = (shown: DailyWallpaperDay) => Promise.resolve(`/tmp/${shown.card.entryId}.jpg`);

describe('writing the daily wallpaper', () => {
  it('keeps each day’s picture under its date and lists them in the file the App Intent reads', async () => {
    const { container, held } = memoryContainer();

    await writeDailyWallpaper([day('2026-12-25', 'w1'), day('2026-12-26', 'w2')], draw, container);

    expect(held.get('daily-wallpaper-2026-12-25.jpg')).toBe('picture:/tmp/w1.jpg');
    expect(held.get('daily-wallpaper-2026-12-26.jpg')).toBe('picture:/tmp/w2.jpg');
    expect(JSON.parse(held.get(DAILY_WALLPAPER_FILE) ?? '')).toEqual({
      days: [
        { date: '2026-12-25', picture: 'daily-wallpaper-2026-12-25.jpg' },
        { date: '2026-12-26', picture: 'daily-wallpaper-2026-12-26.jpg' },
      ],
    });
    expect([...held.keys()]).not.toContain('daily-wallpaper.staged.json');
  });

  it('removes the pictures of days it no longer lists, and nothing else', async () => {
    const { container, held } = memoryContainer({
      'daily-wallpaper-2026-12-24.jpg': 'picture:old',
      'widget-snapshot.json': '{}',
    });

    await writeDailyWallpaper([day('2026-12-25', 'w1')], draw, container);

    expect([...held.keys()].sort()).toEqual([
      'daily-wallpaper-2026-12-25.jpg',
      'daily-wallpaper.json',
      'widget-snapshot.json',
    ]);
  });

  it('removes the file and every picture while its switch is off', async () => {
    const { container, held } = memoryContainer({
      'daily-wallpaper.json': '{"days":[]}',
      'daily-wallpaper-2026-12-25.jpg': 'picture:old',
    });

    await writeDailyWallpaper(undefined, draw, container);

    expect([...held.keys()]).toEqual([]);
  });

  it('leaves the last good file when a picture cannot be drawn', async () => {
    const { container, held } = memoryContainer({ 'daily-wallpaper.json': '{"days":[]}' });
    const failing = vi.fn(() => Promise.reject(new Error('no view')));

    await writeDailyWallpaper([day('2026-12-25', 'w1')], failing, container);

    expect(held.get(DAILY_WALLPAPER_FILE)).toBe('{"days":[]}');
  });
});
