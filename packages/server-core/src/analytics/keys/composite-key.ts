/**
 * A composite key: the parts of one row's key, joined in HogQL by the backend
 * and split again here. Each kind of key has its module beside this one, its
 * HogQL and its parser together, so the two can't drift apart.
 */

/** What joins the parts of a composite key. */
export const KEY_SEPARATOR = ' ';

/** The HogQL that joins the expressions into one key. */
export const joinedInHogQl = (...parts: readonly string[]): string =>
  `concat(${parts.join(`, '${KEY_SEPARATOR}', `)})`;

/** The HogQL of a key of the values of these properties of an event. */
export const propertiesInHogQl = (properties: readonly string[]): string =>
  joinedInHogQl(...properties.map((property) => `toString(properties.${property})`));

/** The key HogQL's `concat` gives of these parts, for a test or a fake to build a row with. */
export const joined = (...parts: readonly string[]): string => parts.join(KEY_SEPARATOR);

/** The first part of a key and the rest after the first separator; no rest without one. */
export function headOf(key: string): { readonly head: string; readonly rest: string | undefined } {
  const at = key.indexOf(KEY_SEPARATOR);
  return at < 0
    ? { head: key, rest: undefined }
    : { head: key.slice(0, at), rest: key.slice(at + KEY_SEPARATOR.length) };
}

/**
 * The first `count` parts of a key, the last of them all the rest after the
 * separator before it; none for a key of fewer parts or an empty one.
 */
export function partsOf(key: string, count: number): readonly string[] | undefined {
  const parts: string[] = [];
  let rest = key;
  for (let index = 1; index < count; index += 1) {
    const { head, rest: after } = headOf(rest);
    if (after === undefined) return undefined;
    parts.push(head);
    rest = after;
  }
  parts.push(rest);
  return parts.some((part) => part === '') ? undefined : parts;
}
