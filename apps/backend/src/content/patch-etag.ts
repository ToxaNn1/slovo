import { createHash } from 'node:crypto';

import { PATCH_FORMAT, type Patch } from '@slovo/contracts/api';

/** A short digest of the lists of Categories a Patch carries. */
function categoriesDigest({
  categories,
  correctionCategories,
}: Pick<Patch, 'categories' | 'correctionCategories'>): string {
  return createHash('sha256')
    .update(JSON.stringify({ categories, correctionCategories }))
    .digest('hex')
    .slice(0, 12);
}

/**
 * The ETag of a Patch. The answer to any version the device holds brings it
 * to this one, so it names the content version reached, the format and the
 * lists of Categories: a change to them reaches a device at the current
 * content version too (#2685). It is one for the JSON and its compressed
 * bytes, as released apps compare it with the one they keep to the letter.
 */
export const patchEtag = (
  reached: Pick<Patch, 'editionId' | 'contentVersion' | 'categories' | 'correctionCategories'>,
): string =>
  `"${reached.editionId}.${String(reached.contentVersion)}.p${String(PATCH_FORMAT)}.c${categoriesDigest(reached)}"`;
