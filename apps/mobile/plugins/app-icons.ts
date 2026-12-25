import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { AppIconsSchema, type AppIcons } from '@slovo/contracts';
import { appIconDrawing } from '@slovo/ui/tokens';

/** One app icon the reader may choose, with its two pictures. */
export interface AppIconFiles {
  readonly id: string;
  /** The 1024 × 1024 picture iOS shows on the home screen. */
  readonly icon: string;
  /** The small picture the icon screen shows. */
  readonly preview: string;
}

/** The width and height a PNG file declares in its header. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  if (bytes.toString('latin1', 1, 4) !== 'PNG') throw new Error(`${file} is not a PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** A picture that must be there, square at `size`, else what to do. */
function picture(file: string, size: number): string {
  const fix = 'Run `node editions/uk/assets/generate-icon.mjs` to draw the app icons.';
  if (!existsSync(file)) throw new Error(`The app icon ${file} is missing. ${fix}`);
  const { width, height } = pngSize(file);
  if (width !== size || height !== size)
    throw new Error(
      `The app icon ${file} is ${String(width)}×${String(height)}, not ${String(size)}×${String(size)}. ${fix}`,
    );
  return file;
}

/**
 * The app icons the `app-icons.json` at `listFile` names, in its order, the
 * default first among equals, each with its pictures beside the list. Throws
 * when the list is invalid or a picture is missing or of the wrong size.
 */
export function readAppIcons(listFile: string): {
  readonly list: AppIcons;
  readonly icons: readonly AppIconFiles[];
} {
  const list = AppIconsSchema.parse(JSON.parse(readFileSync(listFile, 'utf8')));
  const dir = dirname(listFile);
  return {
    list,
    icons: list.icons.map(({ id }) => ({
      id,
      icon: picture(join(dir, `${id}.png`), appIconDrawing.iconPixels),
      preview: picture(join(dir, `${id}-preview.png`), appIconDrawing.previewPixels),
    })),
  };
}
