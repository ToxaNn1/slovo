/**
 * The catalogue of the Feature Switches (ADR 0199): one record per switch,
 * the only place that says what a switch is. The Edition's schema takes its
 * keys from here, `DEPENDS_ON` its dependencies, the admin its name, line and
 * group. The JSDoc above a record is the switch's meaning.
 */

/** The parts of the app the admin groups the Feature Switches by. */
export type FeatureSwitchGroup =
  | 'content'
  | 'feed'
  | 'games'
  | 'crossword'
  | 'progress'
  | 'notifications'
  | 'widgets'
  | 'account'
  | 'onboarding'
  | 'look'
  | 'analytics';

/** What the catalogue holds of one Feature Switch, given the names of all of them. */
export interface FeatureSwitchRecord<Switch extends string = string> {
  /** The owner's name of the switch in the admin, in Ukrainian. */
  readonly name: string;
  /** One plain line in the admin on what the switch turns on in the app, in Ukrainian. */
  readonly line: string;
  /** The part of the app the admin shows the switch under. */
  readonly group: FeatureSwitchGroup;
  /**
   * The switches this feature stands on: it is in effect only while each of
   * them is in effect too. None: it depends on nothing.
   */
  readonly dependsOn?: readonly Switch[];
}

/** The catalogue as written, checked: every record complete and every dependency a switch of it. */
function catalogue<
  const Catalogue extends { [S in keyof Catalogue]: FeatureSwitchRecord<keyof Catalogue & string> },
>(
  records: Catalogue,
): { readonly [S in keyof Catalogue]: FeatureSwitchRecord<keyof Catalogue & string> } {
  return records;
}

/** Every Feature Switch, in the order the Edition declares them. */
export const FEATURE_SWITCHES = catalogue({
  game: {
    name: 'Ігри',
    line: 'Вкладка з іграми на запамʼятовування слів.',
    group: 'games',
  },
  corrections: {
    name: 'Виправлення',
    line: 'Картки з типовими помилками і тим, як казати правильно.',
    group: 'content',
  },
  /** Idioms: the third kind of Entry, idioms and place names. */
  idioms: {
    name: 'Фразеологізми',
    line: 'Картки з приказками, фразеологізмами й назвами місць.',
    group: 'content',
  },
  /**
   * The Idioms of Idiom Type `placeName`: off, every place name leaves the
   * Feed, Search, the Game, the Curated Collections and every other place an
   * Entry is picked, while the other Idioms stay; off while `idioms` is.
   */
  placeNames: {
    name: 'Топоніми',
    line: 'Картки з назвами місць і історіями цих назв.',
    group: 'content',
    dependsOn: ['idioms'],
  },
  /** Synonym Rows: the fourth kind of Entry, a dominant word and a row of its synonyms. */
  synonymRows: {
    name: 'Ряди синонімів',
    line: 'Картки з головним словом і рядом його синонімів.',
    group: 'content',
  },
  /** Tips: the fifth kind of Entry, rules of good speech. */
  tips: {
    name: 'Поради',
    line: 'Картки з правилами гарної мови.',
    group: 'content',
  },
  /** The Account, under the Edition's `accountName`: its Settings row, its screen and the backend's answers to it. */
  account: {
    name: 'Обліковий запис',
    line: 'Рядок у налаштуваннях і екран для входу в обліковий запис.',
    group: 'account',
  },
  /** Sign in with Google: the second Sign-in method, its button and the backend's procedure for it (ADR 0047). */
  googleSignIn: {
    name: 'Вхід через Google',
    line: 'Кнопка входу в обліковий запис через Google.',
    group: 'account',
  },
  /** Sign in with Apple: the third Sign-in method, its button on iOS and the backend's procedure for it. */
  signInWithApple: {
    name: 'Вхід через Apple',
    line: 'Кнопка входу в обліковий запис через Apple на iOS.',
    group: 'account',
  },
  /** Sync: the background exchange of the reader's words with their Account. Apart from `account`, so Sync can stop while sign-in keeps working. */
  sync: {
    name: 'Синхронізація',
    line: 'Слова читача самі зберігаються в його обліковому записі.',
    group: 'account',
    dependsOn: ['account'],
  },
  /** Content updates: the app's daily check for a newer Language Pack. */
  contentUpdates: {
    name: 'Оновлення слів',
    line: 'Застосунок щодня шукає нову версію словника.',
    group: 'content',
  },
  /** Notifications: the daily reminders the Core plans. */
  notifications: {
    name: 'Нагадування',
    line: 'Щоденні сповіщення, які нагадують зайти в застосунок.',
    group: 'notifications',
  },
  /** The home-screen widget: the Widget Snapshot and the widget it feeds. */
  widget: {
    name: 'Віджет',
    line: 'Віджет на головному екрані телефона.',
    group: 'widgets',
  },
  /**
   * The widget's Streak: the flame and its number on the small, medium and
   * round lock-screen widgets, in the Widget Snapshot. The key keeps its old
   * name, from when it drew the Daily Goal ring, as stored switches use it.
   */
  widgetGoalRing: {
    name: 'Серія у віджеті',
    line: 'Віджети показують серію вогником із числом.',
    group: 'widgets',
  },
  /** The lock-screen widget: its families in the widget extension and its content in the Widget Snapshot. */
  lockScreenWidget: {
    name: 'Віджет екрана блокування',
    line: 'Віджет, який видно на заблокованому екрані.',
    group: 'widgets',
  },
  /** The widget's buttons: the heart, the sound and the share button on an Entry, `buttons` in the Widget Snapshot. Off while `widget` is. */
  widgetButtons: {
    name: 'Кнопки у віджеті',
    line: 'На віджеті є кнопки: серце, звук і «Поділитися».',
    group: 'widgets',
    dependsOn: ['widget'],
  },
  /** The Widget Quiz: a question on a Definition with 4 Words to choose from, `quiz` in the Widget Snapshot. Off while `widget` is. */
  widgetQuiz: {
    name: 'Вікторина у віджеті',
    line: 'Віджет питає значення слова й пропонує 4 варіанти відповіді.',
    group: 'widgets',
    dependsOn: ['widget'],
  },
  /** Category mode and the «Нове слово» frequency: the widget shows the Words of one Word Category, `categories` in the Widget Snapshot. Off while `widget` is. */
  widgetCategoryMode: {
    name: 'Категорії у віджеті',
    line: 'Віджет показує слова однієї категорії, а читач обирає, як часто зʼявляється нове слово.',
    group: 'widgets',
    dependsOn: ['widget'],
  },
  /** The Pinned Word: «Закріпити на віджеті» on an Entry keeps it on every home-screen widget for 24 hours, `pinned` in the Widget Snapshot. Off while `widget` is. */
  widgetPin: {
    name: 'Закріплене слово',
    line: 'Слово можна закріпити на віджеті на добу.',
    group: 'widgets',
    dependsOn: ['widget'],
  },
  /** Share Cards: the buttons that make and share an image of an Entry. */
  shareCards: {
    name: 'Картки для поширення',
    line: 'Кнопки, що роблять із запису картинку, якою можна поділитися.',
    group: 'content',
  },
  /** Pronunciation: the buttons that play a Word's audio. */
  pronunciation: {
    name: 'Вимова',
    line: 'Кнопки, що озвучують слово.',
    group: 'content',
  },
  /** «Голос диктора»: the reader's choice of the Narrator Voice that reads; off while `pronunciation` is, and off the default voice reads. */
  narratorVoice: {
    name: 'Голос диктора',
    line: 'Читач сам обирає голос, яким озвучуються слова.',
    group: 'content',
    dependsOn: ['pronunciation'],
  },
  /** Recordings only: the device voice never reads a Word, and a Word without a Recording in the chosen Narrator Voice shows a disabled sound button (ADR 0195). */
  recordedOnly: {
    name: 'Лише записи',
    line: 'Слово озвучує тільки записаний голос; без запису кнопка вимкнена й пояснює чому.',
    group: 'content',
    dependsOn: ['pronunciation'],
  },
  /** The Word of the Day: its pick, its notification and its widget. */
  wordOfTheDay: {
    name: 'Слово дня',
    line: 'Щоденний вибір слова зі сповіщенням і віджетом.',
    group: 'content',
  },
  /** The statistics screens and the Streak. */
  statistics: {
    name: 'Статистика',
    line: 'Екрани зі статистикою навчання і серія днів поспіль.',
    group: 'progress',
  },
  /** Knowledge Marks: the Known / Unknown marks on Words, Corrections and Idioms, and the Review they feed. */
  knowledge: {
    name: 'Позначки «знаю»',
    line: 'Позначки «Знаю» і «Не знаю» на записах та повторення за ними.',
    group: 'feed',
  },
  /** The confirmed-Entry counts the Profile and the Badges show; with it off they are hidden and nothing is confirmed, while Review goes on under `knowledge`. */
  confirmedEntries: {
    name: 'Підтверджені записи',
    line: 'Лічильники підтверджених записів у профілі та на відзнаках.',
    group: 'progress',
  },
  /** Self-check: the setting that hides a card's meaning until the reader reveals it. */
  selfCheck: {
    name: 'Самоперевірка',
    line: 'Налаштування, що ховає значення картки, доки читач його не відкриє.',
    group: 'feed',
  },
  /** «Рідкість», the Rarity Range every surface obeys (ADR 0156): «Рідкість» in Settings is five slanted bars, «від 2 до 4» or «лише 3», tapped or dragged, and every surface keeps the Words outside it out. Off, every Word up to rarity 5 is in, as before 1.0. */
  rarityCeiling: {
    name: 'Межа рідкісності',
    line: 'Налаштування «Рідкість», яке обмежує, наскільки рідкісні слова показують.',
    group: 'content',
  },
  /** Game Review: the list of every Round on the Game's result. */
  gameReview: {
    name: 'Розбір гри',
    line: 'Після гри список усіх запитань із відповідями.',
    group: 'games',
  },
  /** The Game Mode «Вгадай слово» (`guess-word`); off while `game` is. */
  gameGuessWord: {
    name: 'Гра «Вгадай слово»',
    line: 'Режим, де за значенням треба вгадати слово.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Game Mode «Обери правильне» (`correction`); off while `game` is. */
  gameCorrection: {
    name: 'Гра «Обери правильне»',
    line: 'Режим, де з двох варіантів треба обрати правильний.',
    group: 'games',
    dependsOn: ['game', 'corrections'],
  },
  /** The Game Mode «Наголос» (`stress`); off while `game` is. */
  gameStress: {
    name: 'Гра «Наголос»',
    line: 'Режим, де треба поставити наголос у слові.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Game Mode «Пари» (`pairs`); off while `game` is. */
  gamePairs: {
    name: 'Гра «Пари»',
    line: 'Режим, де слова треба поєднати з їхніми значеннями.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Game Mode «Виживання» (`survival`); off while `game` is. */
  gameSurvival: {
    name: 'Гра «Виживання»',
    line: 'Режим, де гра триває до першої помилки.',
    group: 'games',
    dependsOn: ['game', 'corrections'],
  },
  /** The Game Mode «На час» (`timed`); off while `game` is. */
  gameTimed: {
    name: 'Гра «На час»',
    line: 'Режим, де треба встигнути відповісти якнайбільше за обмежений час.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Game Mode «Фразеологізми» (`idiom-meaning`); off while `game` is. */
  gameIdiomMeaning: {
    name: 'Гра «Фразеологізми»',
    line: 'Режим, де треба обрати значення фразеологізму.',
    group: 'games',
    dependsOn: ['game', 'idioms'],
  },
  /** The Game Mode «Значення слова» (`word-definition`); off while `game` is. */
  gameWordDefinition: {
    name: 'Гра «Значення слова»',
    line: 'Режим, де до слова треба обрати його значення.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Game Mode «Синоніми» (`synonyms`); off while `game` is. */
  gameSynonyms: {
    name: 'Гра «Синоніми»',
    line: 'Режим, де до слова треба обрати синонім.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Game Mode «Встав слово» (`fill-gap`); off while `game` is. */
  gameFillGap: {
    name: 'Гра «Встав слово»',
    line: 'Режим, де в речення з пропуском треба вставити слово.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Game Mode «Англіцизми» (`anglicism`); off while `game` is. */
  gameAnglicism: {
    name: 'Гра «Англіцизми»',
    line: 'Режим, де до англіцизму треба обрати українську заміну.',
    group: 'games',
    dependsOn: ['game', 'corrections'],
  },
  /** The Game Mode «Склади вислів» (`build-idiom`); off while `game` is. */
  gameBuildIdiom: {
    name: 'Гра «Склади вислів»',
    line: 'Режим, де з частин треба скласти цілий вислів.',
    group: 'games',
    dependsOn: ['game', 'idioms'],
  },
  /** The Game Mode «Впиши слово» (`type-word`); off while `game` is. */
  gameTypeWord: {
    name: 'Гра «Впиши слово»',
    line: 'Режим, де слово треба вписати самому.',
    group: 'games',
    dependsOn: ['game', 'corrections'],
  },
  /** The Game Mode «Анаграми» (`anagram`); off while `game` is. */
  gameAnagram: {
    name: 'Гра «Анаграми»',
    line: 'Режим, де зі змішаних літер треба скласти слово.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Game Mode «За літерами» (`by-letters`); off while `game` is. */
  gameByLetters: {
    name: 'Гра «За літерами»',
    line: 'Режим, де слово складають із наданих літер.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Game Mode «Звідки слово» (`origin`); off while `game` is. */
  gameOrigin: {
    name: 'Гра «Звідки слово»',
    line: 'Режим, де треба вгадати походження слова.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The Daily Crossword; off while `game` is. */
  dailyCrossword: {
    name: 'Щоденний кросворд',
    line: 'Новий кросворд щодня серед ігор.',
    group: 'crossword',
    dependsOn: ['game'],
  },
  /** Search: its header button and screen over every non-Retired, non-Hidden Entry. */
  search: {
    name: 'Пошук',
    line: 'Кнопка й екран пошуку по всіх записах.',
    group: 'content',
  },
  /** The Rarity Test: the short test that sets the top of the Rarity Range (ADR 0156). */
  rarityTest: {
    name: 'Тест рідкісності',
    line: 'Короткий тест, що підбирає читачеві межу рідкісності слів.',
    group: 'content',
    dependsOn: ['rarityCeiling'],
  },
  /**
   * «Скільки слів ти знаєш?»: the Vocabulary Size Test on the tab «Ігри» and
   * in Settings, 4 lists of Words and made-up words that estimate how many
   * Words of the Language Pack the reader knows and set the top of the Rarity
   * Range.
   */
  vocabularySize: {
    name: 'Скільки слів ти знаєш',
    line: 'Тест із чотирьох списків слів, що оцінює, скільки слів SLOVO знає читач.',
    group: 'games',
    dependsOn: ['game', 'rarityCeiling'],
  },
  /** The Weekly Recap «Твій тиждень»: the Monday Feed Notice about the week before. */
  weeklyRecap: {
    name: 'Підсумок тижня',
    line: 'У понеділок у стрічці зʼявляється підсумок «Твій тиждень».',
    group: 'progress',
  },
  /** Yesterday: the Feed Notice «Памʼятаєш учорашнє слово?». */
  yesterday: {
    name: 'Учорашнє слово',
    line: 'У стрічці питання «Памʼятаєш учорашнє слово?».',
    group: 'feed',
  },
  /** The Word of the Day archive «Слова дня» in Saved. */
  wordOfTheDayArchive: {
    name: 'Архів слів дня',
    line: 'У збережених є добірка «Слова дня» за минулі дні.',
    group: 'content',
  },
  /** The Active Days calendar on the statistics screen. */
  activeDaysCalendar: {
    name: 'Календар активних днів',
    line: 'На екрані статистики видно, у які дні читач користувався застосунком.',
    group: 'progress',
  },
  /** The polite pause: the notification plan stops 14 days after the last open, with the Edition's farewell. */
  politePause: {
    name: 'Ввічлива пауза',
    line: 'Сповіщення вщухають, якщо читач не заходив два тижні.',
    group: 'notifications',
  },
  /** The first week: one intro Feed Notice on each of a new reader's first 7 Active Days. */
  firstWeek: {
    name: 'Перший тиждень',
    line: 'У перші сім днів читача стрічка показує по одному вступному повідомленню.',
    group: 'onboarding',
  },
  /** «Сезонний декор»: the Decor motif of the local date's Holiday or Season, and its setting. */
  seasonalDecor: {
    name: 'Сезонний декор',
    line: 'Оформлення змінюється до свят і пір року.',
    group: 'look',
  },
  /** The falling Stress: the Stress mark of a Word card's Lemma falls onto its vowel. */
  stressAnimation: {
    name: 'Падіння наголосу',
    line: 'На картці слова наголос падає на свою голосну.',
    group: 'content',
  },
  /** Illustrations: the Illustration a Word may carry above its Definition. */
  illustrations: {
    name: 'Ілюстрації',
    line: 'У слів, які мають малюнок, він показаний над значенням.',
    group: 'content',
  },
  /** Mistake Reports: the Entry card's menu item, its sheet and the queue that sends them. */
  mistakeReports: {
    name: 'Повідомлення про помилки',
    line: 'У меню запису є пункт, щоб повідомити про помилку в ньому.',
    group: 'content',
  },
  /** Feedback «Побажання»: the row «Написати нам» of Settings › «Допомога», its form and the queue that sends them (ADR 0245). */
  feedback: {
    name: 'Побажання',
    line: 'У Налаштуваннях › Допомога є форма, щоб написати нам ідею чи помилку.',
    group: 'account',
  },
  /** Community Counters: the line under the mark buttons and the changes the device sends. */
  communityCounters: {
    name: 'Лічильники спільноти',
    line: 'Під кнопками позначок видно, скільки читачів знають слово.',
    group: 'progress',
  },
  /** The Community Word «Слово тижня спільноти»: its Monday Feed Notice. */
  communityWord: {
    name: 'Слово тижня спільноти',
    line: 'У понеділок у стрічці зʼявляється слово тижня від спільноти.',
    group: 'progress',
    dependsOn: ['communityCounters'],
  },
  /** Analytics: the product events sent through the Core's port while the reader shares anonymous statistics (ADR 0068). */
  analytics: {
    name: 'Аналітика',
    line: 'Застосунок надсилає анонімну статистику користування, якщо читач дозволив.',
    group: 'analytics',
  },
  /** The Visit events «Відвідини»: the app coming to and leaving the foreground, with how long it stayed; off while `analytics` is (spec #1709). */
  analyticsSessions: {
    name: 'Аналітика: відвідини',
    line: 'Рахується, коли читач відкриває застосунок і як довго в ньому буває.',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /** The event of a Feature Switch's screen opened, named by the switch; off while `analytics` is (spec #1709). */
  analyticsFeatureUsed: {
    name: 'Аналітика: екрани',
    line: 'Рахується, які можливості читач відкриває.',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /** The event of a Search query with nothing found, by its length only; off while `analytics` is (spec #1709). */
  analyticsSearchNoResult: {
    name: 'Аналітика: порожній пошук',
    line: 'Рахується, коли пошук нічого не знайшов (лише довжина запиту).',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /** The event of the reader's answer to the device's notification permission; off while `analytics` is (spec #1709). */
  analyticsNotificationPermission: {
    name: 'Аналітика: дозвіл на сповіщення',
    line: 'Рахується відповідь читача на запит дозволу на сповіщення.',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /** The NPS answer event, 0 to 10; no screen asks it yet; off while `analytics` is (spec #1709). */
  analyticsNps: {
    name: 'Аналітика: оцінка застосунку',
    line: 'Рахується оцінка застосунку від 0 до 10, коли застосунок про неї питає.',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /** The Game events, started, finished and abandoned; off while `analytics` is (spec #1709). */
  analyticsGames: {
    name: 'Аналітика: ігри',
    line: 'Рахується, коли гру почали, закінчили чи покинули, і скільки вона тривала.',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /**
   * The pick answered event (ticket #2617): for every pick Round of a Game, the
   * Yesterday quiz and the Due Quiz, the mode, the Entry asked, the option keys in
   * the order shown, the one picked and whether it was right; the event of the
   * most volume, so it is cut apart from the Game events; off while `analytics` is.
   */
  analyticsPickAnswers: {
    name: 'Аналітика: вибір відповіді',
    line: 'Рахується, який варіант обрали в раунді з вибором, у «Пам’ятаєш учорашнє слово?» і в «Перевір себе»: лише ідентифікатори слів, без даних про читача.',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /** The tap of a named control: the screen's route and the control's id, never its text or where on it; off while `analytics` is. */
  analyticsTaps: {
    name: 'Аналітика: дотики',
    line: 'Рахується, яку кнопку на якому екрані натиснули: лише назва екрана й кнопки, без тексту й координат.',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /** The weekly snapshot: once per ISO week, the Streak's length, the Level and the Favorites, Collections and Known counts, numbers only; off while `analytics` is. */
  analyticsWeeklySnapshot: {
    name: 'Аналітика: тижневий знімок',
    line: 'Раз на тиждень рахується довжина серії, рівень і скільки слів в обраному, добірок і знайомих слів: лише числа, без слів і назв добірок.',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /** How the app was opened, once per Visit: from the icon, the widget, a notification or a Collection Link, never the link itself; off while `analytics` is. */
  analyticsAppOpened: {
    name: 'Аналітика: відкриття застосунку',
    line: 'Рахується, звідки відкрили застосунок: з іконки, віджета, сповіщення чи посилання на добірку, без самого посилання.',
    group: 'analytics',
    dependsOn: ['analytics'],
  },
  /** The calligraphic Lemma: the Lemma on the Word of the Day card in the Feed set in the Edition's calligraphic font. */
  calligraphy: {
    name: 'Каліграфічне слово',
    line: 'Слово дня в стрічці написане каліграфічним шрифтом видання.',
    group: 'content',
  },
  /** Spotlight: the Spotlight Snapshot the app writes into the system search; off, the snapshot is empty. */
  spotlight: {
    name: 'Пошук iOS (Spotlight)',
    line: 'Слова можна знайти через системний пошук телефона.',
    group: 'feed',
  },
  /** App Intents: «Слово дня» and «Відкрити гру» open the Word of the Day card and the Game; off, they open the app's start. */
  appIntents: {
    name: 'Команди Siri',
    line: 'Команди «Слово дня» та «Відкрити гру» працюють із системи.',
    group: 'widgets',
  },
  /** App icons: Settings › «Іконка застосунку», where the reader chooses the app's icon on iOS; off, the row is absent. */
  appIcons: {
    name: 'Іконка застосунку',
    line: 'У налаштуваннях можна вибрати іншу іконку SLOVO на iPhone.',
    group: 'look',
  },
  /** Wallpapers: the Share Card of a Word as a wallpaper, «Шпалери» in the share sheet, saved to Photos; off, the format is absent. */
  wallpapers: {
    name: 'Шпалери зі словом',
    line: 'Картку слова можна зберегти у Фото як шпалери екрана блокування.',
    group: 'look',
  },
  /** The daily wallpaper: Settings › «Шпалери» and the App Intent «Шпалери зі словом дня» for a Shortcuts automation; off, both are absent. */
  dailyWallpaper: {
    name: 'Шпалери щоранку',
    line: 'Нове слово дня на екрані блокування щоранку через «Команди».',
    group: 'look',
    dependsOn: ['wallpapers'],
  },
  /** Collection Links: «Поділитися посиланням» on a Collection and the `c/<id>` links that open its copy. */
  collectionLinks: {
    name: 'Посилання на добірки',
    line: 'Добіркою можна поділитися посиланням, яке відкриє її копію.',
    group: 'content',
  },
  /** Favorites' order («Спершу нові», «Спершу давні», «За абеткою», kept on the device) and «Вибрати»: several rows at once to a Collection or out, with one undo; off, newest first and one at a time. */
  favoritesSelect: {
    name: 'Порядок і вибір в Улюбленому',
    line: 'В Улюбленому можна змінити порядок і вибрати кілька слів, щоб перенести до колекції чи прибрати.',
    group: 'content',
  },
  /** The reader's Own Words: the tab «Мої слова» in «Збережене», Review, «Перевір себе», Collections and Search; off, they are absent and kept. */
  ownWords: {
    name: 'Мої слова',
    line: 'Читач записує власні слова зі значенням і вчить їх разом зі словами SLOVO.',
    group: 'content',
  },
  /** The Word Chips: a tap on a chip of a Word's card turns the card to its Card back; off, the chips are plain labels and a Synonym opens its Word at once (ADR 0247). */
  wordChips: {
    name: 'Бейджі слова',
    line: 'Дотик до бейджа на картці слова перевертає її й пояснює бейдж.',
    group: 'content',
  },
  /** A Word from the widget's link takes the place of the open Entry, so «Назад» returns to the Feed. */
  replaceOpenEntry: {
    name: 'Слово з віджета',
    line: 'Слово з віджета заступає відкритий запис, і «Назад» веде до стрічки.',
    group: 'feed',
  },
  /** The Mix kind weights: «Менше», «Звичайно» or «Більше» for each kind beside Words, which space its Feed turns; off, every kind keeps its turn of 0.9. */
  mixKindWeights: {
    name: 'Частота видів записів',
    line: 'Читач сам обирає, як часто в стрічці зʼявляються фрази, поради й інше.',
    group: 'feed',
  },
  /** The tab «Теми» in the centre of the tab bar, which opens «Мої Теми»; off gives the four tabs of before (CONTEXT.md, Mix). */
  mixTab: {
    name: 'Вкладка «Теми»',
    line: 'Посередині панелі вкладок — «Теми», що відкриває «Мої Теми»; вимкнено — чотири вкладки.',
    group: 'feed',
  },
  /** The XP log: XP for Game learning actions, kept per Edition, and the XP bar on the Feed (ADR 0066). */
  xpLog: {
    name: 'Досвід (XP)',
    line: 'За навчальні дії нараховується досвід, у стрічці видно смужку XP.',
    group: 'progress',
  },
  /** Streak freezes: a held freeze covers a missed day automatically, 2 at the start, one more per 7 Streak days, at most 2 held (ADR 0066). */
  streakFreezes: {
    name: 'Заморозки серії',
    line: 'Заморозка сама рятує серію, якщо читач пропустив день.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** The Break: the reader pauses the Streak for up to 7 days, once every 30 days, free; its days keep the Streak and add nothing (ADR 0066). */
  streakBreak: {
    name: 'Перерва в серії',
    line: 'Читач може призупинити серію до семи днів без втрат.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** The Quick Question: every Nth Feed card asks one Round from an enabled Game Mode over an Eligible Entry; off, the Feed of 0.9. */
  quickQuestion: {
    name: 'Швидке запитання',
    line: 'Іноді просто в стрічці зʼявляється запитання з гри.',
    group: 'feed',
    dependsOn: ['game'],
  },
  /** The Word Meaning question: the Quick Question may ask what an Eligible Word means, with four Definitions to pick from; off while `quickQuestion` is. */
  quickQuestionWordMeaning: {
    name: 'Швидке запитання про значення',
    line: 'У швидкому запитанні можна обирати значення слова з чотирьох.',
    group: 'feed',
    dependsOn: ['quickQuestion'],
  },
  /** The onboarding step «ГОЛОС» after the first Word, which picks the Narrator Voice; off while `narratorVoice` is (CONTEXT.md, Narrator Voice). */
  voiceStep: {
    name: 'Крок «Голос»',
    line: 'У вступі після першого слова читач обирає голос диктора.',
    group: 'content',
    dependsOn: ['narratorVoice'],
  },
  /** The onboarding step «ГРАЙ!» after the first Word, which shows the Games; off while `game` is. */
  playStep: {
    name: 'Крок «Грай!»',
    line: 'У вступі після першого слова читачеві показують ігри.',
    group: 'feed',
    dependsOn: ['game'],
  },
  /** Levels: the Level derived from total XP, its Edition name and the level-milestone Feed Notices (ADR 0066). */
  levels: {
    name: 'Рівні',
    line: 'Рівень читача росте від набраного досвіду й має назву видання.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** The Daily Goal: its Settings row, its progress on the XP bar and its celebration trigger (ADR 0066). */
  dailyGoal: {
    name: 'Ціль дня',
    line: 'Денна ціль із прогресом на смужці досвіду.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** The Seen-Word XP: 1 XP for each Word Seen for the first time, up to the day's Daily Goal; off, viewing earns nothing. */
  seenWordXp: {
    name: 'Досвід за перегляд слів',
    line: 'Кожне нове переглянуте слово дає 1 очко досвіду.',
    group: 'progress',
    dependsOn: ['xpLog', 'dailyGoal'],
  },
  /** The Feed Notice «Може, на сьогодні досить?» once a local day after 50 distinct Seen Entries (ADR 0066). */
  enoughForToday: {
    name: 'Досить на сьогодні',
    line: 'У стрічці раз на день питання «Може, на сьогодні досить?».',
    group: 'progress',
  },
  /** The Feed Notice «Ціль дня виконано!» once the reader meets the day's Daily Goal. */
  goalReachedCard: {
    name: 'Картка «Ціль дня виконано»',
    line: 'Коли ціль дня виконано, у стрічці зʼявляється вітальна картка.',
    group: 'progress',
    dependsOn: ['xpLog', 'dailyGoal'],
  },
  /** The onboarding questions «Як добре ти знаєш мову?» and «Навіщо», their Feed settings and their anonymous counters (ADR 0068). */
  questionnaire: {
    name: 'Вступні запитання',
    line: 'У вступі застосунок питає, наскільки добре читач знає мову і навіщо вчить.',
    group: 'onboarding',
  },
  /** Badges: kept milestones from the Core's catalogue of conditions, chosen and named by the Edition (ADR 0066). */
  badges: {
    name: 'Відзнаки',
    line: 'Відзнаки за досягнення, які читач заробляє.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** The Level ladder of the Profile: one card per Level name with its range of Levels, and the bar to the next name (spec #1641); off while `xpLog` is. */
  levelLadder: {
    name: 'Драбина рівнів',
    line: 'У профілі видно всі назви рівнів і смугу до наступної назви.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** The Badge sheet: a tap on any Badge opens its name, date or progress, and an unearned one answers with a toast; off while `xpLog` or `badges` is. */
  badgeSheet: {
    name: 'Картка відзнаки',
    line: 'Дотик до відзнаки відкриває її назву, дату або прогрес.',
    group: 'progress',
    dependsOn: ['xpLog', 'badges'],
  },
  /** The Badge families overview heading the Badges screen: each family's mark, name, count, description and shape; off while `xpLog` or `badges` is. */
  badgeFamiliesOverview: {
    name: 'Огляд родин відзнак',
    line: 'Екран «Відзнаки» починається з шести родин: знак, назва, опис і форма.',
    group: 'progress',
    dependsOn: ['xpLog', 'badges'],
  },
  /** The Streak freeze card of the Profile: the freezes held, the last 7 days and the days saved; off while `xpLog` is. */
  streakFreezeCard: {
    name: 'Картка заморозок',
    line: 'У профілі видно заморожені дні, останній тиждень і врятовані дні.',
    group: 'progress',
    dependsOn: ['xpLog', 'streakFreezes'],
  },
  /** The Break card of the Profile while a Break runs: its dates, a 14-day strip and the next Break's date; off while `xpLog` is. */
  breakCard: {
    name: 'Картка перерви',
    line: 'У профілі під час перерви видно її дати й день наступної.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** The Active Days calendar's day lines: a tap on a day tells what happened on it; off while `xpLog` is. */
  calendarDayLines: {
    name: 'Підписи днів календаря',
    line: 'Дотик до дня календаря розповідає, що в цей день було.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** The Share Cards of a Level reached, a Badge earned and a Streak milestone; off while `shareCards` or `xpLog` is. */
  progressShareCards: {
    name: 'Картки досягнень',
    line: 'Можна поділитися карткою про новий рівень, відзнаку чи серію.',
    group: 'progress',
    dependsOn: ['shareCards', 'xpLog'],
  },
  /** «Підказка»: the Crossword Hint, which fills one letter of the current Word, costs nothing and marks the day as hinted; off while `dailyCrossword` is. */
  crosswordHint: {
    name: 'Підказка в кросворді',
    line: 'Кнопка «Підказка» відкриває одну літеру слова.',
    group: 'crossword',
    dependsOn: ['dailyCrossword'],
  },
  /** The Solve time: the on-screen seconds of the Daily Crossword, kept with its XP log record and shown on the solved card; off while `dailyCrossword` is. */
  crosswordSolveTime: {
    name: 'Час розгадування',
    line: 'У кросворді рахується час, і його видно на готовій картці.',
    group: 'crossword',
    dependsOn: ['dailyCrossword'],
  },
  /** The solved screen of the Daily Crossword, «Розгадано!» with its share buttons; off while `dailyCrossword` is. */
  crosswordSolvedScreen: {
    name: 'Екран «Розгадано!»',
    line: 'Після розгаданого кросворда зʼявляється екран із кнопками поширення.',
    group: 'crossword',
    dependsOn: ['dailyCrossword'],
  },
  /** The full-screen Badge stamp after a solved Daily Crossword that earns a Badge; off while `dailyCrossword` or `badges` is. */
  crosswordBadgeStamp: {
    name: 'Печатка відзнаки за кросворд',
    line: 'Відзнаку за кросворд показано на весь екран.',
    group: 'crossword',
    dependsOn: ['dailyCrossword', 'badges'],
  },
  /** The Mascot beside the question of a Round, in its waiting, glad, wincing and sad states; off while `game` is. */
  gameRoundMascot: {
    name: 'Талісман у грі',
    line: 'Біля запитання гри стоїть талісман, який реагує на відповідь.',
    group: 'games',
    dependsOn: ['game'],
  },
  /**
   * «Грати» on a Collection, Favorites and History: a Game in a mode with a
   * Round limit that asks only the list's Eligible Entries; off while `game` is.
   */
  listGame: {
    name: 'Гра зі списку',
    line: 'Кнопка «Грати» у збірці, улюблених та історії запускає гру лише на словах цього списку.',
    group: 'games',
    dependsOn: ['game'],
  },
  /**
   * Flashcards, «Картки»: Words to flip and swipe Known or Unknown, from the
   * Games hub and from a list; off while `game` or `knowledge` is.
   */
  flashcards: {
    name: 'Картки',
    line: 'Картки зі словами: торкнись, щоб побачити значення, і свайпни «Знаю» або «Не знаю».',
    group: 'games',
    dependsOn: ['game', 'knowledge'],
  },
  /** The toast on a tap of a Game Mode that cannot be played, which keeps its normal look; off while `game` is. */
  gameModeToast: {
    name: 'Підказка про недоступну гру',
    line: 'Дотик до гри, у яку ще не можна грати, показує коротке пояснення.',
    group: 'games',
    dependsOn: ['game'],
  },
  /** The farewell: the polite pause ends with the Edition's farewell on the 14th day without an open; off, it ends in silence. */
  notificationFarewell: {
    name: 'Прощання',
    line: 'Коли сповіщення вщухають, застосунок на прощання пише слово від видання.',
    group: 'notifications',
  },
  /** The notification explainer: the sheet before the system permission prompt, after the first met Daily Goal or on day 3, and its one re-ask Feed Notice 7 days after a refusal. */
  notificationExplainer: {
    name: 'Пояснення про сповіщення',
    line: 'Перед запитом дозволу застосунок пояснює, навіщо потрібні сповіщення.',
    group: 'notifications',
    dependsOn: ['notifications'],
  },
  /** «Коли нагадати?»: the onboarding step after the Daily Goal that sets the Word's Notification time or switches notifications off; off while `notifications` is. */
  notificationTimeStep: {
    name: 'Крок «Коли нагадати?»',
    line: 'У вступі читач обирає час нагадування або вимикає його.',
    group: 'notifications',
    dependsOn: ['notifications'],
  },
  /** «НА ВИДУ!»: the onboarding's last step, which shows the widget, on a device with home-screen widgets. */
  widgetStep: {
    name: 'Крок «НА ВИДУ!»',
    line: 'У кінці вступу читач бачить віджет зі словом і може відкрити, як його додати.',
    group: 'onboarding',
  },
  /** The later questions through Feed Notices (the interests, the self-rating, the Mix review, the Rarity Test offer and, for an existing reader, the Daily Goal) and the questionnaire retake in Settings. */
  laterQuestions: {
    name: 'Запитання згодом',
    line: 'Стрічка згодом питає про інтереси, самооцінку та ціль, їх можна пройти ще раз.',
    group: 'onboarding',
  },
  /** «Що тобі цікаво?», the interests among the later questions; off, the Feed skips it and asks the next one (owner 15.11). */
  interestsQuestion: {
    name: 'Запитання «Що тобі цікаво?»',
    line: 'Стрічка питає читача про його інтереси.',
    group: 'onboarding',
    dependsOn: ['laterQuestions'],
  },
  /** The Profile: the screen of the reader's whole progress and the save-progress Feed Notice (ADR 0066). */
  profile: {
    name: 'Профіль',
    line: 'Екран з усім прогресом читача.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** The Mascot: the Edition's silent figure with its short lines (CONTEXT.md, Mascot). */
  mascot: {
    name: 'Талісман',
    line: 'Мовчазна постать видання з короткими репліками.',
    group: 'look',
  },
  /** The Interface sounds (a shout, a right answer, a wrong answer, a tap) and the «Звуки» setting. */
  sounds: {
    name: 'Звуки',
    line: 'Звуки інтерфейсу й налаштування «Звуки».',
    group: 'look',
  },
  /** «Кольори»: the reader's choice of the Colour Set the app is drawn in; off, the Edition's first set, today's look, draws (CONTEXT.md, Colour Set). */
  colorSets: {
    name: 'Кольори',
    line: 'Читач обирає набір кольорів, яким малюється застосунок.',
    group: 'look',
  },
  /** «Шрифт»: the reader's choice of the Word Font every text of the app is drawn in; off, the Edition's first font, today's look (CONTEXT.md, Word Font). */
  wordFonts: {
    name: 'Шрифт',
    line: 'Читач обирає шрифт, яким написаний увесь застосунок.',
    group: 'look',
  },
  /** «Фон Стрічки»: the reader's choice of a photo behind the whole Feed; off, the Feed has no background (CONTEXT.md, Feed Background). */
  feedBackgrounds: {
    name: 'Фон Стрічки',
    line: 'Читач обирає фото, яке заповнює весь екран Стрічки.',
    group: 'look',
  },
  /** «Музика Стрічки»: the reader's choice of quiet music while the Feed is in sight; off, the Feed is silent (CONTEXT.md, Feed Music). */
  feedMusic: {
    name: 'Музика Стрічки',
    line: 'Читач обирає тиху музику, яка грає, поки він гортає Стрічку.',
    group: 'look',
  },
  /** «Менше руху»: the Settings switch that turns every animation into its calmer variant, as the system's Reduce Motion does. */
  reduceMotion: {
    name: 'Менше руху',
    line: 'Налаштування, що робить усі анімації спокійнішими.',
    group: 'look',
  },
  /** The fast reveal: in one visit to the Feed the first Entry card plays the full reveal and every next card a fast one; off, every card plays the full reveal. */
  fastReveal: {
    name: 'Швидка поява карток',
    line: 'Перша картка зʼявляється з повною анімацією, наступні швидше.',
    group: 'feed',
  },
  /** The Mood check-in: the Dashboard block that asks «Як настрій?» once a day. */
  mood: {
    name: 'Настрій',
    line: 'На головній раз на день питають «Як настрій?».',
    group: 'feed',
  },
  /** The Mood's effect: the line under the Mood check-in that says what the picked Mood changed in the Feed, and the second tap that unpicks it. Off while `mood` is. */
  moodEffect: {
    name: 'Що змінив настрій',
    line: 'Під настроями рядок каже, що змінилось у стрічці; другий дотик знімає настрій.',
    group: 'feed',
    dependsOn: ['mood'],
  },
  /** «Попередні слова»: the Dashboard block with the three newest Word of the Day archive days before today. Off while `wordOfTheDayArchive` is. */
  previousWords: {
    name: 'Попередні слова',
    line: 'На головній показані три останні слова дня.',
    group: 'feed',
    dependsOn: ['wordOfTheDayArchive'],
  },
  /** The Correction Types rail: the Dashboard's tile per Correction Type with its screen. Off while `corrections` is. */
  correctionTypes: {
    name: 'Типи виправлень',
    line: 'На головній є плитки типів виправлень, кожна зі своїм екраном.',
    group: 'content',
    dependsOn: ['corrections'],
  },
  /** Curated Collections: the Dashboard's «SLOVO пропонує» rail of editorial Entry sets from the Language Pack, above «Категорії». */
  curatedCollections: {
    name: 'Добірки редакції',
    line: 'На головній є стрічка «Добірки» з підбором записів від редакції.',
    group: 'content',
  },
  /** The gestures hint's demo: while «ГОРТАЙ ПАЛЬЦЕМ» is open, the Feed's card plays the swipes right, left and up in a loop, its edge labels sliding in, with a finger over it and each row of the sheet lit in turn; off, the sheet stands still. Off while `knowledge` is. */
  gesturesHintDemo: {
    name: 'Показ жестів',
    line: 'У підказці про жести картка сама показує свайпи.',
    group: 'feed',
    dependsOn: ['knowledge'],
  },
  /** The source tab: every tabbed Entry card's last tab «Джерело» names its sources, each on its own line, and the source line leaves the other tabs. Off, the source line stays in its tab. */
  sourceTab: {
    name: 'Вкладка «Джерело»',
    line: 'Останньою вкладкою картки стоїть «Джерело» зі списком джерел.',
    group: 'content',
  },
  /** The Tip card's tab «Винятки»: a Tip with exceptions shows them after «Правило», their text and their words in chips. Off, the card has «Правило» alone. */
  tipExceptions: {
    name: 'Вкладка «Винятки»',
    line: 'Картка поради має вкладку з винятками з правила.',
    group: 'content',
  },
  /** The Search button of the Feed's header, which opens the Search screen; Search itself stays under `search`. Off while `search` is. */
  searchButton: {
    name: 'Кнопка пошуку',
    line: 'У шапці стрічки є кнопка, що відкриває пошук.',
    group: 'content',
    dependsOn: ['search'],
  },
  /** The Feed header's wordmark as a button that opens the Dashboard. */
  dashboardWordmark: {
    name: 'Назва веде на головну',
    line: 'Назва застосунку в шапці стрічки відкриває головну.',
    group: 'feed',
  },
  /** The hero's sparks: the Mascot in the Dashboard's hero throws sparks from its megaphone, always, not as Decor. */
  heroSparks: {
    name: 'Іскри талісмана',
    line: 'Талісман на головній викидає іскри з мегафона.',
    group: 'feed',
  },
  /** The «Стрічка» tab opens the Feed, not the Dashboard, which stays the home at launch. */
  feedTab: {
    name: 'Вкладка «Стрічка»',
    line: 'Вкладка «Стрічка» відкриває стрічку, а не головну.',
    group: 'feed',
  },
  /** Category screens: the Dashboard's «Категорії» rail of Categories of Words, their grid and each one's screen. */
  categoryScreens: {
    name: 'Екрани категорій',
    line: 'На головній є стрічка «Категорії» слів, кожна зі своїм екраном.',
    group: 'feed',
  },
  /** The grid of the Categories of Corrections behind the «Виправлення» rail header and each one's screen; off, the header is a plain title. Off while `corrections` is. */
  correctionCategoryScreens: {
    name: 'Категорії виправлень',
    line: 'Заголовок «Виправлення» відкриває сітку категорій виправлень.',
    group: 'feed',
    dependsOn: ['corrections'],
  },
  /** The «Виправлення» rail's header counts its Correction Types and opens their grid, k2 «Категорії» under it (owner 15.11). */
  correctionTypeGrid: {
    name: 'Сітка типів виправлень',
    line: 'Заголовок «Виправлення» рахує типи і відкриває їхню сітку.',
    group: 'feed',
    dependsOn: ['correctionCategoryScreens'],
  },
  /** The Category's Feed: a tap on a Word of a Category's screen opens a Feed of that Category's Words alone, from the tapped one in Language Pack order and round again after the last; off, the tap opens the Word's card as Search does. Off while `categoryScreens` is. */
  categoryFeed: {
    name: 'Стрічка категорії',
    line: 'Дотик до слова категорії відкриває стрічку лише з її слів.',
    group: 'feed',
    dependsOn: ['categoryScreens'],
  },
  /** Subcategories (ADR 0239): a Category of Words with subcategories shows a tile per subcategory, each with its own screen and Feed, and the Mix can take a Category's subcategories out one by one; off, the Category screens and the Mix are as before them. Off while `categoryScreens` is. */
  subcategories: {
    name: 'Підкатегорії',
    line: 'Категорія слів ділиться на підкатегорії з власними екранами.',
    group: 'feed',
    dependsOn: ['categoryScreens'],
  },
  /** A Curated Collection's Feed: a tap on an Entry of a Curated Collection's screen opens a Feed of that collection's Entries of every kind alone, from the tapped one in its order and round again after the last; off, the tap opens the Entry's card as Search does. Off while `curatedCollections` is. */
  curatedCollectionFeed: {
    name: 'Стрічка добірки',
    line: 'Дотик до запису добірки відкриває стрічку лише з її записів.',
    group: 'feed',
    dependsOn: ['curatedCollections'],
  },
  /** «Скопіювати посилання» on the share sheet of a Collection, which copies its Collection Link with `expo-clipboard` (in every build since the fingerprint runtime took it in); off, the sheet keeps the system Share alone. Off while `collectionLinks` is. */
  collectionLinkCopy: {
    name: 'Копіювання посилання',
    line: 'У вікні поширення добірки є кнопка «Скопіювати посилання».',
    group: 'content',
    dependsOn: ['collectionLinks'],
  },
  /** The Due Quiz «Перевір себе» on «Вчу»: three meanings for each Word due for Review today, right sets Known and wrong Unknown; off, «Вчу» has no card. Off while `knowledge` is. */
  dueQuiz: {
    name: 'Перевір себе',
    line: 'У розділі «Вчу» картка з перевіркою слів, які час повторити.',
    group: 'feed',
    dependsOn: ['knowledge'],
  },
  /** The Profile's confirmed Entries by rarity («Підтверджені записи за рідкістю»); off while `profile` or `confirmedEntries` is. */
  profileConfirmedByRarity: {
    name: 'Підтверджені за рідкістю',
    line: 'У профілі видно підтверджені записи за рівнем рідкісності.',
    group: 'progress',
    dependsOn: ['profile', 'confirmedEntries'],
  },
  /** The Profile's Best result of each Game Mode («Найкраще в грі»); off while `profile` or `game` is. */
  profileGameBest: {
    name: 'Найкраще в грі',
    line: 'У профілі видно найкращий результат у кожній грі.',
    group: 'games',
    dependsOn: ['profile', 'game'],
  },
  /** Force update: the banner below the soft minimum and the blocking screen below the hard minimum of the app version (ADR 0089); off, neither shows. */
  forceUpdate: {
    name: 'Примусове оновлення',
    line: 'Застосунок просить оновитися або не пускає далі зі старою версією.',
    group: 'look',
  },
  /** «Нагору»: the round arrow-up button over a long list once the reader has scrolled down, which scrolls the list gently back to its top; off, no button. */
  scrollToTop: {
    name: 'Кнопка «Нагору»',
    line: 'Над довгим списком є кругла стрілка, що повертає на початок.',
    group: 'feed',
  },
  /** «Скинути прогрес»: the reset marker in the XP log, after which every progress value counts from zero; off, no button. Off while `xpLog` is. */
  progressReset: {
    name: 'Скидання прогресу',
    line: 'Кнопка «Скинути прогрес» починає лічити весь прогрес з нуля.',
    group: 'progress',
    dependsOn: ['xpLog'],
  },
  /** «Експортувати мої дані»: one file of the reader's user state, built on the device and handed to the system share window (ADR 0135); off, the row is absent. */
  dataExport: {
    name: 'Експорт даних',
    line: 'Рядок «Експортувати мої дані» дає файл із даними читача.',
    group: 'account',
  },
  /** The reader's name on the Profile: its header and its «Імʼя» row; off, the header shows the Level alone. Off while `profile` is. */
  readerName: {
    name: 'Імʼя читача',
    line: 'У профілі є імʼя читача в шапці та рядок «Імʼя».',
    group: 'account',
    dependsOn: ['profile'],
  },
  /** The widget previews «Малий», «Середній» and «Екран блокування» on the Widgets screen, drawn from the Widget Snapshot; off, the steps alone. Off while `widget` is. */
  widgetPreviews: {
    name: 'Перегляд віджетів',
    line: 'На екрані віджетів видно, який вигляд матимуть малий, середній і на екрані блокування.',
    group: 'widgets',
    dependsOn: ['widget'],
  },
  /** The switch-off unit: turning «Ділитися анонімною статистикою» off sends one anonymous +1 with the Edition alone, and nothing after (ADR 0163); off, nothing is sent at switch-off. */
  statisticsOffCounter: {
    name: 'Лічильник вимкнень статистики',
    line: 'Коли читач вимикає анонімну статистику, застосунок один раз надсилає анонімну одиницю, лише з виданням.',
    group: 'analytics',
  },
  /** The Statistics consent: a reader whose phone's region is in the EEA or unknown is asked in the onboarding before anything is sent, and «Ділитися анонімною статистикою» is off until they choose (ADR 0210); off, no one is asked and the switch is on until turned off. */
  statisticsConsent: {
    name: 'Згода на статистику в ЄЕЗ',
    line: 'Читача з регіоном ЄЕЗ або без регіону запитують в онбордингу, чи ділитися анонімною статистикою; доти нічого не надсилається.',
    group: 'analytics',
  },
  /**
   * The system request for a rating in the App Store (seo-004): after a solved
   * Daily Crossword or on the fifth Active Day of a Streak; never on the day of
   * the first launch, never after an error, at most once in 120 days.
   */
  storeReview: {
    name: 'Запит оцінки',
    line: 'Після розвʼязаного кросворду дня або на 5-й день поспіль застосунок просить оцінити його в App Store.',
    group: 'progress',
  },
});
