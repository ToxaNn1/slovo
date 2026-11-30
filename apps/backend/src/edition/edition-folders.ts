import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { FONTS_DIR, listEditions, openEditionWithoutRecords } from '@slovo/language-pack/edition';
import type { Edition } from '@slovo/server-core';

/** The font files of an Edition folder, by file name: its TrueType fonts, none without the folder. */
function fontsOf(editionDir: string): ReadonlyMap<string, Uint8Array> {
  const dir = join(editionDir, FONTS_DIR);
  if (!existsSync(dir)) return new Map();
  return new Map(
    readdirSync(dir)
      .filter((file) => file.endsWith('.ttf'))
      .map((file) => [file, readFileSync(join(dir, file))]),
  );
}

/**
 * Every Edition in an editions folder, each with its config (its content
 * targets included), strings and tokens checked against the contracts, and
 * its font files.
 * Throws an EditionFolderError naming the broken file when an Edition can't
 * be read, so the server doesn't start with it.
 */
export function readEditions(editionsDir: string): Edition[] {
  return listEditions(editionsDir).map((editionId) => {
    const edition = openEditionWithoutRecords(editionsDir, editionId);
    return {
      config: edition.config,
      strings: edition.read('strings'),
      tokens: edition.readIfPresent('tokens') ?? {},
      fonts: fontsOf(edition.dir),
    };
  });
}
