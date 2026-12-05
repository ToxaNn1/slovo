import {
  RarityRangeSchema,
  TextSizeSchema,
  ThemeSchema,
  type MixKindWeight,
  type TextSize,
  type Theme,
} from '@slovo/contracts';
import type { AccountDetail, AccountRow, AdminApiOutputs } from '@slovo/contracts/admin-api';
import {
  activeDaysOf,
  deriveStreak,
  foldXpLog,
  knowledgeRecords,
  levelOf,
  mixKindRecords,
  mixRecords,
  progressRecords,
  readRecord,
  readRecords,
  savedRecords,
  xpLogOfSynced,
  type RecordRead,
  type SyncedRecord,
  type XpLogRules,
} from '@slovo/core/progress-derivations';
import { z } from 'zod';

import { titleOf } from './action-texts';
import { SWITCH_TEXTS } from './switches/switch-texts';

type SignInMethod = AccountRow['signInMethods'][number];

/** How a reader's recorded Sign-in methods read; a Sign-in code reaches every Account. */
const SIGN_IN_METHOD_LABELS: Readonly<Record<SignInMethod, string>> = {
  google: 'Google',
  apple: 'Apple',
};

/** The ways the Account signs in: a Sign-in code always, then its recorded Google and Apple. */
export function signInMethodsText(methods: readonly SignInMethod[]): string {
  return ['Код з листа', ...methods.map((method) => SIGN_IN_METHOD_LABELS[method])].join(', ');
}

/**
 * What names the ids an Edition's records keep: the Entries they name, as
 * the content database keeps them now, and the Edition card's Badges,
 * Narrator Voices and Categories, with its Level curve, none while the card
 * is loading.
 */
export interface RecordNames {
  readonly entries: AccountDetail['editions'][number]['entries'];
  readonly card:
    | Pick<
        AdminApiOutputs['editionCard'],
        'badges' | 'narratorVoices' | 'levels' | 'categories' | 'correctionCategories'
      >
    | undefined;
}

/** One fact of the summary that opens an Edition on the Account page. */
export interface SummaryFact {
  readonly label: string;
  readonly value: string;
}

/** An Edition's records on the Account page: the summary that opens it and its blocks. */
export interface EditionRecords {
  readonly summary: readonly SummaryFact[];
  readonly blocks: readonly RecordsBlock[];
}

/** What the summary reads for a fact the records do not hold. */
const NO_DATA = 'Немає даних';

/** One block of an Edition's records on the Account page, each line a fact. */
export interface RecordsBlock {
  readonly title: string;
  readonly lines: readonly string[];
}

const plural = new Intl.PluralRules('uk');

/** «N слово / слова / слів» in Ukrainian. */
function words(count: number): string {
  const form = plural.select(count);
  return `${String(count)} ${form === 'one' ? 'слово' : form === 'few' ? 'слова' : 'слів'}`;
}

/**
 * The rules the Account page folds the XP log by. The Edition card holds no
 * XP table, so no Review cap; the Daily Goal is on, as the UA Edition ships
 * it (ADR 0218, 0222).
 */
const XP_LOG_RULES: XpLogRules = { reviewDailyCap: Number.POSITIVE_INFINITY, dailyGoal: true };

/** Seconds as «m:ss». */
function minutes(seconds: number): string {
  const whole = Math.round(seconds);
  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, '0')}`;
}

const THEMES: Readonly<Record<Theme, string>> = {
  system: 'Як у системі',
  light: 'Світла',
  dark: 'Темна',
};
const TEXT_SIZES: Readonly<Record<TextSize, string>> = {
  system: 'Як у системі',
  larger: 'Більший',
  largest: 'Найбільший',
};

const OldFontSize = z.enum(['S', 'M', 'L', 'XL']);
const OLD_FONT_SIZES: Readonly<Record<z.infer<typeof OldFontSize>, string>> = {
  S: 'S',
  M: 'M',
  L: 'L',
  XL: 'XL',
};

/** A setting's value read as one of its choices, `undefined` when it is none of them. */
const choiceOf =
  <T extends string>(schema: z.ZodType<T>, labels: Readonly<Record<T, string>>) =>
  (value: unknown) => {
    const read = schema.safeParse(value).data;
    return read === undefined ? undefined : labels[read];
  };

/** A switch's value as the Settings words it, `undefined` when it is not one. */
const toggle = (value: unknown) =>
  typeof value === 'boolean' ? (value ? 'увімкнено' : 'вимкнено') : undefined;

/**
 * The synced settings of the Core's `settingsRecords` by the key after
 * `settings.`: the name the app's Settings give it, and its value in words.
 */
function settingsOf(voiceName: (id: string) => string) {
  const settings: Readonly<
    Record<string, readonly [string, (value: unknown) => string | undefined]>
  > = {
    theme: ['Тема', choiceOf(ThemeSchema, THEMES)],
    textSize: ['Шрифт і розмір', choiceOf(TextSizeSchema, TEXT_SIZES)],
    // The S…XL scale before the text size followed the system, still kept (ADR 0013).
    fontSize: ['Старий розмір шрифту', choiceOf(OldFontSize, OLD_FONT_SIZES)],
    hideStreak: ['Без лічильників', toggle],
    selfCheck: ['Перевір себе', toggle],
    seasonalDecor: ['Сезонний декор', toggle],
    narratorVoice: [
      'Голос диктора',
      (value) => (typeof value === 'string' ? voiceName(value) : undefined),
    ],
    rarityRange: [
      'Рідкість',
      (value) => {
        const read = RarityRangeSchema.safeParse(value).data;
        if (read === undefined) return undefined;
        return read.from === read.to
          ? `лише ${String(read.to)}`
          : `від ${String(read.from)} до ${String(read.to)}`;
      },
    ],
    readerName: ['Імʼя', (value) => (typeof value === 'string' ? value : undefined)],
    // The Daily Limit of 0.9, which the Daily Goal replaced in 1.0 (ADR 0066), still kept.
    dailyLimit: [
      'Ліміт на день (до 1.0)',
      (value) =>
        value === 'off'
          ? 'вимкнено'
          : value === 10 || value === 20 || value === 30
            ? words(value)
            : undefined,
    ],
  };
  /** A setting as one line: its name and value, or its key and value as kept when it reads as none. */
  return (id: string, value: unknown) => {
    const known = Object.hasOwn(settings, id) ? settings[id] : undefined;
    const text = known?.[1](value);
    return known === undefined || text === undefined
      ? `${id}: ${JSON.stringify(value)}`
      : `${known[0]}: ${text}`;
  };
}

/** The names of the Game Modes by their id, from their Feature Switches: `guess-word` is `gameGuessWord`. */
const GAME_MODE_NAMES = new Map(
  Object.entries(SWITCH_TEXTS).map(([feature, { name }]) => [feature, name] as const),
);
const gameModeName = (modeId: string) =>
  GAME_MODE_NAMES.get(
    `game${modeId
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join('')}`,
  ) ?? modeId;

/** The kinds of Entry beside Words, each a whole in the Mix, by their id. */
const MIX_KIND_TITLES: Readonly<Record<keyof typeof mixKindRecords, string>> = {
  correction: 'Виправлення',
  idiom: 'Фразеологізми',
  synonymRow: 'Синонімічні ряди',
  tip: 'Поради',
};
const mixKindTitles = new Map<string, string>(Object.entries(MIX_KIND_TITLES));
const MIX_KIND_WEIGHTS: Readonly<Record<MixKindWeight, string>> = {
  less: 'Менше',
  normal: 'Звичайно',
  more: 'Більше',
};
const inMix = (value: boolean) => (value ? 'у Міксі' : 'не в Міксі');

/**
 * What a synced record adds when it is of a kind: `undefined` when it is
 * not, `false` when its value does not read as the kind, `true` when it adds.
 */
type Reader = (synced: SyncedRecord) => boolean | undefined;

/** A record the Core declares adds what its value reads as. */
const of = <T>(read: RecordRead<T> | undefined, add: (id: string, value: T) => boolean) =>
  read === undefined ? undefined : read.kind === 'read' && add(read.id, read.value);

/** A record of a kind the admin reads by its prefix, with the id after it. */
function prefixed(
  prefix: string,
  { key, value }: SyncedRecord,
  add: (id: string, value: unknown) => boolean,
): boolean | undefined {
  return key.startsWith(prefix) && key.length > prefix.length
    ? add(key.slice(prefix.length), value)
    : undefined;
}

/** A kind of record counted by its ids, whatever it keeps under them. */
const into = (ids: string[]) => (id: string) => {
  ids.push(id);
  return true;
};

/**
 * An Edition's records as the Account page reads them on the local date
 * `today` in Europe/Kyiv: Favorites,
 * Collections, hidden Entries and «Знаю» and «Не знаю» marks by the title of
 * their Entry, the progress the XP log keeps (XP after the latest reset
 * marker, the Level the Core derives from it, the Daily Goal in force and the
 * days it was met, the Streak and the Best Streak the Core derives, freezes
 * left and used, Breaks and Badges by name, the records folded into XP days
 * among them), the Daily Crosswords solved with their Solve times, the Games
 * finished and their right answers, settings and the Mix in words, the Word
 * of the Day archive, the counts of History, Review answers, the Active Days
 * kept from before 1.0, confirmed Entries, Corrections worked through and
 * Curated Collections opened, and the Best result of each Game Mode after
 * the latest reset marker. Moods stay a bare count: they are personal. A record of no known kind, or one that does not read as its kind,
 * is counted under «Інші записи» by the first part of its key, so nothing of
 * the Account is left unseen. A tombstone, a record deleted, is none.
 * The summary that opens the Edition reads the same fold: a count of none
 * is 0, a fact the records do not hold is «Немає даних».
 */
export function editionRecords(
  records: readonly SyncedRecord[],
  { entries, card }: RecordNames,
  today: string,
): EditionRecords {
  const titles = new Map(entries.map(({ id, kind, fields }) => [id, titleOf(kind, fields) ?? id]));
  const entryName = (id: string) => titles.get(id) ?? `${id} (немає в базі)`;
  const nameIn = (named: readonly { id: string; name: string }[] | undefined) => (id: string) =>
    named?.find((each) => each.id === id)?.name ?? id;
  const settingText = settingsOf(nameIn(card?.narratorVoices));
  let narratorVoice: string | undefined;

  const favorites: string[] = [];
  const collections = new Map<string, { name: string; entries: string[] }>();
  const collectionEntries: { collectionId: string; entryId: string }[] = [];
  const hidden: string[] = [];
  const known: string[] = [];
  const unknown: string[] = [];
  const settings: string[] = [];
  const others = new Map<string, number>();
  const history: string[] = [];
  const activeDays: string[] = [];
  const confirmed: string[] = [];
  const workedThrough: string[] = [];
  const curatedOpened: string[] = [];
  const bests: { id: string; result: number }[] = [];
  const reviewAnswered: string[] = [];
  const archive: { date: string; entryId: string }[] = [];
  const mix: string[] = [];
  const categoryName =
    (named: readonly { id: string; displayName: string }[] | undefined) => (id: string) =>
      named?.find((each) => each.id === id)?.displayName ?? id;
  const other = (key: string) => {
    const kind = key.split('.')[0] ?? key;
    others.set(kind, (others.get(kind) ?? 0) + 1);
  };
  /** A Mix record adds its line in words, when it has one. */
  const mixLine = (text: string | undefined) => {
    if (text === undefined) return false;
    mix.push(text);
    return true;
  };

  // Each kind of record: what it adds when its value reads as its kind.
  const readers: readonly Reader[] = [
    (synced) => of(readRecords(savedRecords.favorites, synced), into(favorites)),
    (synced) =>
      of(readRecords(savedRecords.collections, synced), (id, { name }) => {
        collections.set(id, { name, entries: [] });
        return true;
      }),
    (synced) =>
      of(readRecords(savedRecords.collectionEntries, synced), (id) => {
        const dot = id.indexOf('.');
        if (dot <= 0) return false;
        collectionEntries.push({ collectionId: id.slice(0, dot), entryId: id.slice(dot + 1) });
        return true;
      }),
    (synced) => of(readRecords(mixRecords.hiddenEntries, synced), into(hidden)),
    (synced) =>
      of(readRecords(knowledgeRecords.knowledge, synced), (id, { mark }) =>
        into(mark === 'known' ? known : unknown)(id),
      ),
    // The XP log and its XP days, which the Core folds below.
    (synced) => of(readRecords(progressRecords.xpLog, synced), () => true),
    (synced) => of(readRecords(progressRecords.xpDays, synced), () => true),
    (synced) =>
      prefixed('settings.', synced, (id, value) => {
        if (id === 'narratorVoice' && typeof value === 'string') {
          narratorVoice = nameIn(card?.narratorVoices)(value);
        }
        settings.push(settingText(id, value));
        return true;
      }),
    (synced) => of(readRecords(savedRecords.history, synced), into(history)),
    (synced) => of(readRecords(progressRecords.activeDays, synced), into(activeDays)),
    (synced) => of(readRecords(knowledgeRecords.confirmed, synced), into(confirmed)),
    (synced) => prefixed('correctionsWorkedThrough.', synced, into(workedThrough)),
    (synced) => prefixed('curatedCollections.opened.', synced, into(curatedOpened)),
    (synced) => of(readRecords(knowledgeRecords.reviewAnswered, synced), into(reviewAnswered)),
    (synced) =>
      of(readRecords(savedRecords.wordOfTheDayArchive, synced), (date, entryId) => {
        archive.push({ date, entryId });
        return true;
      }),
    (synced) =>
      of(readRecords(mixRecords.mixCategories, synced), (id, value) =>
        mixLine(`Категорія «${categoryName(card?.categories)(id)}»: ${inMix(value)}`),
      ),
    (synced) =>
      of(readRecords(mixRecords.mixCorrectionCategories, synced), (id, value) =>
        mixLine(
          `Категорія Виправлень «${categoryName(card?.correctionCategories)(id)}»: ${inMix(value)}`,
        ),
      ),
    (synced) =>
      of(readRecords(mixRecords.mixKindWeights, synced), (id, value) => {
        const title = mixKindTitles.get(id);
        return mixLine(
          title === undefined ? undefined : `Вага «${title}»: ${MIX_KIND_WEIGHTS[value]}`,
        );
      }),
    (synced) =>
      prefixed('game.bestRight.', synced, (id, value) => {
        if (typeof value !== 'number') return false;
        bests.push({ id, result: value });
        return true;
      }),
    (synced) =>
      of(readRecord(mixRecords.mixQuickQuestion, synced), (_, value) =>
        mixLine(
          `Швидке питання: ${value === 'off' ? 'вимкнено' : `кожна ${String(value)}-та картка`}`,
        ),
      ),
    // The kinds of Entry beside Words, each a whole in the Mix.
    ...Object.entries(mixKindRecords).map(
      ([kind, record]): Reader =>
        (synced) =>
          of(readRecord(record, synced), (_, value) =>
            mixLine(`${mixKindTitles.get(kind) ?? kind}: ${value ? 'у Міксі' : 'вимкнено'}`),
          ),
    ),
  ];

  for (const synced of records) {
    // A tombstone is a record deleted, no record of the Account: a folded XP record leaves one.
    if (synced.value === null) continue;
    let read: boolean | undefined;
    for (const reader of readers) {
      read = reader(synced);
      if (read !== undefined) break;
    }
    if (read !== true) other(synced.key);
  }
  for (const { collectionId, entryId } of collectionEntries) {
    const collection = collections.get(collectionId);
    if (collection === undefined) other(`collectionEntries.${collectionId}`);
    else collection.entries.push(entryId);
  }

  const xpLog = xpLogOfSynced(records);
  const fold = foldXpLog(xpLog, XP_LOG_RULES);
  const active = activeDaysOf(activeDays, fold);
  const xp = fold.total;
  const goal = fold.goalSetOn(today);
  const markerId = fold.marker?.id;
  // The app derives the Streak with Streak freezes on, as the UA Edition ships (ADR 0218).
  const streak = deriveStreak({
    activeDays: active,
    frozen: fold.frozen,
    breaks: fold.breaks,
    today,
    freezes: true,
  });
  const level = card === undefined ? undefined : levelOf(card.levels, xp);
  const progress = [
    `XP: ${String(xp)}`,
    ...(level === undefined ? [] : [`Рівень: ${String(level.level)} · ${level.name}`]),
    ...(goal === undefined ? [] : [`Денна ціль: ${goal === null ? 'Без цілі' : words(goal)}`]),
    ...(fold.met.size === 0 ? [] : [`Денну ціль виконано: ${String(fold.met.size)} дн.`]),
    `Серія: ${String(streak.streak)} дн.`,
    `Найкраща серія: ${String(streak.bestStreak)} дн.`,
    `Заморозки залишилось: ${String(streak.freezesHeld)}`,
    `Заморозки використано: ${String(fold.frozen.size)}`,
    ...[...fold.started].map(([date, { days }]) => `Перерва з ${date} · ${String(days)} дн.`),
    ...[...fold.milestones.badges].map(
      ([badge, date]) => `Відзнака «${nameIn(card?.badges)(badge)}» · ${date}`,
    ),
  ];
  const solveTimes = [...fold.solves.values()].filter(
    (seconds): seconds is number => seconds !== undefined,
  );
  const crossword =
    fold.solves.size === 0
      ? []
      : [
          `Розвʼязано: ${String(fold.solves.size)}`,
          ...(solveTimes.length === 0
            ? []
            : [
                `Найкращий час: ${minutes(Math.min(...solveTimes))}`,
                `Середній час: ${minutes(solveTimes.reduce((sum, each) => sum + each, 0) / solveTimes.length)}`,
              ]),
        ];
  const games =
    fold.finished === 0 && fold.right === 0
      ? []
      : [`Завершено ігор: ${String(fold.finished)}`, `Правильні відповіді: ${String(fold.right)}`];
  const lastDay = activeDays.toSorted().at(-1);
  const activity = [
    ...(history.length === 0 ? [] : [`Переглянуті: ${words(history.length)}`]),
    ...(reviewAnswered.length === 0
      ? []
      : [`Відповіді в Повторенні: ${String(reviewAnswered.length)}`]),
    ...(lastDay === undefined
      ? []
      : [`Активні дні до 1.0: ${String(activeDays.length)}, останній ${lastDay}`]),
    ...(confirmed.length === 0 ? [] : [`Підтверджені: ${words(confirmed.length)}`]),
    ...(workedThrough.length === 0
      ? []
      : [`Розібрані виправлення: ${String(workedThrough.length)}`]),
    ...(curatedOpened.length === 0
      ? []
      : [`Відкриті добірки редакції: ${String(curatedOpened.length)}`]),
  ];
  // A Best result counts when it carries the latest reset marker: one from before it is no more.
  const bestLines = bests.flatMap(({ id, result }) => {
    const [modeId = id, after] = id.split('~');
    return after === markerId ? [`${gameModeName(modeId)}: ${String(result)}`] : [];
  });
  const named = (ids: readonly string[]) => ids.map(entryName);
  const blocks: RecordsBlock[] = [
    { title: 'Обране', lines: named(favorites) },
    {
      title: 'Добірки',
      lines: [...collections.values()].map(
        ({ name, entries: inIt }) =>
          `${name} · ${words(inIt.length)}${inIt.length === 0 ? '' : `: ${named(inIt).join(', ')}`}`,
      ),
    },
    { title: 'Приховані', lines: named(hidden) },
    { title: 'Знаю', lines: named(known) },
    { title: 'Не знаю', lines: named(unknown) },
    { title: 'Прогрес', lines: progress },
    { title: 'Кросворд дня', lines: crossword },
    { title: 'Ігри', lines: games },
    { title: 'Найкраще в грі', lines: bestLines },
    { title: 'Активність', lines: activity },
    {
      title: 'Архів слова дня',
      lines:
        archive.length === 0
          ? []
          : [
              `Усього: ${words(archive.length)}`,
              ...archive
                .toSorted((one, other) => (one.date < other.date ? 1 : -1))
                .map(({ date, entryId }) => `${date} · ${entryName(entryId)}`),
            ],
    },
    { title: 'Налаштування', lines: settings },
    { title: 'Мікс', lines: mix },
    {
      title: 'Інші записи',
      lines: [...others].map(([kind, count]) => `${kind}: ${String(count)}`),
    },
  ];
  /** The lines of a block as one value, «Немає даних» when there are none. */
  const joined = (lines: readonly string[]) => (lines.length === 0 ? NO_DATA : lines.join(' · '));
  const summary: SummaryFact[] = [
    { label: 'Серія', value: `${String(streak.streak)} дн.` },
    {
      label: 'Рівень',
      value:
        xpLog.size === 0 || level === undefined
          ? NO_DATA
          : `${String(level.level)} · ${level.name}`,
    },
    { label: 'XP', value: xpLog.size === 0 ? NO_DATA : String(xp) },
    { label: 'Активні дні', value: String(active.size) },
    { label: 'Знаю', value: String(known.length) },
    { label: 'Не знаю', value: String(unknown.length) },
    { label: 'Обране', value: String(favorites.length) },
    { label: 'Добірки', value: String(collections.size) },
    { label: 'Настрої', value: String(others.get('mood') ?? 0) },
    { label: 'Найкраще в грі', value: joined(bestLines) },
    { label: 'Голос диктора', value: narratorVoice ?? NO_DATA },
    { label: 'Налаштування', value: joined(settings) },
  ];
  return { summary, blocks: blocks.filter(({ lines }) => lines.length > 0) };
}
