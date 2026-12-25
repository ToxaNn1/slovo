import { z } from 'zod';

import { declareRecord, declareRecords, InstantSchema } from '../user-state/user-state-record';

/** The records of Favorites, Collections, History and the Word of the Day archive. */
export const savedRecords = {
  /**
   * The Word of the Day archive, one record per local date `YYYY-MM-DD`, by
   * that date: the id of the Word of the Day whose card the reader Seen on it,
   * written in the same write as the Seen mark. It syncs last write
   * wins (ADR 0041); a new key, so no migration.
   */
  wordOfTheDayArchive: declareRecords('wordOfTheDayArchive.', z.string().min(1)),
  /** The Entries in Favorites, one record per Entry, by Entry id: the instant it was added. */
  favorites: declareRecords('favorites.', InstantSchema),
  /**
   * The order the reader picked for Favorites (`favoritesSelect`); absent is
   * the newest first. It stays on the device, as the owner asked (25.12).
   */
  favoritesOrder: declareRecord('favoritesOrder', z.enum(['newest', 'oldest', 'alphabet']), {
    sync: 'device-only',
  }),
  /** The Collections, one record per Collection, by Collection id: its name and the instant it was created. */
  collections: declareRecords(
    'collections.',
    // `source`: the Curated Collection a copy was made of.
    z.object({ name: z.string(), createdAt: InstantSchema, source: z.string().optional() }),
  ),
  /**
   * The Entries in Collections, one record per Entry in a Collection, by
   * Collection id, a `.` and the Entry id (neither holds a `.`): the instant
   * it was added.
   */
  collectionEntries: declareRecords('collectionEntries.', InstantSchema),
  /**
   * The Entries in History, one record per Entry, by Entry id: the instant
   * the Feed last marked it Seen, and whether it was the Word of the Day's card.
   */
  history: declareRecords(
    'history.',
    z.object({ seenAt: InstantSchema, wordOfTheDay: z.boolean() }),
  ),
  /**
   * The Entries Seen on a local date that a clear took out of History, one
   * record per local date of the last week, by its date key: how many
   * Entries, and how many of them Words. Today's Words Seen and the Weekly
   * Recap count them, so clearing History costs neither.
   */
  historyCleared: declareRecords(
    'historyCleared.',
    z.object({ entries: z.number().int().nonnegative(), words: z.number().int().nonnegative() }),
  ),
};
