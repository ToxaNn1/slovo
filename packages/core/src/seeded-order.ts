/** The value with its bits mixed by the murmur3 finalizer. */
function mix(value: number): number {
  let hash = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (hash ^ (hash >>> 16)) >>> 0;
}

/** The place of the id in a shuffle with the seed: an FNV-1a hash of the id that starts from the seed. */
function rank(id: string, seed: number): number {
  let hash = mix(seed);
  for (let index = 0; index < id.length; index += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193);
  }
  return mix(hash);
}

/**
 * The ids in an order that depends only on the seed and each id, so the same
 * seed gives the same order across restarts, and the ids that stay keep
 * theirs when some leave or come back.
 */
export function seededOrder(ids: readonly string[], seed: number): string[] {
  const ranked = ids.map((id) => ({ id, rank: rank(id, seed) }));
  ranked.sort((first, second) => first.rank - second.rank || (first.id < second.id ? -1 : 1));
  return ranked.map(({ id }) => id);
}
