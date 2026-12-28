/** What the hub keeps when the reader picks Flashcards, beside the ids of the Game Modes. */
export const FLASHCARDS_ROW = 'flashcards';

/**
 * The games that are new to the reader: they stand at the top of the Games tab
 * under «Нове» with its filled tag, in this order. A game taken off the list goes
 * back to its own group by itself; an empty list leaves «Нове» out.
 *
 * Each is a Game Mode's id, or `FLASHCARDS_ROW`. Now: what came after 1.0.1.
 */
export const NEW_GAMES: readonly string[] = [
  'word-definition',
  'synonyms',
  'fill-gap',
  FLASHCARDS_ROW,
];
