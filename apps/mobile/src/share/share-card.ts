import type { ShareCardContent } from '@slovo/core';
import type { ScreenSize, ShareSheetFormat, ShareSheetOutcome } from '@slovo/ui';
import { shareImage } from '@slovo/ui/tokens';

/** What the system share sheet came to: the reader sent the image somewhere, or closed it. */
export type ShareSheetResult = 'shared' | 'cancelled';

/** What sharing the image of a Share Card needs from the device. */
export interface ShareImagePorts {
  /** This phone's screen in pixels, the size of a wallpaper. */
  readonly screen: ScreenSize;
  /** Draws the Share Card into a PNG of `size` pixels; resolves to its temporary file. */
  capture(size: { readonly width: number; readonly height: number }): Promise<string>;
  /** Moves the file into the app's cache directory as `name`, over one of that name; resolves to its file URL. */
  keepInCache(file: string, name: string): Promise<string>;
  /** Opens the system share sheet with the file and resolves once the reader closes it. */
  openShareSheet(url: string): Promise<ShareSheetResult>;
}

/** What a Share Card shows, in words: its word, expression, standard form, Synonym Row, Tip, milestone or week. */
function shownInWords(body: ShareCardContent['body']): string {
  switch (body.kind) {
    case 'word':
      return body.lemma;
    case 'idiom':
      return body.expression;
    case 'correction':
      return body.standardForm;
    case 'synonymRow':
      return body.dominant;
    case 'tip':
    case 'weeklyRecap':
      return body.title;
    case 'milestone':
      return body.headline;
  }
}

/**
 * The name of a Share Card's file, without its extension: the brand and what
 * the card shows in words, e.g. «SLOVO — кунтуш», never an Entry's id (app pass
 * 07.12). Stress marks drop out and the characters a file name cannot hold become spaces.
 */
export function shareCardFileName(brand: string, content: ShareCardContent): string {
  const shown = shownInWords(content.body)
    .normalize('NFD')
    .replace(/\u0301/g, '')
    .normalize('NFC')
    .replace(/[/\\:*?"<>|\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${brand} — ${shown}`;
}

/**
 * Shares a Share Card as an image: captures it as a PNG of its format
 * (1080×1920 for a Story, 1080×1080 for a Square, the screen's own pixels for a
 * wallpaper), keeps the file in the cache
 * directory as `fileName` and the PNG extension, named by what it shows, so a
 * new share of the same card replaces it, and opens the system share sheet with the file. Resolves to
 * `closed` once the system share sheet closes, shared or cancelled alike, or to
 * `failed` when a step fails, so the reader can try again. Calls `onShared`
 * only when the reader sent the image somewhere. Writes no user state.
 */
export async function shareCardImage(
  ports: ShareImagePorts,
  fileName: string,
  format: ShareSheetFormat,
  onShared: () => void,
): Promise<ShareSheetOutcome> {
  try {
    const file = await ports.capture(format === 'wallpaper' ? ports.screen : shareImage[format]);
    const url = await ports.keepInCache(file, `${fileName}.png`);
    if ((await ports.openShareSheet(url)) === 'shared') onShared();
    return 'closed';
  } catch {
    return 'failed';
  }
}

/** The format the share sheet opens in; a card with no wallpaper opens a wallpaper as the Story. */
export interface ShareFormatMemory {
  /** The format the reader chose last, Story at first. */
  readonly format: ShareSheetFormat;
  /** Remembers the format the reader just chose. */
  choose(format: ShareSheetFormat): void;
}

/** A memory of the Share Card format that lasts as long as itself: the app keeps one per session. */
export function createShareFormatMemory(): ShareFormatMemory {
  let format: ShareSheetFormat = 'story';
  return {
    get format() {
      return format;
    },
    choose(chosen) {
      format = chosen;
    },
  };
}

/** The Share Card format of this session: every share sheet opens in the one chosen last. */
export const sessionShareFormat = createShareFormatMemory();
