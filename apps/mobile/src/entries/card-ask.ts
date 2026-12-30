/** An ask from outside the app to the card of one Entry, which that card takes once as it shows. */
export interface CardAsk {
  /**
   * Asks the card of this Entry, in place of the ask before. Returns the call
   * that drops this ask alone: the widget can open an Entry over its own open
   * screen, whose leaving must not drop the new screen's ask.
   */
  readonly ask: (entryId: string) => () => void;
  /** Whether the card of this Entry was asked; the first card to call takes the ask. */
  readonly take: (entryId: string) => boolean;
}

export function createCardAsk(): CardAsk {
  let asked: { readonly entryId: string } | undefined;
  return {
    ask: (entryId) => {
      const mine = { entryId };
      asked = mine;
      return () => {
        if (asked === mine) asked = undefined;
      };
    },
    take: (entryId) => {
      if (asked?.entryId !== entryId) return false;
      asked = undefined;
      return true;
    },
  };
}

/** Asks the card to read its Word once: the large widget's link and the medium widget's ▶. */
export const playAsk = createCardAsk();
