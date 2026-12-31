import { existsSync } from 'node:fs';

import type { EditionTokens } from '@slovo/contracts';

import type { BuildError } from './build-error';
import { FEED_BACKGROUNDS_DIR, type FeedBackgroundFiles } from './edition-folder';

/** Each Feed Background the tokens list without its photo or its preview. */
export function feedBackgroundErrors(
  tokens: EditionTokens | undefined,
  filesOf: (id: string) => FeedBackgroundFiles,
): BuildError[] {
  return (tokens?.feedBackgrounds ?? []).flatMap(({ id }, index) => {
    const { photo, preview } = filesOf(id);
    const refuse = (name: string): BuildError => ({
      file: 'tokens.json',
      field: `feedBackgrounds.${String(index)}`,
      message: `No photo ${name} in ${FEED_BACKGROUNDS_DIR}/`,
    });
    return [
      ...(existsSync(photo) ? [] : [refuse(`${id}.jpg`)]),
      ...(existsSync(preview) ? [] : [refuse(`previews/${id}.jpg`)]),
    ];
  });
}
