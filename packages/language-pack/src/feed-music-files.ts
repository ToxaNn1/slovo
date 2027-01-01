import { existsSync, statSync } from 'node:fs';

import type { EditionTokens } from '@slovo/contracts';

import type { BuildError } from './build-error';
import { FEED_MUSIC_DIR } from './edition-folder';

/** The most a Feed Music may weigh: every reader downloads it with the app, the ones who never play it too. */
export const FEED_MUSIC_MAX_BYTES = 2_000_000;

/** Each Feed Music the tokens list without its file, or with one too heavy to send to every reader. */
export function feedMusicErrors(
  tokens: EditionTokens | undefined,
  fileOf: (id: string) => string,
): BuildError[] {
  return (tokens?.feedMusic?.pieces ?? []).flatMap(({ id }, index) => {
    const file = fileOf(id);
    const refuse = (message: string): BuildError[] => [
      { file: 'tokens.json', field: `feedMusic.pieces.${String(index)}`, message },
    ];
    if (!existsSync(file)) return refuse(`No music ${id}.m4a in ${FEED_MUSIC_DIR}/`);
    return statSync(file).size > FEED_MUSIC_MAX_BYTES
      ? refuse(`${id}.m4a is over ${String(FEED_MUSIC_MAX_BYTES)} bytes`)
      : [];
  });
}
