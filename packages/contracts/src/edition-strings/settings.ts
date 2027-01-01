import { z } from 'zod';

import { TextSizeSchema, ThemeSchema } from '../edition';
import { TextSchema } from '../shared';
import { PluralLabelSchema, PluralSchema, pluralOf, templateOf } from './shared';

/**
 * A sentence of a guide to another app, in parts: its words, and the buttons of that app, drawn
 * in the sentence where they are named. A button is its label, with an icon where it has one, or
 * an icon alone, which VoiceOver reads as `spoken`. A part that starts with a punctuation mark
 * closes up to the button before it.
 */
const GuideSentenceSchema = z
  .array(
    z.union([
      TextSchema,
      z.strictObject({ button: TextSchema, icon: z.literal('search').optional() }),
      z.strictObject({ icon: z.enum(['plus', 'down']), spoken: TextSchema }),
    ]),
  )
  .min(1);

export type GuideSentence = z.infer<typeof GuideSentenceSchema>;

export const SettingsStringsSchema = z.strictObject({
  /** The Settings screen title. */
  title: TextSchema,
  /** The label over the Theme choice. */
  theme: TextSchema,
  /** The name of every Theme. */
  themes: z.record(ThemeSchema, TextSchema),
  /** «Без лічильників»: the switch that hides every counter while counting goes on, and the explanation under it. */
  noCounters: z.strictObject({ title: TextSchema, explanation: TextSchema }),
  /** The switch that turns Self-check on. */
  selfCheck: TextSchema,
  /** The switch that makes the Decor follow the Season and the Holidays, and the explanation under it. */
  seasonalDecor: z.strictObject({ title: TextSchema, explanation: TextSchema }),
  /** «Менше руху»: the switch that calms every animation, and the explanation under it. */
  reduceMotion: z.strictObject({ title: TextSchema, explanation: TextSchema }),
  /** The switch that shares the Community Counters, and the explanation under it. */
  anonymousStats: z.strictObject({ title: TextSchema, explanation: TextSchema }),
  /**
   * The screen «Ціль і серія» (ADR 0244): the Daily Goal or the Weekly Goal in Words
   * Seen, or «Без цілі», then «Показувати серію» and the row to «Перерва».
   */
  dailyGoal: z.strictObject({
    title: TextSchema,
    /** A Daily Goal as the Settings row names it, e.g. «25 слів». */
    goal: PluralSchema,
    /** A Weekly Goal as the Settings row names it, e.g. «50 слів на тиждень». */
    weekGoal: PluralSchema,
    none: TextSchema,
    /** The group of the goal and its three segments. */
    goalGroup: TextSchema,
    per: z.strictObject({ day: TextSchema, week: TextSchema, none: TextSchema }),
    /** What VoiceOver reads for the stepper and its − and + tiles. */
    stepper: TextSchema,
    fewer: TextSchema,
    more: TextSchema,
    /** The line under the stepper: a Daily Goal and a Weekly Goal, each takes `{count}`. */
    dayLine: PluralSchema,
    weekLine: PluralSchema,
    /** The line under «Без цілі». */
    noneLine: TextSchema,
    /** The group of the Streak: its switch with its line, and the Break's row with its line. */
    streakGroup: TextSchema,
    showStreak: TextSchema,
    showStreakLine: TextSchema,
    breakRow: TextSchema,
    breakLine: TextSchema,
  }),
  /**
   * «Рідкість», the Rarity Range (ADR 0156): its label and the picker's range, `{from}` to `{to}`,
   * e.g. «від 2 до 4», or one rarity, `{rarity}`, e.g. «лише 3».
   */
  rarity: z.strictObject({
    title: TextSchema,
    range: templateOf('from', 'to'),
    single: templateOf('rarity'),
    /** What a screen reader names one bar of the picker, `{rarity}`, e.g. «Рідкість 3». */
    bar: templateOf('rarity'),
    /** The line under the picker's bars that says how a range is picked. */
    hint: TextSchema,
  }),
  /** The heads of the Settings groups, as the board names them. */
  groups: z.strictObject({
    /** The Theme, motion, Seasonal Decor and the font size. */
    look: TextSchema,
    /** Sounds, vibration, the Notifications and the widgets. */
    sound: TextSchema,
    /** The Daily Goal, My Mix and the rows of learning. */
    learning: TextSchema,
    /** The Account, the anonymous statistics and About. */
    account: TextSchema,
  }),
  /** The names of the rows under the Theme and the font size. */
  rows: z.strictObject({
    notifications: TextSchema,
    myMix: TextSchema,
    hidden: TextSchema,
    about: TextSchema,
    /** The row that opens the Break screen, e.g. «Перерва». */
    streakBreak: TextSchema,
    /** The row that opens the Badges screen, e.g. «Відзнаки». */
    badges: TextSchema,
    /** The row that retakes the questionnaire, e.g. «Анкета: підлаштувати Стрічку». */
    questionnaire: TextSchema,
    /** The row that shows the Feed's gestures hint once more, e.g. «Показати підказку жестів». */
    gesturesHint: TextSchema,
    /** The row that opens the Profile, e.g. «Профіль». */
    profile: TextSchema,
    /** The row that opens the text-size screen, e.g. «Шрифт і розмір». */
    textSize: TextSchema,
    /** The row that opens the Widgets screen, e.g. «Віджети». */
    widgets: TextSchema,
    /** The row that opens the app icon screen, e.g. «Іконка застосунку». */
    appIcon: TextSchema,
    /** The row that opens the daily wallpaper screen, e.g. «Шпалери». */
    wallpaper: TextSchema,
    /** The row that opens the Account screen, e.g. «Акаунт і синхронізація». */
    account: TextSchema,
    /** The row that opens the privacy screen, e.g. «Конфіденційність». */
    privacy: TextSchema,
    /** The row that opens the Help screen, e.g. «Допомога». */
    help: TextSchema,
  }),
  /** The line under each Settings row's title, as board 11 draws it; a row the board does not draw has one of its own. */
  rowSubtitles: z.strictObject({
    theme: TextSchema,
    sounds: TextSchema,
    vibration: TextSchema,
    notifications: TextSchema,
    widgets: TextSchema,
    /** The same row on Android, whose widget is on the home screen alone. */
    androidWidgets: TextSchema,
    textSize: TextSchema,
    appIcon: TextSchema,
    wallpaper: TextSchema,
    dailyGoal: TextSchema,
    selfCheck: TextSchema,
    myMix: TextSchema,
    hidden: TextSchema,
    streakBreak: TextSchema,
    /** The Break row's line while a Break runs. Takes `{date}`, its last day. */
    streakBreakRunning: templateOf('date'),
    badges: TextSchema,
    questionnaire: TextSchema,
    gesturesHint: TextSchema,
    profile: TextSchema,
    privacy: TextSchema,
    help: TextSchema,
    /** The Account row while signed out. */
    signedOut: TextSchema,
    /** The Account row while signed in. */
    signedIn: TextSchema,
    /** The About row. Takes `{version}` and `{build}`, e.g. «Версія 1.0 (312)» (ADR 0044). */
    about: templateOf('version', 'build'),
  }),
  /** The three-step text size screen: its title, the line under it, the sample and each step's name and explaining line. */
  textSize: z.strictObject({
    title: TextSchema,
    subtitle: TextSchema,
    sizes: z.record(TextSizeSchema, TextSchema),
    explanations: z.record(TextSizeSchema, TextSchema),
    /** The sample Word, drawn at the size chosen. */
    preview: z.strictObject({ lemma: TextSchema, definition: TextSchema }),
  }),
  /**
   * The app icon screen: its title, the line under the icons and each
   * icon's name by its id in the AppConfig's list of app icons.
   */
  appIcons: z.strictObject({
    title: TextSchema,
    note: TextSchema,
    names: z.record(z.string(), TextSchema),
  }),
  /** The Widgets screen: its title, the line under it and the names of the view-only previews. */
  widgets: z.strictObject({
    title: TextSchema,
    subtitle: TextSchema,
    /** The same line on Android, whose widget is on the home screen alone. */
    androidSubtitle: TextSchema,
    previews: z.strictObject({
      small: TextSchema,
      medium: TextSchema,
      large: TextSchema,
      lockScreen: TextSchema,
    }),
    /** The heading over the Word widget's preview, the name it has in the widget gallery, e.g. «Рідкісне слово». */
    word: TextSchema,
    /** The heading over the Widget Quiz's preview, the name it has in the widget gallery, e.g. «Вікторина «Яке це слово?»». */
    quiz: TextSchema,
    /** Under the Word widget's preview: how to choose its Word Category, how often a new Word comes and its «Тло». */
    editHint: TextSchema,
    /** The same under its lock-screen preview, which has no «Тло». */
    lockScreenHint: TextSchema,
    /** Under the Widget Quiz's preview: how to change its «Тло», all it lets the reader choose. */
    quizHint: TextSchema,
  }),
  /**
   * The daily wallpaper guide «Шпалери» (board 16 Б): what comes out of it, the steps of the
   * Shortcuts automation, one to a screen, and the check at its end.
   */
  wallpaper: z.strictObject({
    /** The name of the screen, over its last page. */
    title: TextSchema,
    /** The first page: what the reader gets, why it takes Shortcuts, and the button that starts the steps. */
    intro: z.strictObject({ title: TextSchema, text: TextSchema, start: TextSchema }),
    /** The day on the drawn lock screen, e.g. «неділя, 27 грудня». Takes `{weekday}`, one of `weekdays`, `{day}` and `{month}`. */
    day: templateOf('weekday', 'day', 'month'),
    /** The full weekday names as `day` takes them, Monday first. */
    weekdays: z.array(TextSchema).length(7),
    steps: z.array(GuideSentenceSchema).min(1),
    /** Where the reader is, beside the bar, e.g. «1 з 4». */
    progress: templateOf('n', 'total'),
    /** The same as VoiceOver reads it, e.g. «Крок 1 з 4». */
    progressLabel: templateOf('n', 'total'),
    /** The button to the next step; its arrow is drawn. */
    next: TextSchema,
    openShortcuts: TextSchema,
    /** The toast when Shortcuts did not open, most likely because the reader deleted it. */
    openShortcutsFailed: TextSchema,
    /** The last page: its heading, what to look over, and the button that closes the guide. */
    check: z.strictObject({
      title: TextSchema,
      items: z.array(TextSchema).min(1),
      done: TextSchema,
    }),
  }),
  /** The privacy screen «Конфіденційність» (ADR 0135): the one switch of ADR 0068 and the Data export. */
  privacy: z.strictObject({
    title: TextSchema,
    /** The switch that gates Analytics and the Community Counters; `anonymousStats.explanation` stays under it. */
    statsTitle: TextSchema,
    /** «Експортувати мої дані»: its row, the line under it, the title of the file handed to the share window, and a failure. */
    dataExport: z.strictObject({
      title: TextSchema,
      subtitle: TextSchema,
      fileTitle: TextSchema,
      /** The file's name without its extension, as the place it is sent to shows it, e.g. «SLOVO — мої дані». */
      fileName: TextSchema,
      failed: TextSchema,
    }),
  }),
  /** «Скинути прогрес»: the button at the bottom of Settings, its sheet and the toast after it. */
  progressReset: z.strictObject({
    button: TextSchema,
    title: TextSchema,
    message: TextSchema,
    cancel: TextSchema,
    confirm: TextSchema,
    done: TextSchema,
  }),
  /** The Questionnaire retake screen: its title and the one button that applies the answers. */
  questionnaireRetake: z.strictObject({ title: TextSchema, done: TextSchema }),
  /** The Badges screen: the Badges in a grid by family, each earned with its date, or its progress (ADR 0066). */
  badges: z.strictObject({
    title: TextSchema,
    /** How many Badges of a family, or of all, are earned, e.g. «10 з 21». */
    earnedOf: templateOf('earned', 'total'),
    /** An earned Badge. Takes `{date}`, the day it was earned, e.g. «20.10.2026». */
    earned: templateOf('date'),
    /** A Badge of one first time (a win, a right answer on a rarity) not earned yet. */
    notYet: TextSchema,
    /** The progress of an unearned Badge by its condition, `{current}` of `{count}`. */
    progress: z.strictObject({
      days: pluralOf('current'),
      entries: pluralOf('current'),
      rightAnswers: pluralOf('current'),
      level: pluralOf('current'),
    }),
    /** The status on the Badges screen of a Badge not started, or waiting for an easier one, e.g. «Закрита». */
    cardLocked: TextSchema,
    /** The status on the Badges screen of a Badge in progress, e.g. «12 з 30». */
    cardProgress: templateOf('current', 'target'),
    /** The Badge families overview heading the Badges screen. */
    families: z.strictObject({
      /** How many Badges a family holds, e.g. «5 відзнак». */
      count: PluralSchema,
      /** The label before a family's shape, e.g. «ФОРМА». */
      shape: TextSchema,
      /** The name of each Badge shape, e.g. «Шестикутник». */
      shapes: z.strictObject({
        hexagon: TextSchema,
        shield: TextSchema,
        circle: TextSchema,
        tile: TextSchema,
        wedge: TextSchema,
        diamond: TextSchema,
        checker: TextSchema,
      }),
    }),
    /** The ink tag on an earned Badge the reader has not opened yet, e.g. «НОВА». */
    newTag: TextSchema,
    /** The sheet a tap on any Badge opens (p3, p4). */
    sheet: z.strictObject({
      /** The kicker over the mark, e.g. «ВІДЗНАКА». */
      kicker: TextSchema,
      /** An unearned Badge's line, e.g. «Ще ні · 23 з 30 днів». Takes `{progress}`, one of the `progress` forms. */
      notYet: templateOf('progress'),
      /** The button that closes the sheet, e.g. «ГОТОВО». */
      done: TextSchema,
    }),
  }),
  /** The Profile: the reader's whole progress, with its Badges as the Badges screen words them. */
  profile: z.strictObject({
    title: TextSchema,
    /** The header's line under the name. Takes `{level}` and `{name}`, e.g. «Рівень 3 — Знавець». */
    headerLevel: templateOf('level', 'name'),
    /** The reader's name: its row, the row's value without a name, the sheet, and the line when it is too long. */
    readerName: z.strictObject({
      row: TextSchema,
      empty: TextSchema,
      title: TextSchema,
      placeholder: TextSchema,
      save: TextSchema,
      /** Takes `{count}` and `{max}`, e.g. «5 / 24». */
      counter: templateOf('count', 'max'),
      /** Takes `{max}`. */
      tooLong: templateOf('max'),
    }),
    /** The Level on the card's slanted label, e.g. «Рівень 7 · Читач». Takes `{level}` and `{name}`. */
    levelChip: templateOf('level', 'name'),
    /**
     * The line under the Active Days calendar while today waits for its Daily Goal, by the goal's
     * plural form: `{seen}` Words Seen today of `{count}`, e.g. «Сьогодні зарахується, коли виконаєш ціль: 3 з 10 слів».
     */
    todayPending: pluralOf('seen'),
    /** The goal's card: its title by the goal's length and the Words seen, e.g. «142 з 350 слів». */
    goal: z.strictObject({
      day: TextSchema,
      week: TextSchema,
      words: pluralOf('seen'),
    }),
    /** The XP towards the next Level, e.g. «40 з 120 XP до наступного рівня». */
    toNext: templateOf('progress', 'toNext'),
    /** All XP ever earned, e.g. «Усього XP: 860». */
    totalXp: templateOf('count'),
    /** The heading over the confirmed Entries by rarity. */
    confirmed: TextSchema,
    /** The confirmed Entries of one rarity, e.g. «Рідкість 3: 14». */
    confirmedOfRarity: templateOf('rarity', 'count'),
    /** The two tabs under the card: the Badges, and the calendar with the Streak's cards. */
    tabs: z.strictObject({ badges: TextSchema, streak: TextSchema }),
    /** The Badges' tab. */
    badgeShelf: z.strictObject({
      /** The label over the name of the Badge nearest to earned, e.g. «Наступна». */
      next: TextSchema,
      /** The heading over the Badges earned. */
      earned: TextSchema,
      /** The heading over a few Badges not earned yet. */
      ahead: TextSchema,
      /** The button that opens the Badges screen. */
      all: TextSchema,
    }),
    /** The heading over each Game Mode's Best result. */
    gameBest: TextSchema,
    /** A Game Mode with no finished Game yet. */
    noGameBest: TextSchema,
    /** The button that shares the Level. */
    shareLevel: TextSchema,
    /** The text the Level is shared with, e.g. «Мій рівень — 3 · Читач». */
    shareMessage: templateOf('level', 'name'),
    /** The Level card's title, e.g. «7 · Читач». Takes `{level}` and `{name}`, the Level's Edition name. */
    level: templateOf('level', 'name'),
    /** The XP still to go, e.g. «Ще 320 XP до рівня 8». Takes `{xp}`, which is `levelLeftXp`, and `{next}`, the next Level. */
    levelLeft: templateOf('xp', 'next'),
    /** The amount in `levelLeft`, set bold, e.g. «320 XP». */
    levelLeftXp: templateOf('left'),
    /** The word under the Best Streak's number in its tile beside the Streak, e.g. «Найдовша». */
    record: TextSchema,
    /** The Best Streak beside the Streak as VoiceOver reads its tile, e.g. «найдовша 12 днів». */
    bestStreak: PluralSchema,
    /** The Level ladder (10.8): one card per Level name. */
    ladder: z.strictObject({
      /** A name's range of Levels, e.g. «Рівні 15–19». */
      range: templateOf('from', 'to'),
      /** The last name's range, which has no top, e.g. «Рівні 25+». */
      rangeFrom: templateOf('from'),
      /** A name already passed, e.g. «ПРОЙДЕНО». */
      passed: TextSchema,
      /** The current name, e.g. «ЗАРАЗ». */
      current: TextSchema,
      /** A name still ahead, e.g. «ПОПЕРЕДУ». */
      ahead: TextSchema,
    }),
    /** The new Level screen (p6); the Mascot says the Edition's `newLevel` line. */
    newLevel: z.strictObject({
      /** The giant word the number is stamped into, e.g. «РІВЕНЬ». */
      kicker: TextSchema,
      /** The line under the number, e.g. «Рівень 8 — Читач». Takes `{level}` and `{name}`. */
      title: templateOf('level', 'name'),
      /** The button that closes the screen, e.g. «ГОТОВО». */
      done: TextSchema,
    }),
    /** The Break card while a Break runs (p1). */
    breakCard: z.strictObject({
      /** The kicker, e.g. «ПЕРЕРВА». */
      kicker: TextSchema,
      /** The paused Streak, e.g. «Серія на паузі: 12». */
      paused: templateOf('count'),
      /** The Break's last day, e.g. «Перерва триває до 12 листопада включно.» */
      until: templateOf('date'),
      /** The first day the next Break may start, e.g. «Наступну перерву можна почати з 12 грудня.» */
      next: templateOf('date'),
    }),
    /** The Streak freeze card (p2), in the sheet its row opens. */
    freezeCard: z.strictObject({
      /** The row's name, e.g. «Заморозка». */
      row: TextSchema,
      /** The freezes held, at the row's end, e.g. «1 в запасі». */
      rowHeld: templateOf('count'),
      /** The sheet's close button. */
      close: TextSchema,
      title: TextSchema,
      /** The chip of the freezes held, e.g. «2 У ЗАПАСІ». */
      held: templateOf('count'),
      /** What a freeze does. */
      explanation: TextSchema,
      /** The caption under the Streak tile's big number, e.g. «днів поспіль». */
      streakDays: PluralLabelSchema,
      /** The caption under the big number of days the freezes saved, e.g. «заморозка врятувала день». */
      saved: PluralLabelSchema,
    }),
    /** An earned Badge stamped on red (board 10.7). */
    badgeStamp: z.strictObject({
      /** The giant cream word behind the mark, e.g. «ВІДЗНАКА» (10.7). */
      kicker: TextSchema,
      /** The ribbon of the last frame, e.g. «ТЕПЕР ТВОЯ». */
      ribbon: TextSchema,
      /** The button that closes the stamp, e.g. «ГОТОВО». */
      done: TextSchema,
      /** The line under the Badge's name, also on the in-Game toast, e.g. «Нова відзнака — тепер вона твоя назавжди.». */
      line: TextSchema,
    }),
  }),
  /** The Break screen: what a Break does, its length, whether one can start today and how one ends early (ADR 0066). */
  streakBreak: z.strictObject({
    title: TextSchema,
    /** What a Break does and how often it can start. */
    explanation: TextSchema,
    /** The label over the length choice, in days. */
    length: TextSchema,
    /** The button that starts the Break of the length chosen. */
    start: TextSchema,
    /** What VoiceOver reads for the stepper's − and + buttons. */
    fewerDays: TextSchema,
    moreDays: TextSchema,
    /** Under the stepper at 7, the longest a Break can be (ADR 0066). */
    most: TextSchema,
    /** Under the stepper at the Break days left in the 30 days, fewer than 7. */
    mostLeft: PluralSchema,
    /** While a Break runs, its days from today to its last day, both included. */
    daysLeft: PluralSchema,
    /** While a Break runs. Takes `{date}`, its last day, e.g. «20.10». */
    running: templateOf('date'),
    /** The button that ends the running Break today. */
    end: TextSchema,
    /** The dialog that asks before the running Break ends today, as «Скинути прогрес» asks. */
    endConfirm: z.strictObject({
      title: TextSchema,
      /** What ending it does: today counts again, the days not used come back. */
      message: TextSchema,
      cancel: TextSchema,
      confirm: TextSchema,
    }),
    /** While the next Break waits. Takes `{date}`, the first day it can start, e.g. «13.11». */
    waiting: templateOf('date'),
  }),
  /** The «Звуки» row and the Vibration row. */
  sounds: z.strictObject({
    sounds: TextSchema,
    vibration: TextSchema,
  }),
  /** The «Голос диктора» row and the Narrator Voice screen. */
  narratorVoice: z.strictObject({
    /** The row's title. */
    row: TextSchema,
    /** The row's line under the title. */
    rowSub: TextSchema,
    /** The screen's title. */
    title: TextSchema,
    /** The line under the title. */
    lead: TextSchema,
    /** Over the sample Word. Takes `{name}`, the voice that reads it, in capitals. */
    reading: templateOf('name'),
    /** The label over the voices. */
    choose: TextSchema,
    /** The button that reads the sample Word in the chosen voice. */
    play: TextSchema,
    /** The same button while the voice reads. */
    pause: TextSchema,
  }),
  /** The «Кольори» row and its screen: the Colour Sets and the Word Fonts (CONTEXT.md, Colour Set, Word Font). */
  colors: z.strictObject({
    /** The row's title, and the screen's. */
    row: TextSchema,
    /** The row's line under the title. */
    rowSub: TextSchema,
    /** The name of every Colour Set, by its id in the Edition tokens, e.g. «Кіновар». */
    sets: z.record(z.string(), TextSchema),
    /** The label over the Word Font choice. */
    font: TextSchema,
    /** The name of every Word Font, by its id in the Edition tokens, e.g. «Книжний». */
    fonts: z.record(z.string(), TextSchema),
  }),
  /** The «Фон Стрічки» row and its screen (CONTEXT.md, Feed Background). */
  feedBackground: z.strictObject({
    /** The row's title, and the screen's. */
    row: TextSchema,
    /** The row's line under the title. */
    rowSub: TextSchema,
    /** The choice of no background, «Без фону». */
    none: TextSchema,
    /** The name of every Feed Background, by its id in the Edition tokens, e.g. «Осінь». */
    names: z.record(z.string(), TextSchema),
    /** The author of the picked photo; takes `{author}`. */
    credit: templateOf('author'),
  }),
  /** The «Музика Стрічки» row, its screen and its button in the Feed (CONTEXT.md, Feed Music). */
  feedMusic: z.strictObject({
    /** The row's title, and the screen's. */
    row: TextSchema,
    /** The row's line under the title. */
    rowSub: TextSchema,
    /** The line under the screen's title: when it plays and when it keeps silent. */
    lead: TextSchema,
    /** The choice of no music, «Без музики». */
    none: TextSchema,
    /** The name of every Feed Music, by its id in the Edition tokens. */
    names: z.record(z.string(), TextSchema),
    /** What the piece is called and who made it, under its name; takes `{title}` and `{author}`. */
    credit: templateOf('title', 'author'),
    /** Under the list: where the music comes from, its licence and what was changed in it, as CC BY asks. */
    licenceNote: TextSchema,
    /** The row that opens the page the music comes from. */
    source: TextSchema,
    /** The row that opens the licence. */
    licence: TextSchema,
    /** How VoiceOver reads the Feed's button while the music plays, e.g. «Вимкнути музику». */
    mute: TextSchema,
    /** The same while it is silent, e.g. «Увімкнути музику». */
    unmute: TextSchema,
  }),
  /** Settings › «Допомога»: its rows and the toast of the copied Support code (ADR 0245). */
  help: z.strictObject({
    /** Opens the Feedback form, e.g. «Написати нам». */
    write: TextSchema,
    /** Opens the store's review page, e.g. «Оцінити в App Store». */
    rate: TextSchema,
    /** The row of the Support code, e.g. «Код для підтримки». */
    supportCode: TextSchema,
    /** The line under it, e.g. «Торкнись, щоб скопіювати». */
    supportCodeLine: TextSchema,
    /** The toast once the code is copied. */
    copied: TextSchema,
  }),
  /** The About screen. */
  about: z.strictObject({
    /** The giant letter on the red panel. */
    glyph: TextSchema,
    /** The Edition's line under its name. */
    editionLine: TextSchema,
    /** The installed build's line. Takes `{version}` and `{build}`. */
    versionLine: templateOf('version', 'build'),
    /** The same line without a build number of the app's own, under Expo Go. Takes `{version}`. */
    versionAlone: templateOf('version'),
    /** The Update channel the build listens to, `beta` or `production` (ADR 0167). Takes `{channel}`. */
    channelLine: templateOf('channel'),
    /** The day the update the build runs was made, e.g. «Оновлення від 18 листопада». Takes `{day}` and `{month}`, one of `dates.months`. */
    updateLine: templateOf('day', 'month'),
    /** What SLOVO is. */
    description: TextSchema,
    /** Where the words come from. */
    sources: TextSchema,
    /** The rows that open the Edition's legal pages in the browser. */
    privacyPolicy: TextSchema,
    terms: TextSchema,
  }),
});
