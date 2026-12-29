import { z } from 'zod';

import { TextSchema } from '../shared';
import { PluralSchema, templateOf } from './shared';

/** One switch of «Де показувати»: the place's name and what turning it on does. */
const PlaceTextSchema = z.strictObject({ label: TextSchema, line: TextSchema });

/** The texts of the reader's Own Words: their tab of Saved, the form, a word's screen, and where Search, the Due Quiz and a Collection name them. */
export const OwnWordsStringsSchema = z.strictObject({
  /** The name of the list: the Saved tab, its card in Collections and its group in Search. */
  title: TextSchema,
  /** How many Own Words there are, as VoiceOver reads the count. */
  count: PluralSchema,
  /** What VoiceOver reads for the tab. Takes `{count}`, the count in words. */
  cardLabel: templateOf('count'),
  /** The name of one: the form's title, its screen's label and the Due Quiz's title over one. */
  one: TextSchema,
  /** The button over the list that opens the form. */
  add: TextSchema,
  empty: z.strictObject({ title: TextSchema, message: TextSchema }),
  /** The part of speech, as the form offers it and the word's screen shows it. */
  partsOfSpeech: z.strictObject({
    noun: TextSchema,
    verb: TextSchema,
    adjective: TextSchema,
    adverb: TextSchema,
    other: TextSchema,
  }),
  form: z.strictObject({
    /** The labels of the fields. */
    text: TextSchema,
    meaning: TextSchema,
    partOfSpeech: TextSchema,
    save: TextSchema,
    cancel: TextSchema,
    /** The Edition has the Word already: a tap opens it. The title takes `{word}`. */
    exists: z.strictObject({ title: templateOf('word'), message: TextSchema }),
    /** Why the word is not kept. */
    refusal: z.strictObject({
      emptyText: TextSchema,
      emptyMeaning: TextSchema,
      textTooLong: TextSchema,
      meaningTooLong: TextSchema,
      duplicate: TextSchema,
    }),
    /** Keeping the word failed. */
    failed: TextSchema,
  }),
  /** The word's own screen. */
  screen: z.strictObject({
    edit: TextSchema,
    delete: TextSchema,
    /** In place of the word just deleted, with the button that brings it back. */
    deleted: z.strictObject({ title: TextSchema, message: TextSchema, undo: TextSchema }),
    /** A word the reader has not, such as one deleted on another device. */
    gone: z.strictObject({ title: TextSchema, message: TextSchema }),
  }),
  /** «Де показувати»: the row over the list, its sheet, and each place's switch with a line of what it does. */
  places: z.strictObject({
    title: TextSchema,
    done: TextSchema,
    /** Under the title while every place is off. */
    noneShown: TextSchema,
    /** What the places' pictures show in place of a word while the reader has none. */
    sampleWord: TextSchema,
    feed: PlaceTextSchema,
    games: PlaceTextSchema,
    widget: PlaceTextSchema,
    notifications: PlaceTextSchema,
  }),
  /** Search that found nothing: the hint and the button that opens the form with the query. */
  search: z.strictObject({ hint: TextSchema, add: TextSchema }),
  /** The share sheet's line for a Collection that holds Own Words. */
  notShared: TextSchema,
});
