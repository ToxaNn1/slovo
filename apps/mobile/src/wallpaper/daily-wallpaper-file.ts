import type { DailyWallpaperDay } from '@slovo/core';

import { logWarning } from '../diagnostics/log';

/**
 * The daily wallpaper file (glossary) in the App Group: the local date of
 * each day the app wrote a wallpaper for and the name of its picture beside
 * it, which the App Intent «Шпалери зі словом дня» reads
 * (`DailyWallpaperDay.swift`). The Widget Snapshot is another file.
 */
export const DAILY_WALLPAPER_FILE = 'daily-wallpaper.json';

/** Where the file is written in full before it is renamed over `DAILY_WALLPAPER_FILE`. */
export const STAGED_DAILY_WALLPAPER_FILE = 'daily-wallpaper.staged.json';

/** The start of every picture's name, so pictures no longer listed can be found and removed. */
const PICTURE_PREFIX = 'daily-wallpaper-';

/** A day's picture, named by its local date. */
export const pictureName = (date: string) => `${PICTURE_PREFIX}${date}.jpg`;

/** The daily wallpaper file as the App Intent reads it. */
export interface DailyWallpaperFile {
  readonly days: readonly { readonly date: string; readonly picture: string }[];
}

/** The App Group's shared container, as the daily wallpaper writes into it. */
export interface DailyWallpaperContainer {
  /** Moves a picture file into the container under `name`, replacing one there. */
  keep(file: string, name: string): Promise<void>;
  /** Writes `text` into the named file, which it creates or replaces. */
  write(name: string, text: string): Promise<void>;
  /** Renames the file `from` over the file `to`, which may exist. */
  replace(from: string, to: string): Promise<void>;
  /** The names of the files in the container. */
  names(): Promise<readonly string[]>;
  /** Removes the named file, if it is there. */
  remove(name: string): Promise<void>;
}

/**
 * Writes the daily wallpaper into the App Group: draws each day's picture
 * (`draw`, which returns its file) and keeps it under its date, then writes
 * the file that lists them, staged and renamed over the old one so the App
 * Intent never reads half of it, and last removes the pictures it no longer
 * lists. `days` undefined (the `dailyWallpaper` switch off) removes the file
 * and every picture, so the intent says it has no Word. A failure is logged
 * and leaves what is there; the next write tries again.
 */
export async function writeDailyWallpaper(
  days: readonly DailyWallpaperDay[] | undefined,
  draw: (day: DailyWallpaperDay) => Promise<string>,
  container: DailyWallpaperContainer,
): Promise<void> {
  try {
    const listed: DailyWallpaperFile['days'][number][] = [];
    for (const day of days ?? []) {
      const picture = pictureName(day.date);
      // One at a time: each picture is drawn on the one view.
      await container.keep(await draw(day), picture);
      listed.push({ date: day.date, picture });
    }
    if (days === undefined) {
      await container.remove(DAILY_WALLPAPER_FILE);
    } else {
      const file: DailyWallpaperFile = { days: listed };
      await container.write(STAGED_DAILY_WALLPAPER_FILE, JSON.stringify(file));
      await container.replace(STAGED_DAILY_WALLPAPER_FILE, DAILY_WALLPAPER_FILE);
    }
    const kept = new Set(listed.map(({ picture }) => picture));
    for (const name of await container.names()) {
      if (name.startsWith(PICTURE_PREFIX) && !kept.has(name)) await container.remove(name);
    }
  } catch (error) {
    logWarning('Could not write the daily wallpaper; the next write tries again', error);
  }
}
