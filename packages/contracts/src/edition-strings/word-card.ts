import { z } from 'zod';

import { GenderSchema, PartOfSpeechSchema, RegisterSchema } from '../word';
import { TextSchema } from '../shared';
import { LabelSchema, templateOf } from './shared';

export const WordCardStringsSchema = z.strictObject({
  /** What VoiceOver says after the Lemma about its Stress, e.g. "наголос на {vowels}". */
  stress: templateOf('vowels'),
  /** The word between two valid stressed vowels, e.g. "або". */
  stressOr: TextSchema,
  /** The places of a letter in a word, from the first, for two valid Stresses on the same letter, e.g. "перше", "друге" («наголос на перше або друге у»). */
  stressOrdinals: z.array(TextSchema).min(2),
  /** The Pronunciation button and its missing-voice message. */
  pronunciation: z.strictObject({
    /** The button's VoiceOver label, e.g. "Вимова". */
    label: TextSchema,
    /** Its VoiceOver label while the Lemma is being spoken, e.g. "Зупинити вимову". */
    stop: TextSchema,
    /** Shown when the device has no voice for the Edition's language. */
    noVoice: TextSchema,
    /** Shown at a tap on a Word with Recordings but none in the chosen Narrator Voice, e.g. "{voice} ще не знає цього слова" (ADR 0195). */
    otherVoices: templateOf('voice'),
    /** Shown at a tap on a Word with no Recording at all (ADR 0195). */
    noRecording: TextSchema,
    /** Shown at a tap on a Word whose Recording is not cached while the device is offline (ADR 0195). */
    offline: TextSchema,
  }),
  /** Every part of speech, e.g. "ім." / "іменник". */
  partsOfSpeech: z.record(PartOfSpeechSchema, LabelSchema),
  /** Every gender of a noun, e.g. "ж. р." / "жіночий рід". */
  genders: z.record(GenderSchema, LabelSchema),
  /** How a part of speech and a gender join, e.g. "{partOfSpeech}, {gender}". */
  partOfSpeechWithGender: templateOf('partOfSpeech', 'gender'),
  /** Every register label, e.g. "заст." / "застаріле". */
  registers: z.record(RegisterSchema, LabelSchema),
  /** How the dialectal register label and a Word's region join, e.g. "{register}, {region}". */
  registerWithRegion: templateOf('register', 'region'),
  /** An Example as the card quotes it, e.g. "«{text}»". */
  example: templateOf('text'),
  /** The line under an Example that names its author, e.g. "— {author}". */
  exampleAuthor: templateOf('author'),
  /** The VoiceOver label of the Category chip, e.g. "Категорія: {category}". */
  category: templateOf('category'),
  /** The heading over a Word's etymology in «Історія» and in a Game's review. */
  etymology: TextSchema,
  /** The button under a tab too long for its card's frame, on every kind of card, which opens the rest of the tab. */
  tabMore: TextSchema,
  /** The button under a tab opened by «Детальніше», which clamps it to the card's frame again (owner 08.11). */
  tabLess: TextSchema,
  /** The name of the last tab of every tabbed Entry card, which names its sources. */
  tabSource: TextSchema,
  /** The title of the source every Entry the Edition wrote itself carries (ADR 0146); the cards name no such source and show no «Джерело» tab for it. */
  ownSource: TextSchema,
  /** The names of the Word card's tabs. */
  tabs: z.strictObject({
    essence: TextSchema,
    example: TextSchema,
    links: TextSchema,
    history: TextSchema,
  }),
  /** The labels over the Synonyms and antonyms in «Звʼязки», for one and for several, e.g. "Синонім" / "Синоніми" (board p1). */
  linkLabels: z.strictObject({
    synonyms: z.strictObject({ one: TextSchema, many: TextSchema }),
    antonyms: z.strictObject({ one: TextSchema, many: TextSchema }),
  }),
  /** The heading of the Word History on the card, e.g. "Історія слова". */
  history: TextSchema,
  /** The label before the non-standard forms of the linked Corrections. */
  oftenSaid: TextSchema,
  /** What VoiceOver says a linked Correction's form does when tapped, e.g. "Відкриває виправлення". */
  oftenSaidHint: TextSchema,
  /** The line of the Synonym Row the Word is a member of, e.g. "У синонімічному ряду: {dominant}". */
  synonymRow: templateOf('dominant'),
  /** What VoiceOver says the Synonym Row line does when tapped, e.g. "Відкриває синонімічний ряд". */
  synonymRowHint: TextSchema,
  /** What VoiceOver reads for the Illustration, e.g. "Ілюстрація до слова {lemma}". */
  illustration: templateOf('lemma'),
  /** Self-check: the button that reveals a hidden Word card's meaning, e.g. "Показати значення". */
  reveal: TextSchema,
  /** The Word Chips and the Card back each one turns the card to (ADR 0247). */
  chips: z.strictObject({
    /** What VoiceOver says a tap on a Word Chip does, e.g. "Перевертає картку". */
    hint: TextSchema,
    /** The VoiceOver label of the Card back's way back to the front, e.g. "Назад до слова {word}". */
    back: templateOf('word'),
    /** What the chip is, in the corner of its Card back. */
    kinds: z.strictObject({
      category: TextSchema,
      partOfSpeech: TextSchema,
      /** The same chip on a noun, which carries its gender too. */
      partOfSpeechWithGender: TextSchema,
      register: TextSchema,
      synonym: TextSchema,
    }),
    /** The Card back of the Category; its Mix button takes the texts of `dashboard.category`. */
    category: z.strictObject({
      /** How many Words the Category holds and how many are Known. Takes `{count}`, the `dashboard.categories.count` phrase, and `{known}`. */
      count: templateOf('count', 'known'),
      /** The Word's Subcategory, e.g. "Підкатегорія: {name}". */
      subcategory: templateOf('name'),
      /** The button that opens the Category's screen, e.g. "Слова теми". */
      words: TextSchema,
    }),
    /** The Card back of the part of speech. */
    partOfSpeech: z.strictObject({
      /** The noun's gender as a sentence, e.g. "{gender}."; takes the full gender label with a capital. */
      gender: templateOf('gender'),
      /** How the noun is said with a demonstrative, e.g. "Кажемо: {demonstrative} {word}." */
      say: templateOf('demonstrative', 'word'),
      /** The demonstrative of every gender, e.g. "цей", "ця". */
      demonstratives: z.record(GenderSchema, TextSchema),
      /** The heading over Words of the same part of speech and gender, e.g. "Ще такі в темі «{category}»". */
      more: templateOf('category'),
    }),
    /** The Card back of a register label. */
    register: z.strictObject({
      /** Its title, by register, e.g. "Діалектне слово". */
      titles: z.record(RegisterSchema, TextSchema),
      /** Where a dialect Word is said, e.g. "Де кажуть: {region}." */
      region: templateOf('region'),
      /** The heading over Words with the same register label, e.g. "Ще такі слова". */
      more: TextSchema,
      /** The heading over Words of the same region, e.g. "Ще слова звідти". */
      moreFromRegion: TextSchema,
    }),
    /** The Card back of a Synonym. */
    synonym: z.strictObject({
      /** The button that opens the Synonym's Word, e.g. "Відкрити картку". */
      open: TextSchema,
      /** What it says of a Synonym SLOVO has no Word for. */
      absent: TextSchema,
      /** The button that writes such a Synonym down as an Own Word, e.g. "Додати в мої слова". */
      addToOwnWords: TextSchema,
    }),
  }),
});
