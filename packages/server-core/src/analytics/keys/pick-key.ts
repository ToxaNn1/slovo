import { ANALYTICS_PROPERTY as P } from '@slovo/contracts';

import { joined, joinedInHogQl, partsOf } from './composite-key';

/**
 * The keys of the reads of `pickAnswered` (ticket #2698). None of their parts
 * holds a space: an Edition's id, a mode's, an Entry's, `own-1` to `own-3` and
 * an origin language's code.
 */

const text = (property: string) => `toString(properties.${property})`;

/** The `right` of an event as its key holds it. */
const rightOf = (part: string | undefined): boolean | undefined =>
  part === 'true' ? true : part === 'false' ? false : undefined;

/** A pick Round of an Edition: the mode and the Entry asked. */
export interface PickRoundKey {
  readonly editionId: string;
  readonly mode: string;
  readonly entryId: string;
}

/** One option of a pick Round, by its key, as an option shown: `uk guess-word w_a own-1`. */
export interface PickOptionKey extends PickRoundKey {
  readonly option: string;
}

export const pickOptionKey = {
  /** The HogQL of the key, of a `pickAnswered` event and the expression of one of its options. */
  hogQl: (option: string): string =>
    joinedInHogQl(text(P.edition), text(P.mode), text(P.entryId), option),
  encode: ({ editionId, mode, entryId, option }: PickOptionKey): string =>
    joined(editionId, mode, entryId, option),
  /** The parts of a key; none for a key of fewer parts. */
  parse(key: string): PickOptionKey | undefined {
    const [editionId, mode, entryId, option] = partsOf(key, 4) ?? [];
    if (editionId === undefined || mode === undefined || entryId === undefined) return undefined;
    if (option === undefined) return undefined;
    return { editionId, mode, entryId, option };
  },
};

/** The option picked in a pick Round and whether it was right: `uk guess-word w_a false w_b`. */
export interface PickChoiceKey extends PickRoundKey {
  readonly right: boolean;
  readonly chosen: string;
}

export const pickChoiceKey = {
  /** The HogQL of the key, of a `pickAnswered` event. */
  hogQl: (): string =>
    joinedInHogQl(text(P.edition), text(P.mode), text(P.entryId), text(P.right), text(P.chosen)),
  encode: ({ editionId, mode, entryId, right, chosen }: PickChoiceKey): string =>
    joined(editionId, mode, entryId, String(right), chosen),
  /** The parts of a key; none for a key of fewer parts or a `right` neither true nor false. */
  parse(key: string): PickChoiceKey | undefined {
    const [editionId, mode, entryId, rightPart, chosen] = partsOf(key, 5) ?? [];
    const right = rightOf(rightPart);
    if (editionId === undefined || mode === undefined || entryId === undefined) return undefined;
    if (right === undefined || chosen === undefined) return undefined;
    return { editionId, mode, entryId, right, chosen };
  },
};

/** A mode and whether its pick Round was answered right: `origin true`. */
export interface PickModeKey {
  readonly mode: string;
  readonly right: boolean;
}

export const pickModeKey = {
  /** The HogQL of the key, of a `pickAnswered` event. */
  hogQl: (): string => joinedInHogQl(text(P.mode), text(P.right)),
  encode: ({ mode, right }: PickModeKey): string => joined(mode, String(right)),
  /** The parts of a key; none for a key without a `right` of true or false. */
  parse(key: string): PickModeKey | undefined {
    const [mode, rightPart] = partsOf(key, 2) ?? [];
    const right = rightOf(rightPart);
    if (mode === undefined || right === undefined) return undefined;
    return { mode, right };
  },
};
