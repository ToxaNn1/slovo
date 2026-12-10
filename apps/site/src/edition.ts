import { EditionStringsSchema, EditionTokensSchema, MascotFigureSchema } from '@slovo/contracts';
import { EDITIONS_DIR, openEditionWithoutRecords } from '@slovo/language-pack/edition';
import { z } from 'zod';

/** The Edition the landing belongs to: the UA Edition. */
export const LANDING_EDITION = 'uk';

/**
 * What the landing takes from its Edition: the palette, the fonts, the Mascot,
 * the labels a Word page names a part of speech and a gender by, and how
 * the Word search reads a query.
 */
export const LandingEditionSchema = z.object({
  tokens: EditionTokensSchema.required({ colors: true, fontFamilies: true }),
  mascot: MascotFigureSchema,
  wordCard: EditionStringsSchema.shape.wordCard.pick({
    partsOfSpeech: true,
    genders: true,
    partOfSpeechWithGender: true,
    registers: true,
    registerWithRegion: true,
    etymology: true,
    history: true,
    linkLabels: true,
  }),
  /** The Edition's Categories in its order, each with a page of its Words. */
  categories: z.array(
    z.object({ id: z.string().min(1), displayName: z.string().min(1), description: z.string() }),
  ),
  /** The names of the languages a Word's `origin` code points to. */
  originLanguages: z.array(z.object({ code: z.string().min(1), name: z.string().min(1) })),
  /** How the Word search reads a query, as the app's Search does (word-search.ts). */
  search: z.object({
    apostrophes: z.array(z.string()),
    searchLetters: z.record(z.string(), z.string()),
    latinKeys: z.record(z.string(), z.string()),
  }),
});

export type LandingEdition = z.output<typeof LandingEditionSchema>;

/**
 * Reads the landing's Edition through the Edition folder module,
 * where it enters the site. Runs in Node, at the content sync: a page reads
 * the result from the `edition` collection.
 */
export function readLandingEdition(): LandingEdition {
  const edition = openEditionWithoutRecords(EDITIONS_DIR, LANDING_EDITION);
  const {
    partsOfSpeech,
    genders,
    partOfSpeechWithGender,
    registers,
    registerWithRegion,
    etymology,
    history,
    linkLabels,
  } = edition.read('strings').wordCard;
  const { categories, originLanguages, languageTraits, searchLetters } = edition.read('config');
  return LandingEditionSchema.parse({
    tokens: edition.read('tokens'),
    mascot: edition.read('decor').mascot,
    wordCard: {
      partsOfSpeech,
      genders,
      partOfSpeechWithGender,
      registers,
      registerWithRegion,
      etymology,
      history,
      linkLabels,
    },
    categories,
    originLanguages,
    search: {
      apostrophes: languageTraits.apostrophes ?? [],
      searchLetters,
      latinKeys: languageTraits.latinKeys ?? {},
    },
  });
}
