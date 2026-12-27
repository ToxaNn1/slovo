/** The name of each content rule; a refusal names the rule it breaks. */
export type RuleName =
  | 'schema'
  /** A record, its label or its Batch holds more than one is given room for. */
  | 'limit'
  | 'duplicate-id'
  | 'mixed-script'
  | 'stray-character'
  | 'unique-lemma'
  | 'unique-expression'
  | 'unique-synonym-text'
  | 'stress'
  | 'marks-stress'
  | 'wrong-stress'
  | 'public-domain'
  | 'unique-tip-answers'
  | 'unique-tip-exceptions'
  | 'word-category'
  | 'subcategory'
  | 'correction-category'
  /** A Correction's own Distractor is none of its forms, and a stress trap has none (ADR 0228). */
  | 'correction-distractor'
  /** A Correction is never written live of rarity 1: SLOVO does not teach what everyone knows. */
  | 'correction-rarity'
  /** A written Distractor pool names live Entries of its Entry's kind (ADR 0232). */
  | 'distractor-pool'
  | 'word-correction'
  | 'category-history'
  | 'word-origin'
  /** A Retired Word is replaced by a Word of the content (ADR 0214). */
  | 'replaced-by'
  | 'short-definition'
  /** A live verb names its aspect. */
  | 'word-aspect'
  /** A Word's primary Definition never holds its own Lemma. */
  | 'definition-lemma'
  | 'synonym-row-word'
  | 'curated-collection-entry'
  | 'curated-collection-appeared'
  | 'curated-collection-pictogram'
  | 'crossword-day-entry'
  /** A Crossword day after the Edition's day holds no Retired Word or Correction, and a retire leaves none in one. */
  | 'crossword-day-retired'
  /** An edit of a Crossword day keeps its date, the day's id. */
  | 'crossword-day-date'
  | 'crossword-days-gap'
  | 'crossword-days-repeat'
  /** A Crossword day on or before the Edition's day is published and never changes. */
  | 'crossword-days-immutable'
  | 'illustration-png'
  | 'illustration-size'
  | 'illustration-square';

/** One record a rule refuses, located as precisely as possible. */
export interface Refusal {
  readonly rule: RuleName;
  /** The file of the record at fault, relative to the Edition folder. */
  readonly file: string;
  readonly entryId?: string;
  /** The dotted path of the field at fault. */
  readonly field?: string;
  readonly message: string;
}

/** A record that passed its schema, with the file it was authored in. */
export interface Authored<T extends { readonly id: string }> {
  readonly file: string;
  readonly entry: T;
}
