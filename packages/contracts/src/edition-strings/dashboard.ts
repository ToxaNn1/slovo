import { z } from 'zod';

import { CorrectionTypeSchema } from '../correction';
import { TextSchema } from '../shared';
import { PluralSchema, templateOf } from './shared';

/** The Dashboard, the home behind «Стрічка». */
export const DashboardStringsSchema = z.strictObject({
  /** The closed hero's button that reveals the Word of the Day, «Розкрий слово». */
  reveal: TextSchema,
  /** The open hero's button that opens the Feed on the Word of the Day card, «Ще про слово →». */
  toCard: TextSchema,
  /** What VoiceOver reads for the Feed header's wordmark, which opens the Dashboard, «SLOVO, на головну». */
  open: TextSchema,
  /** The open hero's kicker, «Слово дня · {day}.{month}». Takes `{day}` and `{month}`, both numbers. */
  kicker: templateOf('day', 'month'),
  /** The closed hero's kicker, «Слово дня · №{number}». Takes `{number}`, the reader's count of Words of the Day. */
  kickerNumber: templateOf('number'),
  /** The line under the closed hero's shout, «Рідкісне. Свіже. Твоє на 24 години.». */
  subtitle: TextSchema,
  /** The line under the open hero's Lemma, «{stress} · {partOfSpeech}». Takes the Lemma with its Stress and the short part of speech. */
  wordLine: templateOf('stress', 'partOfSpeech'),
  /** The label beside the open hero's rarity bars, «Рідкість {rarity}/5». */
  rarity: templateOf('rarity'),
  /** What VoiceOver reads for the rarity bars, «Рідкість {rarity} з 5». */
  rarityLabel: templateOf('rarity'),
  /** The Mood check-in block under the hero. */
  mood: z.strictObject({
    /** The block's title over the Mood tiles, «Як настрій?». */
    question: TextSchema,
    /** The note at the end of the title, «Настрій дня». */
    note: TextSchema,
    /** VoiceOver's hint on the chosen tile while a second tap unpicks it, «Торкнися ще раз, щоб зняти настрій.». */
    unpickHint: TextSchema,
  }),
  /** The block «Минулі Слова дня» under the Mood check-in: the Word of the Day archive's newest days before today. */
  previousWords: z.strictObject({
    /** The block's title, «Минулі Слова дня». */
    title: TextSchema,
  }),
  /** The Correction Types rail and each type's screen. */
  correctionTypes: z.strictObject({
    /** The rail's title, «Виправлення». */
    title: TextSchema,
    /** A tile's count, «Розібрано {x} з {n}». Takes `{x}`, the Corrections «розібрано», and `{n}`, all of the type. */
    workedThrough: templateOf('x', 'n'),
    /** The button that reveals a Correction's standard form and explanation in place, «Відповідь». */
    reveal: TextSchema,
    /** Each Correction Type's tile name and screen title, in the plural, «Суржик». */
    tiles: z.record(CorrectionTypeSchema, TextSchema),
    /** The kicker of a type's screen, «ВИПРАВЛЕННЯ · {count}». Takes `{count}`, the `examples` phrase. */
    kicker: templateOf('count'),
    /** How many Corrections a type's screen holds, «{count} приклади». */
    examples: PluralSchema,
    /** Each Correction Type's line under its title on its screen, «Слова, що прослизають у мову непомітно.». */
    descriptions: z.record(CorrectionTypeSchema, TextSchema),
  }),
  /** The title over the Curated Collections rail and of the grid it opens, «SLOVO пропонує». */
  curatedCollectionsTitle: TextSchema,
  /** A Curated Collection's count of Entries on its tile, «{count} слів». */
  curatedCollectionCount: PluralSchema,
  /** The badge on a Curated Collection card not yet opened, «Нова». */
  curatedCollectionNew: TextSchema,
  /** A Curated Collection's screen and its copy into the reader's Collections. */
  curatedCollection: z.strictObject({
    /** The screen's count, «Знаю {x} з {n}». Takes `{x}`, the Entries marked Known, and `{n}`, those neither Retired nor Hidden. */
    known: templateOf('x', 'n'),
    /** The button that copies it into the reader's Collections, «+ Додати». */
    add: TextSchema,
    /** What the rail and the screen show once a copy is kept, «Додано ✓». */
    added: TextSchema,
    /** The kicker of a collection's screen, «ДОБІРКА · {count}». Takes `{count}`, the `curatedCollectionCount` phrase. */
    kicker: templateOf('count'),
    /** The screen's button beside its plus icon, «ДОДАТИ». */
    addButton: TextSchema,
    /** The screen's button beside its tick once a copy is kept, «ДОДАНО». */
    addedButton: TextSchema,
    /** The VoiceOver hint of the screen's button once a copy is kept, «Торкнися, щоб відкрити копію в Колекціях.». */
    openCopyHint: TextSchema,
    /** The toasts of the screen's button. */
    toasts: z.strictObject({
      /** The copy is made, «Добірка «{name}» тепер у твоїх Колекціях.». Takes `{name}`, the collection's name. */
      added: templateOf('name'),
    }),
    /**
     * The kicker of each card of the collection's Feed, «Добірка · {name} · {place} з {of}».
     * Takes `{name}`, the collection's name, `{place}`, the card's place from the tapped Entry, and `{of}`, the collection's Entries.
     */
    feedKicker: templateOf('name', 'place', 'of'),
  }),
  /** The Categories of Words: the Dashboard rail, the grid and the kicker of a Category screen. */
  categories: z.strictObject({
    /** The rail's and the grid's title, «Категорії»; the count beside it is the bare number. */
    title: TextSchema,
    /** The kicker of a Category screen, «КАТЕГОРІЯ · {count}». Takes `{count}`, the `count` phrase. */
    kicker: templateOf('count'),
    /** How many live Words a Category holds, «{count} слів». */
    count: PluralSchema,
  }),
  /** The Categories of Corrections: the grid and the kicker of a Category screen. */
  correctionCategories: z.strictObject({
    /** The grid's title, «Виправлення»; the count beside it is the bare number. */
    title: TextSchema,
    /** The kicker of a Category screen, «КАТЕГОРІЯ · {count}». Takes `{count}`, the `count` phrase. */
    kicker: templateOf('count'),
    /** How many live Corrections a Category holds, «{count} виправлень». */
    count: PluralSchema,
  }),
  /** A Category screen of either list. */
  category: z.strictObject({
    /** The line over a quiet Category's name, «Категорія». */
    quiet: TextSchema,
    /** The right button while the Category is out of the Mix, «ДОДАТИ». */
    add: TextSchema,
    /** The right button while the Category is in the Mix, «У МІКСІ». */
    inMix: TextSchema,
    /** The right button while only some of the Category's Subcategories are in the Mix, «ЧАСТКОВО» (ADR 0238). */
    partlyInMix: TextSchema,
    /** The last tile among a Category's Subcategories, which opens all its Words, «Усі слова». */
    allWords: TextSchema,
    /** The hero's progress, «ЗНАЮ {x} З {n}». Takes `{x}`, the Entries marked Known, and `{n}`, the live ones. */
    known: templateOf('x', 'n'),
    /** The stamp on a card marked Known, «ЗНАЮ». */
    knownStamp: TextSchema,
    /**
     * The kicker of a card in the Category's Feed, «Категорія · {name} · {place} з {of}», drawn in capitals.
     * Takes `{name}`, the Category's display name, `{place}`, the card's place from the tapped Word, and `{of}`, the Category's Words.
     */
    feedKicker: templateOf('name', 'place', 'of'),
    /** The same kicker in a Subcategory's Feed, «Підкатегорія · {name} · {place} з {of}», of the Subcategory's name and Words. */
    subcategoryFeedKicker: templateOf('name', 'place', 'of'),
    /** The toasts of the right button. Each takes `{name}`, the display name of the Category or the Subcategory. */
    toasts: z.strictObject({
      /** «„{name}“ тепер у твоєму Міксі.» */
      added: templateOf('name'),
      /** «„{name}“ прибрано з Міксу.» */
      removed: templateOf('name'),
    }),
  }),
});
