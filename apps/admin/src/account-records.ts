import {
  MixKindWeightSchema,
  QuickQuestionEverySchema,
  RarityRangeSchema,
  TextSizeSchema,
  ThemeSchema,
  type MixKindWeight,
  type TextSize,
  type Theme,
} from '@slovo/contracts';
import type { AccountDetail, AccountRow, AdminApiOutputs } from '@slovo/contracts/admin-api';
import { deriveStreak, levelOf } from '@slovo/core/progress-derivations';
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

/** One record of an Account in an Edition, as getAccount answers it. */
interface SyncedRecord {
  readonly key: string;
  readonly value: unknown;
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

const Instant = z.string();
const Collection = z.object({ name: z.string() });
const Knowledge = z.object({ mark: z.enum(['known', 'unknown']) });
const Dated = { date: z.string(), at: z.string() };
/** Every kind the Core's XP log stores (its `StoredXpRecordSchema`), with the fields this page reads. */
const XpRecord = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('xp'),
    ...Dated,
    amount: z.number(),
    source: z.string().optional(),
    solveSeconds: z.number().optional(),
  }),
  z.object({ kind: z.literal('reset'), ...Dated }),
  z.object({ kind: z.literal('word-goal'), ...Dated, goal: z.number().nullable() }),
  z.object({ kind: z.literal('daily-goal'), ...Dated }),
  z.object({ kind: z.literal('goal-met'), ...Dated }),
  z.object({ kind: z.literal('freeze'), ...Dated }),
  z.object({ kind: z.literal('break'), ...Dated, days: z.number() }),
  z.object({ kind: z.literal('break-end'), ...Dated, start: z.string(), startedAt: z.string() }),
  z.object({ kind: z.literal('badge'), ...Dated, badge: z.string() }),
  z.object({ kind: z.literal('badge-opened'), ...Dated }),
  z.object({ kind: z.literal('wrong-answer'), ...Dated }),
]);
type XpRecord = z.infer<typeof XpRecord>;

/**
 * An XP day, which the Core folds the old records of the XP log into (its
 * `XpDaySchema`, ADR 0205): each row a record by its id, without its date,
 * which is the day's, without the kind of an XP entry, and with its instant
 * as `t`, the milliseconds from the day's base, or as `at`.
 */
const XpDay = z.object({
  date: z.string(),
  rows: z.record(z.string(), z.record(z.string(), z.unknown())),
});
type XpDay = z.infer<typeof XpDay>;

/** The record a row of an XP day reads as, as the Core reads it; nothing for a row that is no record of the log. */
function recordOfRow(date: string, { t, ...row }: XpDay['rows'][string]): XpRecord | undefined {
  const instant = typeof t === 'number' ? new Date(Date.parse(`${date}T00:00:00.000Z`) + t) : null;
  if (instant !== null && Number.isNaN(instant.getTime())) return undefined;
  const at = instant === null ? {} : { at: instant.toISOString() };
  return XpRecord.safeParse({ kind: 'xp', ...row, ...at, date }).data;
}

const byInstant = (
  one: { id: string; record: XpRecord },
  other: { id: string; record: XpRecord },
) =>
  one.record.at === other.record.at
    ? one.id < other.id
      ? -1
      : 1
    : one.record.at < other.record.at
      ? -1
      : 1;

/**
 * The XP log as the Core reads it: the records folded into XP days, by day
 * and instant, then the records kept. A record under one id in several
 * places counts once: the one with the latest instant, the record kept on a
 * tie.
 */
function xpLogOf(
  days: readonly { id: string; day: XpDay }[],
  kept: readonly { id: string; record: XpRecord }[],
): { id: string; record: XpRecord }[] {
  const log = new Map<string, XpRecord>();
  for (const { day } of days.toSorted((one, other) => (one.id < other.id ? -1 : 1))) {
    const ofDay = Object.entries(day.rows).flatMap(([id, row]) => {
      const record = recordOfRow(day.date, row);
      return record === undefined ? [] : [{ id, record }];
    });
    for (const { id, record } of ofDay.sort(byInstant)) {
      const before = log.get(id);
      if (before === undefined || record.at > before.at) log.set(id, record);
    }
  }
  for (const { id, record } of kept) {
    const before = log.get(id);
    if (before === undefined || record.at >= before.at) log.set(id, record);
  }
  return [...log].map(([id, record]) => ({ id, record }));
}

/** What the XP log comes to on the Account page. */
interface Progress {
  readonly xp: number;
  /** The Daily Goal in force, `null` for «Без цілі», `undefined` when none was set. */
  readonly goal: number | null | undefined;
  /** The days the Daily Goal was met: their `goal-met` records. */
  readonly goalMet: number;
  readonly freezes: number;
  readonly breaks: readonly string[];
  readonly badges: readonly string[];
  /** The latest reset marker, whose id a Best result after it carries. */
  readonly marker: { readonly id: string; readonly date: string; readonly at: string } | undefined;
  /** The Active Days the log makes, as the Core's fold makes them. */
  readonly active: ReadonlySet<string>;
  /** The missed days a Streak freeze covered. */
  readonly frozen: ReadonlySet<string>;
  /** The days each Break covers by the date it starts on, cut where it ended early. */
  readonly breakDays: ReadonlyMap<string, number>;
  /** The Daily Crosswords solved by their date, with the Solve time in seconds when it was kept. */
  readonly crosswords: ReadonlyMap<string, number | undefined>;
  /** The Games finished. */
  readonly finished: number;
  /** The right Game answers: the Rounds that earned XP. */
  readonly right: number;
}

/** The XP of a day that makes it an Active Day while no Daily Goal is in force (ADR 0066). */
const ACTIVE_DAY_XP = 5;

/** The day number of a local date `YYYY-MM-DD`, for the days between two dates. */
const dayNumberOf = (date: string) => Date.parse(`${date}T00:00:00.000Z`) / 86_400_000;

/** The date of a Daily Crossword's record by its id, one per date; none for another id. */
const crosswordDateOf = (id: string) => /^daily-crossword-(\d{4}-\d{2}-\d{2})/.exec(id)?.[1];

/**
 * Folds the XP log as the Core does: the latest reset marker is
 * the one with the latest instant, then the greatest id, and only the records
 * after its instant count, whatever order the server gives them in. The
 * Daily Goal in force is the last `word-goal` by date, then by instant. A day
 * is an Active Day once its Daily Goal is met, or, with no goal in force,
 * once it has 5 XP; a goal set later that day leaves the XP before it free.
 */
function progressOf(
  log: readonly { id: string; record: XpRecord }[],
  badgeName: (id: string) => string,
): Progress {
  let marker: Progress['marker'];
  for (const { id, record } of log) {
    if (record.kind !== 'reset') continue;
    if (
      marker === undefined ||
      record.at > marker.at ||
      (record.at === marker.at && id > marker.id)
    )
      marker = { id, date: record.date, at: record.at };
  }
  // The Core looks a day's goal up among every `word-goal`, a reset leaves them.
  const wordGoals = log
    .flatMap(({ record }) => (record.kind === 'word-goal' ? [record] : []))
    .sort((one, other) =>
      one.date === other.date ? one.at.localeCompare(other.at) : one.date.localeCompare(other.date),
    );
  const goalOf = (date: string, at?: string) => {
    let last: (typeof wordGoals)[number] | undefined;
    for (const record of wordGoals) {
      if (record.date > date) break;
      if (record.date === date && at !== undefined && record.at > at) break;
      last = record;
    }
    return last?.goal ?? undefined;
  };

  let xp = 0;
  let goalMet = 0;
  let freezes = 0;
  let finished = 0;
  let right = 0;
  const breaks: string[] = [];
  const badges: string[] = [];
  const goals: Extract<XpRecord, { kind: 'word-goal' }>[] = [];
  const active = new Set<string>();
  const frozen = new Set<string>();
  const byDate = new Map<string, number>();
  const ungoaled = new Map<string, number>();
  const started = new Map<string, { days: number; at: string }>();
  const ended = new Map<string, { date: string; startedAt: string }>();
  const crosswords = new Map<string, number | undefined>();
  for (const { id, record } of log) {
    if (marker !== undefined && record.at <= marker.at) continue;
    switch (record.kind) {
      case 'xp': {
        xp += record.amount;
        if (record.source === 'game-finished') finished += 1;
        if (record.source === 'game-round') right += 1;
        if (record.source === 'daily-crossword')
          crosswords.set(crosswordDateOf(id) ?? record.date, record.solveSeconds);
        const day = (byDate.get(record.date) ?? 0) + record.amount;
        byDate.set(record.date, day);
        if (goalOf(record.date) === undefined) {
          if (day >= ACTIVE_DAY_XP) active.add(record.date);
        } else if (goalOf(record.date, record.at) === undefined) {
          const free = (ungoaled.get(record.date) ?? 0) + record.amount;
          ungoaled.set(record.date, free);
          if (free >= ACTIVE_DAY_XP) active.add(record.date);
        }
        break;
      }
      case 'goal-met':
        goalMet += 1;
        active.add(record.date);
        break;
      case 'word-goal':
        goals.push(record);
        break;
      case 'freeze':
        freezes += 1;
        frozen.add(record.date);
        break;
      case 'break': {
        breaks.push(`Перерва з ${record.date} · ${String(record.days)} дн.`);
        const before = started.get(record.date);
        started.set(record.date, {
          days: Math.max(before?.days ?? 0, record.days),
          at: before === undefined || record.at > before.at ? record.at : before.at,
        });
        break;
      }
      case 'break-end': {
        const before = ended.get(record.start);
        if (
          before === undefined ||
          record.startedAt > before.startedAt ||
          (record.startedAt === before.startedAt && record.date < before.date)
        )
          ended.set(record.start, { date: record.date, startedAt: record.startedAt });
        break;
      }
      case 'badge':
        badges.push(`Відзнака «${badgeName(record.badge)}» · ${record.date}`);
        break;
      default:
        // The other kinds are kept by the log and show nothing on this page.
        break;
    }
  }
  const breakDays = new Map<string, number>();
  for (const [start, { days, at }] of started) {
    const end = ended.get(start);
    const covered =
      end === undefined || end.startedAt < at
        ? days
        : Math.min(days, dayNumberOf(end.date) - dayNumberOf(start));
    if (covered > 0) breakDays.set(start, covered);
  }
  goals.sort((one, other) =>
    one.date === other.date ? one.at.localeCompare(other.at) : one.date.localeCompare(other.date),
  );
  return {
    xp,
    goal: goals.at(-1)?.goal,
    goalMet,
    freezes,
    breaks,
    badges,
    marker,
    active,
    frozen,
    breakDays,
    crosswords,
    finished,
    right,
  };
}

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

/** The kinds of Entry beside Words, each a whole in the Mix: by the name its `mix.` switch keeps, and by its id. */
const MIX_KINDS: readonly { readonly name: string; readonly id: string; readonly title: string }[] =
  [
    { name: 'corrections', id: 'correction', title: 'Виправлення' },
    { name: 'idioms', id: 'idiom', title: 'Фразеологізми' },
    { name: 'synonymRows', id: 'synonymRow', title: 'Синонімічні ряди' },
    { name: 'tips', id: 'tip', title: 'Поради' },
  ];
const MIX_KIND_WEIGHTS: Readonly<Record<MixKindWeight, string>> = {
  less: 'Менше',
  normal: 'Звичайно',
  more: 'Більше',
};
const inMix = (value: boolean) => (value ? 'у Міксі' : 'не в Міксі');

/** A kind of record that keeps an instant under an Entry's id, adding the id to the list. */
const instantsInto = (ids: string[]) => (id: string, value: unknown) => {
  if (!Instant.safeParse(value).success) return false;
  ids.push(id);
  return true;
};

/** The id after a key's prefix, when the key has that prefix and an id after it. */
function idAfter(key: string, prefix: string): string | undefined {
  return key.startsWith(prefix) && key.length > prefix.length
    ? key.slice(prefix.length)
    : undefined;
}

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
 */
export function recordsBlocks(
  records: readonly SyncedRecord[],
  { entries, card }: RecordNames,
  today: string,
): readonly RecordsBlock[] {
  const titles = new Map(entries.map(({ id, kind, fields }) => [id, titleOf(kind, fields) ?? id]));
  const entryName = (id: string) => titles.get(id) ?? `${id} (немає в базі)`;
  const nameIn = (named: readonly { id: string; name: string }[] | undefined) => (id: string) =>
    named?.find((each) => each.id === id)?.name ?? id;
  const settingText = settingsOf(nameIn(card?.narratorVoices));

  const favorites: string[] = [];
  const collections = new Map<string, { name: string; entries: string[] }>();
  const collectionEntries: { collectionId: string; entryId: string }[] = [];
  const hidden: string[] = [];
  const known: string[] = [];
  const unknown: string[] = [];
  const settings: string[] = [];
  const others = new Map<string, number>();
  const xpKept: { id: string; record: XpRecord }[] = [];
  const xpDays: { id: string; day: XpDay }[] = [];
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
  /** A Mix record that reads as its kind adds its line in words. */
  const mixInto =
    <T>(schema: z.ZodType<T>, line: (id: string, value: T) => string | undefined) =>
    (id: string, value: unknown) => {
      const read = schema.safeParse(value);
      const text = read.success ? line(id, read.data) : undefined;
      if (text === undefined) return false;
      mix.push(text);
      return true;
    };

  const other = (key: string) => {
    const kind = key.split('.')[0] ?? key;
    others.set(kind, (others.get(kind) ?? 0) + 1);
  };
  /** A kind of record counted by its ids, whatever it keeps under them. */
  const countedInto = (ids: string[]) => (id: string) => {
    ids.push(id);
    return true;
  };

  // Each kind of record, by its prefix: what it adds when its value reads as its kind.
  const kinds: readonly (readonly [string, (id: string, value: unknown) => boolean])[] = [
    ['favorites.', instantsInto(favorites)],
    [
      'collections.',
      (id, value) => {
        const read = Collection.safeParse(value).data;
        if (read === undefined) return false;
        collections.set(id, { name: read.name, entries: [] });
        return true;
      },
    ],
    [
      'collectionEntries.',
      (id) => {
        const dot = id.indexOf('.');
        if (dot <= 0) return false;
        collectionEntries.push({ collectionId: id.slice(0, dot), entryId: id.slice(dot + 1) });
        return true;
      },
    ],
    ['hidden.', instantsInto(hidden)],
    [
      'knowledge.',
      (id, value) => {
        const read = Knowledge.safeParse(value).data;
        if (read === undefined) return false;
        (read.mark === 'known' ? known : unknown).push(id);
        return true;
      },
    ],
    [
      'xp.',
      (id, value) => {
        const record = XpRecord.safeParse(value).data;
        if (record === undefined) return false;
        xpKept.push({ id, record });
        return true;
      },
    ],
    [
      'xpDay.',
      (id, value) => {
        const day = XpDay.safeParse(value).data;
        if (day === undefined) return false;
        xpDays.push({ id, day });
        return true;
      },
    ],
    [
      'settings.',
      (id, value) => {
        settings.push(settingText(id, value));
        return true;
      },
    ],
    ['history.', countedInto(history)],
    ['activeDays.', countedInto(activeDays)],
    ['confirmed.', instantsInto(confirmed)],
    ['correctionsWorkedThrough.', countedInto(workedThrough)],
    ['curatedCollections.opened.', countedInto(curatedOpened)],
    ['reviewAnswered.', countedInto(reviewAnswered)],
    [
      'wordOfTheDayArchive.',
      (date, value) => {
        if (typeof value !== 'string' || value.length === 0) return false;
        archive.push({ date, entryId: value });
        return true;
      },
    ],
    [
      'mix.categories.',
      mixInto(
        z.boolean(),
        (id, value) => `Категорія «${categoryName(card?.categories)(id)}»: ${inMix(value)}`,
      ),
    ],
    [
      'mix.correctionCategories.',
      mixInto(
        z.boolean(),
        (id, value) =>
          `Категорія Виправлень «${categoryName(card?.correctionCategories)(id)}»: ${inMix(value)}`,
      ),
    ],
    [
      'mix.kindWeights.',
      mixInto(MixKindWeightSchema, (id, value) => {
        const kind = MIX_KINDS.find((each) => each.id === id);
        return kind === undefined ? undefined : `Вага «${kind.title}»: ${MIX_KIND_WEIGHTS[value]}`;
      }),
    ],
    [
      'game.bestRight.',
      (id, value) => {
        if (typeof value !== 'number') return false;
        bests.push({ id, result: value });
        return true;
      },
    ],
  ];

  /** The Mix records under one key each: the Quick Question and each kind as a whole. */
  const mixOne: Readonly<Record<string, (value: unknown) => string | undefined>> = {
    'mix.quickQuestion': (value) => {
      const read = QuickQuestionEverySchema.safeParse(value).data;
      if (read === undefined) return undefined;
      return `Швидке питання: ${read === 'off' ? 'вимкнено' : `кожна ${String(read)}-та картка`}`;
    },
    ...Object.fromEntries(
      MIX_KINDS.map(({ name, title }) => [
        `mix.${name}`,
        (value: unknown) =>
          typeof value === 'boolean' ? `${title}: ${value ? 'у Міксі' : 'вимкнено'}` : undefined,
      ]),
    ),
  };

  for (const { key, value } of records) {
    // A tombstone is a record deleted, no record of the Account: a folded XP record leaves one.
    if (value === null) continue;
    if (Object.hasOwn(mixOne, key)) {
      const text = mixOne[key]?.(value);
      if (text === undefined) other(key);
      else mix.push(text);
      continue;
    }
    const kind = kinds.find(([prefix]) => idAfter(key, prefix) !== undefined);
    const id = kind === undefined ? undefined : idAfter(key, kind[0]);
    if (kind === undefined || id === undefined || !kind[1](id, value)) other(key);
  }
  for (const { collectionId, entryId } of collectionEntries) {
    const collection = collections.get(collectionId);
    if (collection === undefined) other(`collectionEntries.${collectionId}`);
    else collection.entries.push(entryId);
  }

  const fold = progressOf(xpLogOf(xpDays, xpKept), nameIn(card?.badges));
  const { xp, goal, goalMet, freezes, breaks, badges, marker } = fold;
  const markerId = marker?.id;
  // An Active Day kept from before 1.0 on or before the latest reset counts no more, as in the Core.
  const activeAll = new Set(
    activeDays.filter((date) => marker === undefined || date > marker.date),
  );
  for (const date of fold.active) activeAll.add(date);
  // The app derives the Streak with Streak freezes on, as the UA Edition ships (ADR 0218).
  const streak = deriveStreak({
    activeDays: activeAll,
    frozen: fold.frozen,
    breaks: fold.breakDays,
    today,
    freezes: true,
  });
  const level = card === undefined ? undefined : levelOf(card.levels, xp);
  const progress = [
    `XP: ${String(xp)}`,
    ...(level === undefined ? [] : [`Рівень: ${String(level.level)} · ${level.name}`]),
    ...(goal === undefined ? [] : [`Денна ціль: ${goal === null ? 'Без цілі' : words(goal)}`]),
    ...(goalMet === 0 ? [] : [`Денну ціль виконано: ${String(goalMet)} дн.`]),
    `Серія: ${String(streak.streak)} дн.`,
    `Найкраща серія: ${String(streak.bestStreak)} дн.`,
    `Заморозки залишилось: ${String(streak.freezesHeld)}`,
    `Заморозки використано: ${String(freezes)}`,
    ...breaks,
    ...badges,
  ];
  const solveTimes = [...fold.crosswords.values()].filter(
    (seconds): seconds is number => seconds !== undefined,
  );
  const crossword =
    fold.crosswords.size === 0
      ? []
      : [
          `Розв’язано: ${String(fold.crosswords.size)}`,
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
  return blocks.filter(({ lines }) => lines.length > 0);
}
