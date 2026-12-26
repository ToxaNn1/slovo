import type { DailyWallpaperDay } from '@slovo/core';
import { z } from 'zod';

import { logWarning } from '../diagnostics/log';

/**
 * The daily wallpaper file (glossary) in the App Group: the local date of
 * each day the app wrote a wallpaper for and the name of its picture beside
 * it, which the App Intent «Шпалери зі словом дня» reads
 * (`DailyWallpaperDay.swift`), and `switchedOff` while the `dailyWallpaper`
 * switch is off, so the intent says so offline; a file without it is on, as
 * an earlier app wrote it. The Widget Snapshot is another file.
 */
export const DAILY_WALLPAPER_FILE = 'daily-wallpaper.json';

/** Where the file is written in full before it is renamed over `DAILY_WALLPAPER_FILE`. */
export const STAGED_DAILY_WALLPAPER_FILE = 'daily-wallpaper.staged.json';

/** The start of every picture's name, so pictures no longer listed can be found and removed. */
const PICTURE_PREFIX = 'daily-wallpaper-';

/** A day's picture, named by its local date. */
export const pictureName = (date: string) => `${PICTURE_PREFIX}${date}.jpg`;

/** The daily wallpaper file: the App Intent reads each day's date and picture, the app what the picture shows. */
const DailyWallpaperFileSchema = z.object({
  days: z.array(
    z.object({
      date: z.string(),
      picture: z.string(),
      /** What the picture shows, so the app draws it again only when that changes. */
      drawn: z.string(),
    }),
  ),
  /** Present, and true, only while the `dailyWallpaper` switch is off. */
  switchedOff: z.literal(true).optional(),
});
type DailyWallpaperFile = z.infer<typeof DailyWallpaperFileSchema>;

/** How a day's picture is made. */
export interface DailyWallpaperDrawing {
  /** Everything the day's picture depends on, as one text: the Word's texts, the colours, the screen. */
  shows(day: DailyWallpaperDay): string;
  /** Draws the picture and returns its file. */
  draw(day: DailyWallpaperDay): Promise<string>;
}

/** The App Group's shared container, as the daily wallpaper writes into it. */
export interface DailyWallpaperContainer {
  /** Moves a picture file into the container under `name`, replacing one there. */
  keep(file: string, name: string): Promise<void>;
  /** The text of the named file, or undefined when it is not there. */
  read(name: string): Promise<string | undefined>;
  /** Writes `text` into the named file, which it creates or replaces. */
  write(name: string, text: string): Promise<void>;
  /** Renames the file `from` over the file `to`, which may exist. */
  replace(from: string, to: string): Promise<void>;
  /** The names of the files in the container. */
  names(): Promise<readonly string[]>;
  /** Removes the named file, if it is there. */
  remove(name: string): Promise<void>;
}

/** The days the last write listed whose picture is still there; none when the file is unreadable. */
async function daysWritten(
  container: DailyWallpaperContainer,
): Promise<ReadonlyMap<string, DailyWallpaperFile['days'][number]>> {
  const text = await container.read(DAILY_WALLPAPER_FILE);
  if (text === undefined) return new Map();
  const names = new Set(await container.names());
  let file: DailyWallpaperFile;
  try {
    file = DailyWallpaperFileSchema.parse(JSON.parse(text));
  } catch {
    return new Map();
  }
  return new Map(
    file.days.filter(({ picture }) => names.has(picture)).map((day) => [day.date, day]),
  );
}

/**
 * Writes the daily wallpaper into the App Group: draws each day's picture
 * whose content changed since the last write and keeps it under its date, then writes
 * the file that lists them, staged and renamed over the old one so the App
 * Intent never reads half of it, and last removes the pictures it no longer
 * lists. `days` undefined (the `dailyWallpaper` switch off) writes a file
 * that lists no day and says it is switched off, and removes every picture,
 * so the intent says the wallpapers are off. A failure is logged
 * and leaves what is there; the next write tries again.
 */
export async function writeDailyWallpaper(
  days: readonly DailyWallpaperDay[] | undefined,
  drawing: DailyWallpaperDrawing,
  container: DailyWallpaperContainer,
): Promise<void> {
  try {
    const written = await daysWritten(container);
    const listed: DailyWallpaperFile['days'] = [];
    for (const day of days ?? []) {
      const picture = pictureName(day.date);
      const drawn = drawing.shows(day);
      // One at a time: each picture is drawn on the one view.
      if (written.get(day.date)?.drawn !== drawn)
        await container.keep(await drawing.draw(day), picture);
      listed.push({ date: day.date, picture, drawn });
    }
    const file: DailyWallpaperFile =
      days === undefined ? { days: [], switchedOff: true } : { days: listed };
    await container.write(STAGED_DAILY_WALLPAPER_FILE, JSON.stringify(file));
    await container.replace(STAGED_DAILY_WALLPAPER_FILE, DAILY_WALLPAPER_FILE);
    const kept = new Set(listed.map(({ picture }) => picture));
    for (const name of await container.names()) {
      if (name.startsWith(PICTURE_PREFIX) && !kept.has(name)) await container.remove(name);
    }
  } catch (error) {
    logWarning('Could not write the daily wallpaper; the next write tries again', error);
  }
}
