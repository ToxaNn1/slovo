import { z } from 'zod';

import { TextSchema } from '../shared';
import { PluralSchema, templateOf } from './shared';

/** One step of the widget guide: what to do and a hint under it. */
const GuideStepSchema = z.strictObject({
  title: TextSchema,
  hint: TextSchema,
});

/** One step of Android's widget guide, which may need no hint. */
const AndroidStepSchema = GuideStepSchema.partial({ hint: true });

/**
 * The home-screen widget's text. The prebuild writes it into the widget
 * extension's string table, so the Swift code holds no text of its own.
 */
export const WidgetStringsSchema = z.strictObject({
  /** The widget's name in the iOS widget gallery. */
  galleryName: TextSchema,
  /** What the widget does, under its name in the gallery. */
  galleryDescription: TextSchema,
  /** The overline of the Widget Mode Усі слова, e.g. «УСІ СЛОВА». */
  allEntries: TextSchema,
  /** The overline of the Widget Mode Улюблене, e.g. «УЛЮБЛЕНЕ». */
  favorites: TextSchema,
  /** The overline of a Collection's Widget Mode. Takes `{name}`, the Collection's, e.g. «КОЛЕКЦІЯ · {name}». */
  collection: templateOf('name'),
  /** The widget's setting that chooses its Widget Mode, where the reader edits the widget. */
  modeTitle: TextSchema,
  /** Улюблене among the Widget Modes of that setting. */
  modeFavorites: TextSchema,
  /** A Collection among the Widget Modes of that setting; also the overline while the Collection is unknown. */
  modeCollection: TextSchema,
  /** Усі слова among the Widget Modes of that setting. */
  modeAllEntries: TextSchema,
  /** The widget's setting that chooses the Collection, which lists the Collections by name. */
  collectionTitle: TextSchema,
  /**
   * What the widget says before the app wrote a snapshot, while the onboarding
   * is unfinished, or when Усі слова has no Entry: the app is where to fix it.
   */
  openApp: TextSchema,
  /** What Улюблене says with no eligible Favorite. */
  noFavorites: TextSchema,
  /** What a Collection's Widget Mode says when the Collection has no eligible Entry. */
  emptyCollection: TextSchema,
  /** What a Collection's Widget Mode says once the Collection is deleted: pick another mode. */
  deletedCollection: TextSchema,
  /** What the Collection's Widget Mode says before a Collection is chosen. */
  noCollection: TextSchema,
  /** What VoiceOver reads for the lock-screen widget's Streak: the Streak as `{count}`, in one form for every number. */
  streak: TextSchema,
  /** What the medium widget of Усі слова says, with the sleeping Mascot, once today's Word of the Day is Seen. */
  wordOfTheDaySeen: TextSchema,
  /** A Word's example on the large widget, in the Edition's quotes. Takes `{example}`, e.g. «{example}». */
  example: templateOf('example'),
  /** The hint at the foot of the large widget: a tap opens the Entry, where it is read aloud. */
  tapToListen: TextSchema,
  /** The name of the round lock-screen widget of the Daily Goal in the iOS widget gallery. */
  goalGalleryName: TextSchema,
  /** What the Daily Goal widget shows, under its name in the gallery. */
  goalGalleryDescription: TextSchema,
  /** What VoiceOver reads for the Daily Goal ring: the Words Seen today as `{seen}` and the goal as `{goal}`. */
  dailyGoal: templateOf('seen', 'goal'),
  /** The widget's setting «Тло», beside its Widget Mode, that chooses its background. */
  backgroundTitle: TextSchema,
  /** The background that follows the phone's light or dark appearance, the default. */
  backgroundAuto: TextSchema,
  /** The theme's light background. */
  backgroundLight: TextSchema,
  /** The theme's dark background. */
  backgroundDark: TextSchema,
  /** The warm cream background of the Edition's widget palette. */
  backgroundParchment: TextSchema,
  /** The deep blue background of the Edition's widget palette. */
  backgroundBlue: TextSchema,
  /** Category mode among the Widget Modes of the setting «Режим». */
  modeCategory: TextSchema,
  /** The widget's setting that chooses the Word Category, which lists them by name. */
  categoryTitle: TextSchema,
  /** The overline of Category mode. Takes `{name}`, the Word Category's, e.g. «{name}». */
  category: templateOf('name'),
  /** The widget's setting «Нове слово»: how long each Entry stays on the home screen. */
  frequencyTitle: TextSchema,
  /** Five minutes, the default of «Нове слово». */
  frequencyFiveMinutes: TextSchema,
  /** Fifteen minutes among the choices of «Нове слово». */
  frequencyFifteenMinutes: TextSchema,
  /** An hour among the choices of «Нове слово». */
  frequencyHour: TextSchema,
  /** Once a day among the choices of «Нове слово». */
  frequencyDay: TextSchema,
  /** The sticker of the Pinned Word on the home-screen widgets and of an Own Word in «Усі слова», e.g. «МОЄ СЛОВО». */
  pinned: TextSchema,
  /** What VoiceOver reads for the widget's ▶, which opens the Entry and reads its Word. */
  listen: TextSchema,
  /** What VoiceOver reads for the empty heart, which wishes the Entry among the Favorites. */
  favoriteAdd: TextSchema,
  /** What VoiceOver reads for the filled heart, which wishes the Entry out of the Favorites. */
  favoriteRemove: TextSchema,
  /** What VoiceOver reads for the share button, which opens the Entry's share sheet. */
  share: TextSchema,
  /** The Streak at the top of the large widget, e.g. «12 днів», in every plural form. */
  streakDays: PluralSchema,
  /** The name of the Widget Quiz in the iOS widget gallery. */
  quizGalleryName: TextSchema,
  /** What the Widget Quiz does, under its name in the gallery. */
  quizGalleryDescription: TextSchema,
  /** The sticker of the large Widget Quiz, e.g. «ЯКЕ ЦЕ СЛОВО?». */
  quizSticker: TextSchema,
  /** What VoiceOver adds to the Word once an option is tapped. */
  quizRight: TextSchema,
  /** What VoiceOver adds to a wrong option once tapped. */
  quizWrong: TextSchema,
  /** The Widget Quiz's button to the next question, on an option's place once one is tapped, e.g. «Далі →». */
  quizNext: TextSchema,
  /** The widget guide that Settings › «Віджети» opens. */
  guide: z.strictObject({
    /** The title of the screen. */
    title: TextSchema,
    /** The steps, in the order the reader does them. */
    steps: z.tuple([GuideStepSchema, GuideStepSchema, GuideStepSchema]),
    /** The steps to add the lock-screen widget, shown under its preview, in the order the reader does them. */
    lockScreenSteps: z.tuple([GuideStepSchema, GuideStepSchema, GuideStepSchema]),
    /** The steps to add the widget on Android, in the order the reader does them; a step may need no hint. */
    androidSteps: z.tuple([AndroidStepSchema, AndroidStepSchema, AndroidStepSchema]),
    /** The sizes the widget comes in, as the widget gallery lists them. */
    sizes: TextSchema,
    /** The Word the drawing's sample widgets show: its Lemma and short line. */
    sample: z.strictObject({ lemma: TextSchema, definition: TextSchema }),
  }),
});
