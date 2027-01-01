import { type AnalyticsEventName, FEATURE_SWITCHES, ownValue } from '@slovo/contracts';

/**
 * The Ukrainian names Аналітика gives the keys its Екрани, Функції and Дотики
 * cards count: a screen by its route as the app names it (`ScreenViews`), a
 * Feature Switch by its Свічі catalogue name, a named control by its test ID.
 * A key none names has no name here: the card shows the key itself, muted.
 */

/** Every screen of the app by its route, with the app's own titles where it has them. */
const SCREENS: Readonly<Record<string, string>> = {
  '/': 'Головна',
  '/feed': 'Стрічка',
  '/categories': 'Категорії',
  '/category/[categoryId]': 'Категорія',
  '/category/[categoryId]/[subcategoryId]': 'Категорія › Підкатегорія',
  '/category-feed/[categoryId]': 'Стрічка категорії',
  '/correction-categories': 'Категорії виправлень',
  '/correction-category/[categoryId]': 'Категорія виправлень',
  '/correction-type/[type]': 'Тип виправлень',
  '/curated-collections': 'Добірки редакції',
  '/curated-collection/[collectionId]': 'Добірка редакції',
  '/curated-collection-feed/[collectionId]': 'Стрічка добірки',
  '/c/[linkId]': 'Посилання на добірку',
  '/entry/[entryId]': 'Запис',
  '/word/[entryId]': 'Головна › Запис',
  '/game': 'Ігри',
  '/game/crossword': 'Щоденний кросворд',
  '/game/vocabulary-size': 'Ігри › Скільки слів ти знаєш?',
  '/game/flashcards': 'Ігри › Картки',
  '/mix': 'Теми',
  '/mix/category/[categoryId]': 'Теми › Категорія',
  '/mix/category/[categoryId]/[subcategoryId]': 'Теми › Категорія › Підкатегорія',
  '/search': 'Пошук',
  '/search/[entryId]': 'Пошук › Запис',
  '/search/own-words/[ownWordId]': 'Пошук › Моє слово',
  '/saved': 'Збережене',
  '/saved/play': 'Гра зі списку',
  '/saved/flashcards': 'Картки зі списку',
  '/saved/favorites': 'Улюблене',
  '/saved/favorites/[entryId]': 'Улюблене › Запис',
  '/saved/history': 'Історія',
  '/saved/history/[entryId]': 'Історія › Запис',
  '/saved/learning': 'Вчу',
  '/saved/learning/[entryId]': 'Вчу › Запис',
  '/saved/own-words': 'Мої слова',
  '/saved/own-words/[ownWordId]': 'Моє слово',
  '/own-word/[ownWordId]': 'Моє слово зі Стрічки, сповіщення чи віджета',
  '/saved/collections': 'Колекції',
  '/saved/collections/[collectionId]': 'Колекція',
  '/saved/collections/[collectionId]/[entryId]': 'Колекція › Запис',
  '/saved/words-of-the-day': 'Слова дня',
  '/saved/words-of-the-day/[entryId]': 'Слова дня › Запис',
  '/settings': 'Налаштування',
  '/settings/about': 'Про SLOVO',
  '/settings/account': 'Акаунт і синхронізація',
  '/settings/app-icon': 'Іконка застосунку',
  '/settings/badges': 'Відзнаки',
  '/settings/colors': 'Кольори',
  '/settings/feed-background': 'Фон Стрічки',
  '/settings/feed-music': 'Музика Стрічки',
  '/settings/daily-goal': 'Ціль дня',
  '/settings/hidden': 'Приховані записи',
  '/settings/mix': 'Мої Теми',
  '/card/category/[categoryId]': 'Картка › Категорія',
  '/card/category/[categoryId]/[subcategoryId]': 'Картка › Категорія › Підкатегорія',
  '/settings/category/[categoryId]': 'Мої Теми › Категорія',
  '/settings/category/[categoryId]/[subcategoryId]': 'Мої Теми › Категорія › Підкатегорія',
  '/settings/narrator-voice': 'Голос диктора',
  '/settings/notifications': 'Сповіщення',
  '/settings/privacy': 'Конфіденційність',
  '/settings/help': 'Допомога',
  '/settings/profile': 'Профіль',
  '/settings/questionnaire': 'Анкета',
  '/settings/rarity-test': 'Тест рідкісності',
  '/settings/streak-break': 'Перерва',
  '/settings/test-profile': 'Тестовий профіль',
  '/settings/text-size': 'Шрифт і розмір',
  '/settings/vocabulary-size': 'Налаштування › Скільки слів ти знаєш?',
  '/settings/wallpaper': 'Шпалери',
  '/settings/widgets': 'Віджети',
};

/** The tabs of the tab bar, by the id in their test ID `tab-<id>`. */
const TABS: Readonly<Record<string, string>> = {
  home: 'Стрічка',
  game: 'Ігри',
  mix: 'Теми',
  saved: 'Збережене',
  settings: 'Налаштування',
};

/** The Settings rows, by the id in their test ID `settings-row-<id>`. */
const SETTINGS_ROWS: Readonly<Record<string, string>> = {
  about: 'Про SLOVO',
  account: 'Акаунт і синхронізація',
  badges: 'Відзнаки',
  colors: 'Кольори',
  'daily-goal': 'Ціль дня',
  'gestures-hint': 'Показати підказку жестів',
  hidden: 'Приховані записи',
  'my-mix': 'Мої Теми',
  'narrator-voice': 'Голос диктора',
  notifications: 'Сповіщення',
  privacy: 'Конфіденційність',
  questionnaire: 'Анкета',
  'rarity-test': 'Тест рідкісності',
  'streak-break': 'Перерва',
  'test-profile': 'Тестовий профіль',
  'text-size': 'Шрифт і розмір',
  widgets: 'Віджети',
};

/** The named controls with a test ID of their own. */
const CONTROLS: Readonly<Record<string, string>> = {
  'account-change-email': 'Змінити пошту',
  'account-delete': 'Видалити акаунт',
  'account-resend': 'Надіслати код ще раз',
  'account-send-code': 'Надіслати код',
  'account-sign-out': 'Вийти',
  'account-sign-out-everywhere': 'Вийти на всіх пристроях',
  'badge-sheet-done': 'Картка відзнаки: готово',
  'category-mix': 'Додати категорію в Теми',
  'collection-create': 'Створити колекцію',
  'collection-delete': 'Видалити колекцію',
  'collection-new': 'До колекції: нова колекція',
  'collection-new-back': 'Нова колекція: назад',
  'collection-rename': 'Перейменувати колекцію',
  'collection-share': 'Поділитися колекцією',
  'collections-add': 'Нова колекція',
  'crossword-solved-more': 'Кросворд розв’язано: ще',
  'crossword-solved-share': 'Кросворд розв’язано: поділитися',
  'crossword-solved-to-games': 'Кросворд розв’язано: до ігор',
  'force-update-dismiss': 'Оновлення: пізніше',
  'force-update-store': 'Оновити застосунок',
  'game-exit': 'Вийти з гри',
  'goal-reached-button': 'Ціль дня виконано: далі',
  'history-clear': 'Очистити історію',
  'narrator-voice-play': 'Голос диктора: прослухати',
  'new-level-done': 'Новий рівень: готово',
  'notifications-open-settings': 'Відкрити налаштування сповіщень',
  'onboarding-later': 'Знайомство: пізніше',
  'onboarding-play': 'Знайомство: прослухати',
  'onboarding-skip': 'Знайомство: пропустити',
  'search-button': 'Пошук',
  'search-cancel': 'Пошук: скасувати',
  'settings-reset': 'Скинути налаштування',
  'undo-toast-undo': 'Скасувати дію',
  'account-delete-dialog-cancel': 'Видалення акаунта: скасувати',
  'account-delete-dialog-destructive': 'Видалення акаунта: підтвердити',
  'badge-stamp-done': 'Нова відзнака: готово',
  'collection-button': 'До колекції',
  'collection-delete-confirm': 'Видалення колекції: підтвердити',
  'collection-menu-cancel': 'Меню колекції: скасувати',
  'collection-rename-cancel': 'Перейменування колекції: скасувати',
  'collection-share-sheet-cancel': 'Поширення колекції: скасувати',
  'collection-share-sheet-copy': 'Поширення колекції: скопіювати посилання',
  'collection-share-sheet-share': 'Поширення колекції: поділитися',
  'collections-name-submit': 'Назва колекції: зберегти',
  'corner-actions-more': 'Меню запису: відкрити',
  'curated-collection-error-retry': 'Добірка редакції: ще раз',
  'dislike-button': 'Не подобається',
  'due-quiz-cancel': 'Перевір себе: скасувати',
  'favorite-button': 'Улюблене',
  'favorites-to-collection': 'Улюблене: до колекції',
  'feed-notice-firstWeek-action': 'Картка «Перший тиждень»: кнопка',
  'feed-notice-notificationExplainer-action': 'Картка про сповіщення: кнопка',
  'feed-notice-saveProgress-action': 'Картка «Зберегти прогрес»: кнопка',
  'flashcards-again': 'Картки: ще раз',
  'flashcards-answer-known': 'Картки: знаю',
  'flashcards-answer-unknown': 'Картки: не знаю',
  'flashcards-away': 'Картки: вийти',
  'flashcards-guide-next': 'Картки, підказка: далі',
  'flashcards-guide-skip': 'Картки, підказка: пропустити',
  'game-rules-start': 'Правила гри: почати',
  'game-typed-submit': 'Введене слово: перевірити',
  'history-clear-dialog-destructive': 'Очищення історії: підтвердити',
  'list-play-button': 'Грати зі списку',
  'mistake-report-send': 'Повідомлення про помилку: надіслати',
  'own-word-corner-more': 'Моє слово: меню',
  'own-word-save': 'Моє слово: зберегти',
  'own-word-sheet-close': 'Моє слово: закрити',
  'own-word-undo': 'Моє слово: скасувати дію',
  'own-words-add': 'Додати своє слово',
  'own-words-places-sheet-cancel': 'Де показувати мої слова: скасувати',
  'reader-name-submit': 'Імʼя читача: зберегти',
  'round-report-send': 'Помилка в раунді: надіслати',
  'stats-play-now': 'Статистика: грати',
  'stats-sheet-close': 'Статистика: закрити',
  'vocabulary-size-list-close': 'Скільки слів ти знаєш: закрити',
  'vocabulary-size-list-next': 'Скільки слів ти знаєш: далі',
  'vocabulary-size-result-done': 'Скільки слів ти знаєш: готово',
  'vocabulary-size-result-share': 'Скільки слів ти знаєш: поділитися',
  'wallpaper-guide-next': 'Шпалери, підказка: далі',
  'wallpaper-guide-open-shortcuts': 'Шпалери, підказка: відкрити Команди',
  'wallpaper-guide-start': 'Шпалери, підказка: почати',
  'wish-favorite': 'Улюблене поза застосунком',
  'word-category': 'Категорія на картці слова',
  'chips-erase': 'Стерти',
  'collection-done': 'Колекція: готово',
  'collection-link-add': 'Додати добірку за посиланням',
  'collection-link-retry': 'Посилання: ще раз',
  'collection-menu-button': 'Меню колекції',
  'collections-empty-create': 'Створити колекцію',
  'curated-collection-add': 'Додати добірку',
  'crossing-crossword-clue-next': 'Кросворд дня: наступне питання',
  'daily-goal-none': 'Без цілі',
  'dashboard-reveal': 'Показати слово на головній',
  'dashboard-to-card': 'Ще про слово',
  'due-quiz-next': 'Перевір себе: далі',
  'due-quiz-start': 'Перевір себе: почати',
  'entry-screen-back': 'Назад',
  'favorites-to-feed': 'До Стрічки',
  'feed-notice-weeklyRecap-done': 'Підсумок тижня: готово',
  'feed-notice-weeklyRecap-share': 'Підсумок тижня: поділитися',
  'game-again': 'Грати ще',
  'game-exit-dialog-cancel': 'Грати далі',
  'game-exit-dialog-destructive': 'Вийти з гри',
  'game-next': 'Далі',
  'game-to-games': 'До ігор',
  'gestures-hint-dismiss': 'Підказка жестів: закрити',
  'later-question-wordGoalChoice-done': 'Запитання про ціль: готово',
  'mix-hidden': 'Приховані записи',
  'mix-rarity-test': 'Тест рідкісності',
  'mix-sheet-done': 'Теми: готово',
  'notifications-enable': 'Увімкнути сповіщення',
  'onboarding-done': 'Знайомство: готово',
  'onboarding-next': 'Знайомство: далі',
  'onboarding-rarity': 'Знайомство: рідкість',
  'onboarding-start': 'Знайомство: почати',
  'onboarding-statistics-allow': 'Дозволити статистику',
  'onboarding-statistics-deny': 'Не ділитися статистикою',
  'privacy-data-export': 'Експортувати мої дані',
  'privacy-share-counters': 'Ділитися анонімною статистикою',
  'profile-level-left': 'Скільки до рівня',
  'profile-level-progress': 'Поступ рівня',
  'profile-save-progress-button': 'Зберегти прогрес',
  'profile-settings': 'Налаштування',
  'profile-share-level': 'Поділитися рівнем',
  'questionnaire-done': 'Анкета: готово',
  'settings-no-counters': 'Без лічильників',
  'settings-rarity': 'Рідкість',
  'settings-reduce-motion': 'Менше руху',
  'settings-self-check': 'Перевір себе',
  'settings-sounds': 'Звуки',
  'settings-vibration': 'Вібрація',
  'share-sheet-share': 'Поділитися',
  'streak-break-end': 'Завершити перерву',
  'streak-break-start': 'Почати перерву',
  'time-picker-cancel': 'Час: скасувати',
  'time-picker-done': 'Час: готово',
  'word-reveal': 'Показати слово',
};

/** The items of the Entry menu, by the end of their test ID `entry-menu-<item>`. */
const ENTRY_MENU_ITEMS: Readonly<Record<string, string>> = {
  share: 'Поділитися',
  hide: 'Не показувати',
  report: 'Повідомити про помилку',
  known: 'Знаю',
  unknown: 'Не знаю',
  clear: 'Зняти позначку',
  close: 'Скасувати',
};

/** The tabs of an Entry's card, by the end of their test ID `word-tab-<tab>`. */
const CARD_TABS: Readonly<Record<string, string>> = {
  essence: 'Суть',
  example: 'Приклад',
  examples: 'Приклади',
  history: 'Історія',
  origin: 'Звідки',
  links: 'Звʼязки',
  why: 'Чому',
  better: 'Краще',
};

/** The Narrator Voices of the Edition, by their id. */
const NARRATOR_VOICES: Readonly<Record<string, string>> = {
  solomiia: 'Соломія',
  oksana: 'Оксана',
  taras: 'Тарас',
  marta: 'Марта',
  ostap: 'Остап',
};

/** The Colour Sets of the Edition, by their id. */
const COLOR_SETS: Readonly<Record<string, string>> = {
  kinovar: 'Кіновар',
  vokhra: 'Вохра',
  malakhit: 'Малахіт',
  voloshka: 'Волошка',
  barvinok: 'Барвінок',
  malva: 'Мальва',
};

/** The Word Fonts of the Edition, by their id. */
const WORD_FONTS: Readonly<Record<string, string>> = {
  poster: 'Плакатний',
  book: 'Книжний',
  calligraphic: 'Каліграфний',
  notebook: 'Зошитовий',
  // Offered until ADR 0246, still in older events.
  plain: 'Простий',
};

/** The tiles of the Теми screen, by the sheet each opens. */
const MIX_TILES: Readonly<Record<string, string>> = {
  rarity: 'Рідкість',
  kinds: 'Типи карток',
  quickQuestion: 'Швидке питання',
};

/** The Quick Question frequencies, by their name. */
const QUICK_QUESTION_EVERY: Readonly<Record<string, string>> = {
  off: 'Ніколи',
  rare: 'Рідко',
  normal: 'Помірно',
  often: 'Часто',
};

/** The Themes of the app, by their stored value. */
const THEMES: Readonly<Record<string, string>> = {
  light: 'Світла',
  dark: 'Темна',
  system: 'Системна',
};

/**
 * The named controls of one kind, by the start of their test ID, the longest
 * first, each with the names of its own items where the kind has them.
 */
const CONTROL_KINDS: readonly (readonly [
  prefix: string,
  name: string,
  own?: Readonly<Record<string, string>>,
])[] = [
  ['dashboard-curated-collection-', 'Добірка на головній'],
  ['dashboard-correction-type-', 'Тип виправлень на головній'],
  ['correction-type-reveal-', 'Показати виправлення'],
  ['narrator-voice-voice-', 'Голос диктора', NARRATOR_VOICES],
  ['correction-tab-', 'Вкладка виправлення', CARD_TABS],
  ['later-question-', 'Запитання в Стрічці'],
  ['onboarding-time-', 'Знайомство: час нагадування'],
  ['hidden-category-', 'Прихована категорія'],
  ['word-tab-', 'Вкладка картки', CARD_TABS],
  ['idiom-tab-', 'Вкладка ідіоми', CARD_TABS],
  ['correction-types-', 'Тип виправлень'],
  ['dashboard-category-', 'Категорія на головній'],
  ['dashboard-mood-', 'Настрій'],
  ['onboarding-daily-goal-', 'Знайомство: ціль дня'],
  ['mix-quick-question-', 'Швидке запитання', QUICK_QUESTION_EVERY],
  ['onboarding-answer-', 'Знайомство: відповідь'],
  ['settings-theme-', 'Тема оформлення', THEMES],
  ['test-profile-', 'Тестовий профіль'],
  ['entry-menu-', 'Меню запису', ENTRY_MENU_ITEMS],
  ['colors-font-', 'Шрифт', WORD_FONTS],
  ['colors-set-', 'Набір кольорів', COLOR_SETS],
  ['game-mode-', 'Гра'],
  ['text-size-', 'Розмір тексту'],
  ['mix-tile-', 'Плитка Тем', MIX_TILES],
  ['mix-chip-', 'Відкрити тему'],
];

/** The Correction types by their id, as the app's tiles name them. */
const CORRECTION_TYPES: Readonly<Record<string, string>> = {
  russianism: 'Росіянізми',
  calque: 'Кальки',
  surzhyk: 'Суржик',
  officialese: 'Канцелярит',
  anglicism: 'Англіцизми',
  wrongStress: 'Наголоси',
  paronym: 'Пароніми',
};

/** The events the app sends PostHog, by their name in the catalogue (ADR 0068). */
const EVENTS: Readonly<Record<AnalyticsEventName, string>> = {
  seen: 'Запис побачено',
  known: 'Знаю',
  unknown: 'Не знаю',
  favoriteAdded: 'Додано в Улюблене',
  favoriteRemoved: 'Прибрано з Улюбленого',
  pronunciationPlayed: 'Прослухано вимову',
  wordHistoryOpened: 'Відкрито історію слова',
  screenViewed: 'Перегляд екрана',
  subcategoryViewed: 'Перегляд підкатегорії',
  freezeUsed: 'Використано заморозку',
  streakBroken: 'Серію обірвано',
  breakStarted: 'Почато перерву',
  gameStarted: 'Гру почато',
  gameFinished: 'Гру завершено',
  gameAbandoned: 'Гру покинуто',
  pickAnswered: 'Відповідь із вибором',
  dailyCrosswordSolved: 'Кросворд дня розв’язано',
  vocabularySizeFinished: 'Тест «Скільки слів ти знаєш?» пройдено',
  reviewAnswered: 'Відповідь на повторення',
  quickQuestionAnswered: 'Відповідь на швидке запитання',
  moodChosen: 'Настрій обрано',
  moodUnpicked: 'Настрій знято',
  moodSkipped: 'Настрій пропущено',
  levelReached: 'Досягнуто рівня',
  dailyGoalChanged: 'Змінено ціль дня',
  dailyGoalMet: 'Ціль дня виконано',
  onboardingStepViewed: 'Крок знайомства',
  onboardingFinished: 'Знайомство завершено',
  questionnaireAnswered: 'Відповідь анкети',
  badgeEarned: 'Отримано відзнаку',
  shareCardShared: 'Поширено картку',
  shareCardSaved: 'Збережено картку у Фото',
  notificationOpened: 'Відкрито сповіщення',
  laterQuestionAnswered: 'Відповідь на запитання згодом',
  signedIn: 'Вхід в акаунт',
  settingChanged: 'Змінено налаштування',
  sessionStarted: 'Початок сесії',
  sessionEnded: 'Кінець сесії',
  controlTapped: 'Натискання',
  featureUsed: 'Відкрито функцію',
  searchNoResult: 'Пошук без результату',
  ownWordAdded: 'Додано своє слово',
  ownWordDeleted: 'Видалено своє слово',
  notificationPermissionAnswered: 'Відповідь на дозвіл сповіщень',
  npsAnswered: 'Оцінка застосунку',
  weeklySnapshot: 'Тижневий знімок',
  appOpened: 'Застосунок відкрито',
};

/** The Ukrainian name of an event the app sends, if it is one of its own. */
export const eventName = (event: string): string | undefined =>
  Object.entries(EVENTS).find(([name]) => name === event)?.[1];

/** The Ukrainian name of the screen at this route, if it is one of the app's. */
export const screenName = (route: string): string | undefined => ownValue(SCREENS, route);

/** The Свічі catalogue name of this Feature Switch, if it is one. */
export function featureName(feature: string): string | undefined {
  return Object.entries(FEATURE_SWITCHES).find(([key]) => key === feature)?.[1].name;
}

/**
 * The Ukrainian name of the named control with this test ID, if it has one.
 * Given the names of the items a kind of control is tapped on (a Category by its
 * id), a control of a kind keeps its item: «Відкрити тему «Природа і погода»», a
 * Correction type by its tile's name, an item the kind names itself by that
 * name, any other item by its id.
 */
export function controlName(
  control: string,
  items?: ReadonlyMap<string, string>,
): string | undefined {
  const own = ownValue(CONTROLS, control);
  if (own !== undefined) return own;
  if (control.startsWith('tab-'))
    return quoted('Вкладка', ownValue(TABS, control.slice('tab-'.length)));
  if (control.startsWith('settings-row-')) {
    return quoted('Рядок', ownValue(SETTINGS_ROWS, control.slice('settings-row-'.length)));
  }
  if (control.endsWith('-back')) return 'Назад';
  // The strip «Слова» of a Category's cover opens it, the cover itself takes it out of the Mix or puts it in.
  if (control.startsWith('mix-chip-') && control.endsWith('-toggle')) {
    const categoryId = control.slice('mix-chip-'.length, -'-toggle'.length);
    return items === undefined
      ? 'Перемкнути тему'
      : `Перемкнути тему «${items.get(categoryId) ?? categoryId}»`;
  }
  const kind = CONTROL_KINDS.find(([prefix]) => control.startsWith(prefix));
  if (kind === undefined) return undefined;
  const [prefix, name, itemNames] = kind;
  const item = control.slice(prefix.length);
  const ownName = itemNames && ownValue(itemNames, item);
  if (ownName !== undefined) return `${name} «${ownName}»`;
  if (items === undefined) return name;
  return `${name} «${items.get(item) ?? ownValue(CORRECTION_TYPES, item) ?? item}»`;
}

const quoted = (kind: string, name: string | undefined) =>
  name === undefined ? undefined : `${kind} «${name}»`;

/** The pick Rounds `pickAnswered` names outside a Game Mode, as the Власник reads them. */
const PICK_MODES: Readonly<Record<string, string>> = {
  'yesterday-quiz': 'Квіз про вчорашнє слово',
  'due-quiz': 'Перевір себе',
};

/** The name of a `pickAnswered` mode that is not a Game Mode; none for a Game Mode's id. */
export const pickModeName = (mode: string): string | undefined => ownValue(PICK_MODES, mode);
