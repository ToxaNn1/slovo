/**
 * What is read of an Entry, worked out once for the context (the Edition's
 * text comparison) and the Entry it was given for: every Round of the Game
 * compares the answer with all eligible Entries, and every Mix change plans
 * the Rounds again over the same Entries. The Entries of a Language Pack are
 * read once per Patch, so a Patch makes new ones and nothing is kept of the old.
 */
export function keptPerEntry<C extends object, E extends object, K extends object | string>(
  read: (context: C, entry: E) => K,
): (context: C, entry: E) => K {
  const kept = new WeakMap<C, WeakMap<E, K>>();
  // The context last asked for, as a Round asks for the same one over every Entry.
  let last: { readonly context: C; readonly ofContext: WeakMap<E, K> } | undefined;
  return (context, entry) => {
    let ofContext = last?.context === context ? last.ofContext : kept.get(context);
    if (ofContext === undefined) {
      ofContext = new WeakMap();
      kept.set(context, ofContext);
    }
    last = { context, ofContext };
    const found = ofContext.get(entry);
    if (found !== undefined) return found;
    const value = read(context, entry);
    ofContext.set(entry, value);
    return value;
  };
}
