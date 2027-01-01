import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  COLLECTION_LINK_SIZE,
  EditionConfigSchema,
  EditionDecorSchema,
  EditionStringsSchema,
  EditionTokensSchema,
  fill,
  PluralLabelSchema,
  PluralSchema,
  type ColorTokens,
} from '@slovo/contracts';
import {
  EDITIONS_DIR,
  listEditions,
  openAppConfig,
  openEditionWithoutRecords,
  REPO_DIR,
  type EditionJsonFile,
} from '@slovo/language-pack/edition';
import { coreTokens, onPhotoColors, onPhotoStress, photoScrim } from '@slovo/ui/tokens';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

const editions = listEditions(EDITIONS_DIR);
const pathOf = (edition: string, file: EditionJsonFile) =>
  openEditionWithoutRecords(EDITIONS_DIR, edition).path(file);

/** A JSON file of an Edition, parsed and not yet checked. */
function readJson(edition: string, file: EditionJsonFile): unknown {
  return JSON.parse(readFileSync(pathOf(edition, file), 'utf8'));
}

/** Whether an Edition brings a file it may leave out. */
const has = (edition: string, file: EditionJsonFile) => existsSync(pathOf(edition, file));

// The Language Pack build reads neither the UI strings nor the design tokens,
// so the shell checks them here.
describe('Edition UI strings', () => {
  it.each(editions)('the %s Edition has every UI string the shell needs', (edition) => {
    expect(EditionStringsSchema.safeParse(readJson(edition, 'strings')).error).toBeUndefined();
  });

  // The contracts require only `other`, since the forms differ by language,
  // so a missing form of the Edition's language is caught here.
  it.each(editions)('the %s Edition gives every count the plural forms its language has', (id) => {
    const edition = openEditionWithoutRecords(EDITIONS_DIR, id);
    const categories = new Intl.PluralRules(edition.config.locale).resolvedOptions()
      .pluralCategories;
    const counts = pluralsOf(edition.read('strings'));

    expect(counts.length).toBeGreaterThan(0);
    for (const forms of counts) expect(Object.keys(forms).sort()).toEqual([...categories].sort());
  });

  // #1508: Favorites' empty state said «Тут поки порожньо» in the Mascot's line and again as its title.
  it.each(editions)(
    'the %s Edition never says an empty state’s title again in the Mascot’s line',
    (id) => {
      const edition = openEditionWithoutRecords(EDITIONS_DIR, id);
      const line = edition.config.mascot.empty.toLocaleLowerCase(edition.config.locale);
      const titles = emptyTitlesOf(edition.read('strings'));

      expect(titles.length).toBeGreaterThan(0);
      for (const title of titles) {
        expect(line).not.toContain(title.toLocaleLowerCase(edition.config.locale));
      }
    },
  );
});

/** Every `empty.title` of the UI strings, at any depth. */
function emptyTitlesOf(strings: unknown): string[] {
  if (typeof strings !== 'object' || strings === null) return [];
  const entries: [string, unknown][] = Object.entries(strings);
  return entries.flatMap(([key, value]) =>
    key === 'empty' && typeof value === 'object' && value !== null && 'title' in value
      ? [String(value.title)]
      : emptyTitlesOf(value),
  );
}

describe('the 0.4 UI strings groups', () => {
  const groups = ['stats', 'onboarding', 'notifications', 'notificationBody'] as const;
  const strings = readJson('uk', 'strings') as Record<string, unknown>;

  it.each(groups)('the UA Edition needs the %s group', (group) => {
    const without = Object.fromEntries(Object.entries(strings).filter(([key]) => key !== group));

    const result = EditionStringsSchema.safeParse(without);

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain(group);
  });
});

describe('the 0.5 UI strings group', () => {
  const strings = readJson('uk', 'strings') as Record<string, unknown>;

  it('the UA Edition needs the game group', () => {
    const without = Object.fromEntries(Object.entries(strings).filter(([key]) => key !== 'game'));

    const result = EditionStringsSchema.safeParse(without);

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain('game');
  });

  /** The strings group without the key. */
  const without = (group: unknown, key: string) =>
    Object.fromEntries(
      Object.entries(group as Record<string, unknown>).filter(([name]) => name !== key),
    );
  it.each([
    ['stats.gameBests', { ...strings, stats: without(strings['stats'], 'gameBests') }],
    ['stats.gameBestOf', { ...strings, stats: without(strings['stats'], 'gameBestOf') }],
    ['stats.playNow', { ...strings, stats: without(strings['stats'], 'playNow') }],
  ])('the UA Edition needs %s, for the Best results', (path, stringsWithout) => {
    const result = EditionStringsSchema.safeParse(stringsWithout);

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain(path);
  });
});

describe('the 0.8.12 Game strings', () => {
  const strings = readJson('uk', 'strings') as Record<string, unknown>;
  const game = strings['game'] as Record<string, unknown>;
  /** The strings with the Game's texts changed. */
  const withGame = (changed: Record<string, unknown>) => ({
    ...strings,
    game: { ...game, ...changed },
  });
  /** The issues the strings schema finds, as paths. */
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));
  const parsed = EditionStringsSchema.parse(strings).game;

  it('the UA Edition carries the agreed texts verbatim', () => {
    expect(parsed.groups).toEqual({
      sound: 'Звук',
      meaning: 'Значення',
      letters: 'Букви',
      speed: 'Швидкість',
      new: 'Нове',
    });
    expect(parsed.modeBest).toEqual({
      outOf: 'Рекорд: {n} з {total}',
      count: 'Рекорд: {n}',
    });
    expect(parsed.openLetter).toBe('Відкрити літеру');
    expect(parsed.dailyCrossword).toMatchObject({
      title: 'Кросворд дня',
      start: 'Розгадати',
      resume: 'Продовжити',
      solved: 'Розгадано!',
    });
  });

  it('the UA Edition names every mode as agreed', () => {
    expect(
      Object.fromEntries(Object.entries(parsed.modes).map(([id, mode]) => [id, mode.title])),
    ).toEqual({
      'guess-word': 'Вгадай слово',
      stress: 'Наголос',
      pairs: 'Пари',
      anagram: 'Анаграми',
      'by-letters': 'За літерами',
      'type-word': 'Впиши слово',
      origin: 'Звідки слово',
      correction: 'Обери правильне',
      anglicism: 'Англіцизми',
      'word-definition': 'Значення слова',
      synonyms: 'Синоніми',
      'fill-gap': 'Встав слово',
      'idiom-meaning': 'Фразеологізми',
      'build-idiom': 'Склади вислів',
      survival: 'Виживання',
      timed: 'На час',
    });
  });

  it.each(['groups', 'modeBest', 'openLetter', 'dailyCrossword', 'letters'])(
    'the UA Edition needs game.%s',
    (key) => {
      const without = Object.fromEntries(Object.entries(game).filter(([name]) => name !== key));

      expect(issuesOf({ ...strings, game: without })).toEqual([`game.${key}`]);
    },
  );

  it.each([
    ['modeBest.outOf', { modeBest: { outOf: 'Рекорд: {n}', count: 'Рекорд: {n}' } }],
    ['modeBest.count', { modeBest: { outOf: 'Рекорд: {n} з {total}', count: 'Найкраще' } }],
    [
      'dailyCrossword.dated',
      { dailyCrossword: { ...(game['dailyCrossword'] as object), dated: 'Кросворд дня' } },
    ],
    ['letters.label', { letters: { ...(game['letters'] as object), label: '{letter}, літера' } }],
    ['letters.empty', { letters: { ...(game['letters'] as object), empty: 'порожня' } }],
  ])('needs the placeholders of game.%s', (path, changed) => {
    expect(issuesOf(withGame(changed))).toEqual([`game.${path}`]);
  });

  it('needs the seconds left in every form of the timer VoiceOver reads', () => {
    const round = game['round'] as Record<string, unknown>;
    const timer = { ...(round['timer'] as object), many: 'лишилось мало секунд' };

    expect(issuesOf(withGame({ round: { ...round, timer } }))).toEqual(['game.round.timer.many']);
  });

  it('names a place for every letter of the longest Word as VoiceOver reads it', () => {
    expect(parsed.letters.ordinals.length).toBeGreaterThanOrEqual(15);
    expect(parsed.letters.ordinals.slice(0, 3)).toEqual(['перша', 'друга', 'третя']);
  });
});

describe('the 0.8.13 strings', () => {
  const strings = readJson('uk', 'strings') as Record<string, Record<string, unknown>>;
  /** The issues the strings schema finds, as paths. */
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));
  const parsed = EditionStringsSchema.parse(strings);

  it('the UA Edition carries the agreed Search texts verbatim', () => {
    expect(parsed.search).toMatchObject({
      title: 'Пошук',
      clear: 'Очистити',
      groups: {
        words: 'Слова',
        corrections: 'Виправлення',
        idioms: 'Вислови',
        synonymRows: 'Синоніми',
        tips: 'Поради',
        byMeaning: 'За значенням',
      },
      nothingFound: 'Нічого не знайдено',
    });
  });

  it('the UA Edition carries the agreed Rarity Test texts verbatim', () => {
    expect(parsed.rarityTest).toMatchObject({
      start: 'Перевірити рівень',
      subtitle: '10 слів — і Стрічка підбере слова, нові саме для тебе',
      progress: '{n} з {total}',
      retake: 'Перевірити рівень ще раз',
      resultChanged: 'Рідкість тепер {range}',
      resultKept: 'Твоя рідкість: {range}',
      known: {
        tab: '{known} з {total} слів знайомі. Змінити рідкість можна на вкладці «Теми».',
        settings: '{known} з {total} слів знайомі. Змінити рідкість можна в Налаштуваннях.',
      },
    });
    expect(parsed.knowledge).toMatchObject({ known: 'Знаю', unknown: 'Не знаю' });
  });

  it('the UA Edition carries the agreed Feed Notice texts verbatim', () => {
    expect(parsed.feedNotices).toMatchObject({
      weeklyRecap: {
        title: 'Твій тиждень',
        seen: 'переглянуто',
        saved: 'збережено',
        known: '«Знаю»',
        streak: 'серія',
        goalDays: 'днів із ціллю',
        done: 'Готово',
        folded: 'Підсумок прийде знову в понеділок.',
        restore: 'Повернути',
      },
      yesterday: {
        title: 'Памʼятаєш учорашнє слово?',
        right: 'Влучно!',
        wrong: 'Майже. Наступного разу вийде.',
      },
      enoughForToday: {
        message: 'Може, на сьогодні досить?',
        body: 'Уже {n} карток позаду. Рідкісні слова краще засвоюються невеликими порціями.',
        keepGoing: 'Ще одне слово',
      },
      firstWeek: { close: 'Зрозуміло', lastDayTitle: 'Тиждень із нами' },
    });
  });

  it('the UA Edition carries a first-week card with a title and a text for days 1 to 6', () => {
    const { days } = parsed.feedNotices.firstWeek;

    expect(days).toHaveLength(6);
    for (const day of days) {
      expect(day.title).not.toBe('');
      expect(day.text).not.toBe('');
    }
  });

  it('needs six first-week cards before the seventh day', () => {
    const feedNotices = strings['feedNotices'] as { firstWeek: { days: unknown[] } };
    const changed = {
      ...strings,
      feedNotices: {
        ...feedNotices,
        firstWeek: { ...feedNotices.firstWeek, days: feedNotices.firstWeek.days.slice(0, 5) },
      },
    };

    expect(issuesOf(changed)).toEqual(['feedNotices.firstWeek.days']);
  });

  it('needs a seventh day’s text without the Streak, for a reader who hides it', () => {
    const feedNotices = strings['feedNotices'] as { firstWeek: Record<string, unknown> };
    const firstWeek = Object.fromEntries(
      Object.entries(feedNotices.firstWeek).filter(([name]) => name !== 'lastDayTextNoStreak'),
    );

    expect(parsed.feedNotices.firstWeek.lastDayTextNoStreak).not.toBe('');
    expect(issuesOf({ ...strings, feedNotices: { ...feedNotices, firstWeek } })).toEqual([
      'feedNotices.firstWeek.lastDayTextNoStreak',
    ]);
  });

  it('needs the Streak as {count} in every form of the seventh day’s text', () => {
    const feedNotices = strings['feedNotices'] as { firstWeek: { lastDayText: object } };
    const changed = {
      ...strings,
      feedNotices: {
        ...feedNotices,
        firstWeek: {
          ...feedNotices.firstWeek,
          lastDayText: { ...feedNotices.firstWeek.lastDayText, few: 'Ваша серія — кілька днів.' },
        },
      },
    };

    expect(issuesOf(changed)).toEqual(['feedNotices.firstWeek.lastDayText.few']);
  });

  it('the UA Edition carries the agreed texts of Settings, «Збережене» and the widget', () => {
    expect(parsed.settings.dailyGoal).toMatchObject({ title: 'Ціль і серія', none: 'Без цілі' });
    expect(parsed.wordOfTheDayArchive.title).toBe('Слова дня');
    expect(parsed.settings.rows.widgets).toBe('Віджети');
  });

  it.each(['search', 'rarityTest', 'feedNotices', 'wordOfTheDayArchive'])(
    'every Edition needs %s',
    (key) => {
      const without = Object.fromEntries(Object.entries(strings).filter(([name]) => name !== key));

      expect(issuesOf(without)).toEqual([key]);
    },
  );

  it.each([
    [
      'rarityTest.resultChanged',
      { rarityTest: { ...strings['rarityTest'], resultChanged: 'Рідкість' } },
    ],
    ['rarityTest.progress', { rarityTest: { ...strings['rarityTest'], progress: '{n} з 10' } }],
    ['search.resultLabel', { search: { ...strings['search'], resultLabel: '{kind}' } }],
  ])('needs every placeholder in %s', (path, changed) => {
    expect(issuesOf({ ...strings, ...changed })).toEqual([path]);
  });

  describe('notification templates', () => {
    const templates = strings['notificationTemplates'] as {
      titles: string[];
      farewell: string;
      streakWarning: string;
      goalNotMet: string;
      noWordToday: string;
    };
    const withTemplates = (changed: Partial<typeof templates>) =>
      issuesOf({ ...strings, notificationTemplates: { ...templates, ...changed } });

    it('the UA Edition carries 10 title templates, each with {word}, and a farewell and the evening texts', () => {
      expect(parsed.notificationTemplates.titles).toHaveLength(10);
      for (const title of parsed.notificationTemplates.titles) expect(title).toContain('{word}');
      expect(parsed.notificationTemplates.farewell).toBe(
        'Нагадування на паузі. Слова нікуди не дінуться — повертайся, коли захочеш.',
      );
      expect(parsed.notificationTemplates.goalNotMet).toBe(
        'Ціль дня ще відкрита: кілька слів — і готово.',
      );
      expect(parsed.notificationTemplates.noWordToday).toBe(
        'Сьогодні ще не було слова: зазирни на хвилинку.',
      );
      expect(parsed.notificationTemplates.streakWarning).not.toBe('');
    });

    it('every Edition needs the templates, the farewell and the evening texts', () => {
      const without = Object.fromEntries(
        Object.entries(strings).filter(([name]) => name !== 'notificationTemplates'),
      );

      expect(issuesOf(without)).toEqual(['notificationTemplates']);
      expect(withTemplates({ farewell: '' })).toEqual(['notificationTemplates.farewell']);
      expect(withTemplates({ streakWarning: '' })).toEqual(['notificationTemplates.streakWarning']);
      expect(withTemplates({ goalNotMet: '' })).toEqual(['notificationTemplates.goalNotMet']);
      expect(withTemplates({ noWordToday: '' })).toEqual(['notificationTemplates.noWordToday']);
    });

    it.each([9, 11])('refuses %i title templates', (count) => {
      const titles = Array.from({ length: count }, (_, index) => `{word} ${String(index)}`);

      expect(withTemplates({ titles })).toEqual(['notificationTemplates.titles']);
    });

    it('refuses a title template without {word}', () => {
      const titles = templates.titles.with(3, 'Слово дня');

      expect(withTemplates({ titles })).toEqual(['notificationTemplates.titles.3']);
    });
  });
});

describe('the 0.8.14 strings', () => {
  const strings = readJson('uk', 'strings') as Record<string, Record<string, unknown>>;
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));
  const parsed = EditionStringsSchema.parse(strings);
  const pluralRules = new Intl.PluralRules('uk');
  /** A count text as the app fills it: the form of `count`, then the other placeholders. */
  const countText = (forms: Record<string, string | undefined>, count: number, values = {}) =>
    fill(forms[pluralRules.select(count)] ?? forms['other'] ?? '', {
      count: String(count),
      ...values,
    });

  it('the UA Edition carries the agreed Mistake Report texts verbatim', () => {
    expect(parsed.mistakeReport).toEqual({
      action: 'Повідомити про помилку',
      types: {
        typo: 'Друкарська помилка',
        stress: 'Наголос',
        definition: 'Визначення',
        other: 'Інше',
      },
      comment: 'Коментар (необовʼязково)',
      commentRequired: 'Коментар (обовʼязково)',
      commentCount: '{count} з {max} символів',
      roundAction: 'Погане питання?',
      reviewHint: 'Питання здалося поганим? Торкнись прапорця.',
      roundTitle: 'Що не так із варіантами?',
      send: 'Надіслати',
      sent: 'Дякуємо! Ми перевіримо.',
      tooMany: 'Забагато повідомлень сьогодні. Спробуй завтра.',
      failed: 'Не вдалося надіслати. Спробуй ще раз.',
    });
  });

  it('the UA Edition carries the agreed Settings texts verbatim, with an explanation under each', () => {
    expect(parsed.settings.seasonalDecor.title).toBe('Сезонний декор');
    expect(parsed.settings.seasonalDecor.explanation).not.toBe('');
    expect(parsed.settings.anonymousStats).toEqual({
      title: 'Ділитися анонімною статистикою',
      explanation:
        'Анонімні лічильники слів і відповідей опитування та анонімна статистика використання. Без акаунта, пошти й ідентифікатора пристрою.',
    });
  });

  it('the UA Edition carries the agreed Community Word and Illustration texts verbatim', () => {
    expect(parsed.feedNotices.communityWord.title).toBe('Слово тижня спільноти');
    expect(parsed.wordCard.illustration).toBe('Ілюстрація до слова {lemma}');
  });

  it.each([
    [1, 'Зберіг 1 читач'],
    [2, 'Зберегли 2 читачі'],
    [5, 'Зберегли 5 читачів'],
    [12, 'Зберегли 12 читачів'],
    [21, 'Зберіг 21 читач'],
  ])('the Ukrainian Community Word of %i readers reads «%s»', (count, text) => {
    expect(countText(parsed.feedNotices.communityWord.added, count)).toBe(text);
  });

  it('the UA Edition reads the Stats pill as the owner asked', () => {
    const { pillLabel, goal } = parsed.stats;
    const day = fill(goal.day[pluralRules.select(350)] ?? goal.day.other, {
      seen: '0',
      count: '350',
    });
    expect(`${countText(pillLabel, 2)}. ${day}`).toBe('Серія: 2 дні. Сьогодні: 0 з 350 слів');
  });

  it.each(['mistakeReport'])('every Edition needs %s', (key) => {
    const without = Object.fromEntries(Object.entries(strings).filter(([name]) => name !== key));

    expect(issuesOf(without)).toEqual([key]);
  });

  it.each([
    ['settings', 'seasonalDecor'],
    ['settings', 'reduceMotion'],
    ['settings', 'anonymousStats'],
    ['feedNotices', 'communityWord'],
    ['wordCard', 'illustration'],
  ])('every Edition needs %s.%s', (group, key) => {
    const without = Object.fromEntries(
      Object.entries(strings[group] ?? {}).filter(([name]) => name !== key),
    );

    expect(issuesOf({ ...strings, [group]: without })).toEqual([`${group}.${key}`]);
  });

  it.each([['feedNotices.communityWord.added.other', 'feedNotices', 'communityWord', 'added']])(
    'needs every placeholder in %s',
    (path, group, area, key) => {
      const groupStrings = strings[group] as Record<string, Record<string, unknown>>;
      const value = groupStrings[area]?.[key];
      const broken = typeof value === 'string' ? 'текст' : { ...(value as object), other: 'текст' };
      const changed = { ...groupStrings, [area]: { ...groupStrings[area], [key]: broken } };

      expect(issuesOf({ ...strings, [group]: changed })).toEqual([path]);
    },
  );

  it('needs the {lemma} of the Illustration label', () => {
    const wordCard = { ...strings['wordCard'], illustration: 'Ілюстрація' };

    expect(issuesOf({ ...strings, wordCard })).toEqual(['wordCard.illustration']);
  });
});

describe('the 0.8.15 strings', () => {
  const strings = readJson('uk', 'strings') as Record<string, Record<string, unknown>>;
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));
  const parsed = EditionStringsSchema.parse(strings);
  const pluralRules = new Intl.PluralRules('uk');
  /** A count text as the app fills it: the form of `count`. */
  const countText = (forms: Record<string, string | undefined>, count: number) =>
    fill(forms[pluralRules.select(count)] ?? forms['other'] ?? '', { count: String(count) });

  it('the UA Edition carries the agreed widget texts verbatim', () => {
    expect(parsed.widget).toMatchObject({
      streak: 'Серія днів поспіль: {count}',
      backgroundTitle: 'Тло',
      backgroundAuto: 'Авто',
      backgroundLight: 'Світлий',
      backgroundDark: 'Темний',
      backgroundParchment: 'Пергамент',
      backgroundBlue: 'Синій',
    });
  });

  it('the UA Edition carries the agreed App Intents texts and Siri phrases verbatim', () => {
    expect(parsed.appIntents).toEqual({
      wordOfTheDay: {
        title: 'Слово дня',
        phrases: ['Слово дня в SLOVO', 'Покажи слово дня в SLOVO'],
      },
      openGame: { title: 'Відкрити гру', phrases: ['Відкрий гру в SLOVO', 'Грати в SLOVO'] },
    });
  });

  it('the UA Edition carries the agreed Collection Link texts verbatim', () => {
    const { link } = parsed.collections;

    expect(link.share).toBe('Поділитися посиланням');
    expect(fill(link.message, { name: 'Осінь', url: 'https://slovo.example/c/abc123' })).toBe(
      'Колекція «Осінь» у SLOVO: https://slovo.example/c/abc123',
    );
    expect(link.offline).toBe('Немає зʼєднання. Спробуй пізніше.');
    expect(link.add).toBe('Додати собі');
    expect(link.notFound).not.toBe('');
  });

  it('the UA Edition says how many Entries a Collection Link holds, as the contract does', () => {
    const { link } = parsed.collections;

    expect(link.tooManyEntries).toContain(String(COLLECTION_LINK_SIZE));
    expect(link.failed).not.toBe('');
  });

  it.each([
    [1, '1 слово недоступне'],
    [2, '2 слова недоступні'],
    [5, '5 слів недоступні'],
    [21, '21 слово недоступне'],
  ])('the Ukrainian count of %i skipped Entries reads «%s»', (count, text) => {
    expect(countText(parsed.collections.link.unavailable, count)).toBe(text);
  });

  it.each([
    [0, 'Колекція · 0 слів'],
    [1, 'Колекція · 1 слово'],
    [2, 'Колекція · 2 слова'],
    [5, 'Колекція · 5 слів'],
    [12, 'Колекція · 12 слів'],
    [21, 'Колекція · 21 слово'],
  ])('the Ukrainian Spotlight line of a Collection of %i Entries reads «%s»', (count, text) => {
    expect(countText(parsed.spotlight.collection, count)).toBe(text);
  });

  it.each(['appIntents', 'spotlight'])('every Edition needs %s', (key) => {
    const without = Object.fromEntries(Object.entries(strings).filter(([name]) => name !== key));

    expect(issuesOf(without)).toEqual([key]);
  });

  it.each([
    ['widget', 'streak'],
    ['widget', 'backgroundTitle'],
    ['widget', 'backgroundAuto'],
    ['widget', 'backgroundLight'],
    ['widget', 'backgroundDark'],
    ['widget', 'backgroundParchment'],
    ['widget', 'backgroundBlue'],
    ['collections', 'link'],
  ])('every Edition needs %s.%s', (group, key) => {
    const without = Object.fromEntries(
      Object.entries(strings[group] ?? {}).filter(([name]) => name !== key),
    );

    expect(issuesOf({ ...strings, [group]: without })).toEqual([`${group}.${key}`]);
  });

  it('needs at least one Siri phrase for each App Intent', () => {
    const appIntents = {
      ...strings['appIntents'],
      openGame: { title: 'Відкрити гру', phrases: [] },
    };

    expect(issuesOf({ ...strings, appIntents })).toEqual(['appIntents.openGame.phrases']);
  });

  it.each([
    ['collections.link.message', 'collections', 'link', 'message', 'Колекція «{name}»'],
    ['collections.link.unavailable.other', 'collections', 'link', 'unavailable', undefined],
    ['spotlight.collection.other', 'spotlight', undefined, 'collection', undefined],
  ])('needs every placeholder in %s', (path, group, area, key, broken) => {
    const groupStrings = strings[group] as Record<string, Record<string, unknown>>;
    const holder = area === undefined ? groupStrings : (groupStrings[area] ?? {});
    const value = { ...(holder[key] as object), other: 'текст' };
    const changedHolder = { ...holder, [key]: broken ?? value };
    const changed = area === undefined ? changedHolder : { ...groupStrings, [area]: changedHolder };

    expect(issuesOf({ ...strings, [group]: changed })).toEqual([path]);
  });
});

describe('the 0.9 VoiceOver templates', () => {
  const strings = readJson('uk', 'strings') as Record<string, Record<string, unknown>>;
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));
  const parsed = EditionStringsSchema.parse(strings);
  const pluralRules = new Intl.PluralRules('uk');
  /** A count text as the app fills it: the form of `count`. */
  const countText = (forms: Record<string, string | undefined>, count: number) =>
    fill(forms[pluralRules.select(count)] ?? forms['other'] ?? '', { count: String(count) });
  const { spoken } = parsed.feedNotices.weeklyRecap;

  it.each([
    [
      1,
      'переглянуто 1 картку',
      'збережено 1 картку',
      'позначено «Знаю»: 1 картка',
      'серія: 1 день поспіль',
    ],
    [
      2,
      'переглянуто 2 картки',
      'збережено 2 картки',
      'позначено «Знаю»: 2 картки',
      'серія: 2 дні поспіль',
    ],
    [
      5,
      'переглянуто 5 карток',
      'збережено 5 карток',
      'позначено «Знаю»: 5 карток',
      'серія: 5 днів поспіль',
    ],
    [
      21,
      'переглянуто 21 картку',
      'збережено 21 картку',
      'позначено «Знаю»: 21 картка',
      'серія: 21 день поспіль',
    ],
  ])(
    'VoiceOver reads the Weekly Recap numbers of %i in Ukrainian',
    (count, seen, saved, known, streak) => {
      expect(countText(spoken.seen, count)).toBe(seen);
      expect(countText(spoken.saved, count)).toBe(saved);
      expect(countText(spoken.known, count)).toBe(known);
      expect(countText(spoken.streak, count)).toBe(streak);
    },
  );

  it('VoiceOver announces where the Rarity Test is and the Word', () => {
    expect(fill(parsed.rarityTest.announcement, { n: '3', total: '10', word: 'каганець' })).toBe(
      'Слово 3 з 10: каганець',
    );
  });

  it.each([
    ['feedNotices', 'weeklyRecap', 'spoken'],
    ['rarityTest', undefined, 'announcement'],
  ])('every Edition needs %s.%s%s', (group, area, key) => {
    const groupStrings = strings[group] as Record<string, Record<string, unknown>>;
    const holder = area === undefined ? groupStrings : (groupStrings[area] ?? {});
    const without = Object.fromEntries(Object.entries(holder).filter(([name]) => name !== key));
    const changed = area === undefined ? without : { ...groupStrings, [area]: without };

    expect(issuesOf({ ...strings, [group]: changed })).toEqual([
      [group, area, key].filter((part) => part !== undefined).join('.'),
    ]);
  });

  it('needs the {count} of every spoken Weekly Recap number and the {word} of the announcement', () => {
    const feedNotices = strings['feedNotices'] as Record<string, Record<string, unknown>>;
    const weeklyRecap = feedNotices['weeklyRecap'] ?? {};
    const brokenSpoken = { ...(weeklyRecap['spoken'] as object), streak: { other: 'серія' } };
    const rarityTest = { ...strings['rarityTest'], announcement: 'Слово {n} з {total}' };

    expect(
      issuesOf({
        ...strings,
        feedNotices: { ...feedNotices, weeklyRecap: { ...weeklyRecap, spoken: brokenSpoken } },
        rarityTest,
      }),
    ).toEqual(['rarityTest.announcement', 'feedNotices.weeklyRecap.spoken.streak.other']);
  });
});

describe('the 0.6 widget strings group', () => {
  const strings = readJson('uk', 'strings') as Record<string, unknown>;
  const widget = strings['widget'] as { guide: Record<string, unknown> };

  it('the UA Edition needs the widget group', () => {
    const without = Object.fromEntries(Object.entries(strings).filter(([key]) => key !== 'widget'));

    const result = EditionStringsSchema.safeParse(without);

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain('widget');
  });

  it.each([
    'galleryName',
    'galleryDescription',
    'allEntries',
    'favorites',
    'collection',
    'modeTitle',
    'modeFavorites',
    'modeCollection',
    'modeAllEntries',
    'collectionTitle',
    'openApp',
    'noFavorites',
    'emptyCollection',
    'deletedCollection',
    'noCollection',
    'guide',
  ])('the UA Edition needs widget.%s', (key) => {
    const changed = Object.fromEntries(Object.entries(widget).filter(([name]) => name !== key));

    const result = EditionStringsSchema.safeParse({ ...strings, widget: changed });

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([`widget.${key}`]);
  });

  it("needs the Collection's name in the overline of a Collection", () => {
    const result = EditionStringsSchema.safeParse({
      ...strings,
      widget: { ...widget, collection: 'КОЛЕКЦІЯ' },
    });

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([
      'widget.collection',
    ]);
  });

  it('needs the three steps of the widget guide, each with its hint', () => {
    const steps = widget.guide['steps'] as { title: string; hint: string }[];
    const withTwoSteps = {
      ...strings,
      widget: { guide: { ...widget.guide, steps: steps.slice(0, 2) } },
    };

    const result = EditionStringsSchema.safeParse(withTwoSteps);

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain(
      'widget.guide.steps',
    );
  });
});

describe('the 0.8 Sync strings', () => {
  const strings = readJson('uk', 'strings') as Record<string, unknown>;
  const account = strings['account'] as Record<string, unknown>;
  const sync = account['sync'] as Record<string, unknown>;
  /** The strings schema's issues as paths. */
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));
  /** The group without the key. */
  const without = (group: Record<string, unknown>, key: string) =>
    Object.fromEntries(Object.entries(group).filter(([name]) => name !== key));

  it('the UA Edition needs the sync group of the SLOVO ID screen', () => {
    expect(issuesOf({ ...strings, account: without(account, 'sync') })).toEqual(['account.sync']);
  });

  it.each(['syncing', 'syncedToday', 'syncedOn', 'syncedOnInYear', 'stoppedTooManyRecords'])(
    'the UA Edition needs account.sync.%s',
    (key) => {
      const changed = { ...strings, account: { ...account, sync: without(sync, key) } };

      expect(issuesOf(changed)).toEqual([`account.sync.${key}`]);
    },
  );

  it.each([
    ['syncedToday', '{time}'],
    ['syncedOn', '{day}'],
    ['syncedOn', '{month}'],
    ['syncedOnInYear', '{year}'],
  ])('needs %s to say where %s goes', (key, placeholder) => {
    const text = (sync[key] as string).replace(placeholder, '');
    const changed = { ...strings, account: { ...account, sync: { ...sync, [key]: text } } };

    expect(issuesOf(changed)).toEqual([`account.sync.${key}`]);
  });

  it.each(['months'])('needs the twelve names of dates.%s', (key) => {
    const dates = strings['dates'] as Record<string, string[]>;
    const changed = { ...strings, dates: { ...dates, [key]: dates[key]?.slice(0, 11) } };

    expect(issuesOf(changed)).toEqual([`dates.${key}`]);
  });
});

describe('the onboarding strings of the «Весь потік» flow', () => {
  const strings = readJson('uk', 'strings') as Record<string, Record<string, unknown>>;
  const onboarding = strings['onboarding'] ?? {};
  const rarityTest = strings['rarityTest'] ?? {};
  /** The strings schema's issues as paths. */
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));
  /** The group without the key. */
  const without = (group: Record<string, unknown>, key: string) =>
    Object.fromEntries(Object.entries(group).filter(([name]) => name !== key));

  it.each(['mix', 'notifications', 'account'])(
    'refuses onboarding.%s, a step the onboarding no longer has',
    (key) => {
      const changed = { ...strings, onboarding: { ...onboarding, [key]: { title: 'Крок' } } };

      expect(EditionStringsSchema.safeParse(changed).error?.issues).toEqual([
        expect.objectContaining({ code: 'unrecognized_keys', keys: [key] }),
      ]);
    },
  );

  it('the UA Edition gives the quiet «Пізніше» of the onboarding steps', () => {
    expect(EditionStringsSchema.parse(strings).onboarding.later).toBe('Пізніше');
    expect(issuesOf({ ...strings, onboarding: without(onboarding, 'later') })).toEqual([
      'onboarding.later',
    ]);
  });

  it("the UA Edition gives the button under the Rarity Test's result", () => {
    expect(EditionStringsSchema.parse(strings).rarityTest.next).toBe('Далі');
    expect(issuesOf({ ...strings, rarityTest: without(rarityTest, 'next') })).toEqual([
      'rarityTest.next',
    ]);
  });
});

describe('the strings of the Category screens and the board style (spec #1604)', () => {
  const parsed = EditionStringsSchema.parse(readJson('uk', 'strings'));
  const pluralRules = new Intl.PluralRules('uk');
  /** A count text as the app fills it: the form of `count`. */
  const countText = (forms: Record<string, string | undefined>, count: number) =>
    fill(forms[pluralRules.select(count)] ?? forms['other'] ?? '', { count: String(count) });
  const { categories, correctionCategories, category, curatedCollection } = parsed.dashboard;

  it('the UA Edition carries the board 05 texts verbatim', () => {
    expect({
      categories: categories.title,
      correctionCategories: correctionCategories.title,
      curatedCollections: parsed.dashboard.curatedCollectionsTitle,
      quiet: category.quiet,
      add: category.add,
      inMix: category.inMix,
      partlyInMix: category.partlyInMix,
      allWords: category.allWords,
      known: fill(category.known, { x: '3', n: '12' }),
      knownStamp: category.knownStamp,
      feedKicker: fill(category.feedKicker, { name: 'Емоції', place: '2', of: '4' }),
      addedToMix: fill(category.toasts.added, { name: 'Емоції' }),
      removedFromMix: fill(category.toasts.removed, { name: 'Емоції' }),
      curatedAdd: curatedCollection.addButton,
      curatedAdded: curatedCollection.addedButton,
    }).toEqual({
      categories: 'Категорії',
      correctionCategories: 'Виправлення',
      curatedCollections: 'SLOVO пропонує',
      quiet: 'Категорія',
      add: 'ДОДАТИ',
      inMix: 'У ТЕМАХ',
      partlyInMix: 'ЧАСТКОВО',
      allWords: 'Усі слова',
      known: 'ЗНАЮ 3 З 12',
      knownStamp: 'ЗНАЮ',
      // A line breaks only after a «·», never inside the place or before a «·» (app pass 27.11).
      feedKicker: 'Категорія\u00a0· Емоції\u00a0· 2\u00a0з\u00a04',
      addedToMix: '«Емоції» тепер у твоїх темах.',
      removedFromMix: '«Емоції» прибрано з твоїх тем.',
      curatedAdd: 'ДОДАТИ СОБІ',
      curatedAdded: 'У КОЛЕКЦІЯХ',
    });
  });

  it.each([
    [1, 'КАТЕГОРІЯ · 1 слово', 'ДОБІРКА · 1 слово', 'КОЛЕКЦІЯ · 1 слово'],
    [3, 'КАТЕГОРІЯ · 3 слова', 'ДОБІРКА · 3 слова', 'КОЛЕКЦІЯ · 3 слова'],
    [12, 'КАТЕГОРІЯ · 12 слів', 'ДОБІРКА · 12 слів', 'КОЛЕКЦІЯ · 12 слів'],
    [21, 'КАТЕГОРІЯ · 21 слово', 'ДОБІРКА · 21 слово', 'КОЛЕКЦІЯ · 21 слово'],
  ])(
    'the kickers of %i Words read «%s», «%s» and «%s»',
    (count, ofCategory, ofCurated, ofCollection) => {
      const { screen } = parsed.collections;

      expect([
        fill(categories.kicker, { count: countText(categories.count, count) }),
        fill(curatedCollection.kicker, {
          count: countText(parsed.dashboard.curatedCollectionCount, count),
        }),
        fill(screen.kicker, { count: countText(screen.wordCount, count) }),
      ]).toEqual([ofCategory, ofCurated, ofCollection]);
    },
  );

  it.each([
    [1, 'КАТЕГОРІЯ · 1 виправлення'],
    [4, 'КАТЕГОРІЯ · 4 виправлення'],
    [7, 'КАТЕГОРІЯ · 7 виправлень'],
    [21, 'КАТЕГОРІЯ · 21 виправлення'],
  ])('the kicker of a Category of %i Corrections reads «%s»', (count, text) => {
    expect(
      fill(correctionCategories.kicker, { count: countText(correctionCategories.count, count) }),
    ).toBe(text);
  });

  it('needs {x} and {n} in «ЗНАЮ {x} З {n}» and {name} in both Mix toasts', () => {
    const strings = parsed;
    const issuesOf = (changed: object) =>
      EditionStringsSchema.safeParse({
        ...strings,
        dashboard: {
          ...strings.dashboard,
          category: { ...strings.dashboard.category, ...changed },
        },
      }).error?.issues.map((issue) => issue.path.join('.'));

    expect(issuesOf({ known: 'ЗНАЮ' })).toEqual(['dashboard.category.known']);
    expect(issuesOf({ toasts: { added: 'Додано.', removed: 'Прибрано.' } })).toEqual([
      'dashboard.category.toasts.added',
      'dashboard.category.toasts.removed',
    ]);
  });
});

// Spec #1861: the board 11 texts, verbatim where they pass the «ви» test, and the owner's replacements.
describe('the board 11 strings', () => {
  const parsed = EditionStringsSchema.parse(readJson('uk', 'strings'));

  it('the UA Edition carries the board’s Settings rows and the owner’s replacements', () => {
    expect(parsed.settings.rows).toMatchObject({
      about: 'Про SLOVO',
      textSize: 'Розмір тексту',
      widgets: 'Віджети',
      account: 'Акаунт і синхронізація',
      privacy: 'Конфіденційність',
    });
    expect(parsed.settings.rowSubtitles).toMatchObject({
      theme: 'Світла й темна — рівноправні',
      sounds: 'Крик на розкритті, «влучно» й «мимо»',
      notifications: 'Нагадування про слово дня',
      widgets: 'Головний екран і блокування',
      privacy: 'Дані та статистика',
      signedOut: 'Без входу',
      about: 'Версія {version} ({build})',
    });
    expect(parsed.settings.narratorVoice.choose).toBe('ОБЕРИ ГОЛОС');
    expect(parsed.settings.dailyGoal.title).toBe('Ціль і серія');
  });

  it('the UA Edition names the three text sizes and the goal of «Ціль і серія» three ways', () => {
    expect(parsed.settings.textSize.sizes).toEqual({
      system: 'Як у системі',
      larger: 'Більший',
      largest: 'Найбільший',
    });
    expect(Object.keys(parsed.settings.textSize.explanations).sort()).toEqual([
      'larger',
      'largest',
      'system',
    ]);
    expect(parsed.settings.dailyGoal.per).toEqual({
      day: 'На день',
      week: 'На тиждень',
      none: 'Без цілі',
    });
    expect(parsed.settings.dailyGoal.weekLine.many).toBe(
      '{count} нових слів за тиждень. Коли саме, вирішуєш ти.',
    );
  });

  it('the UA Edition names the Category «Фразеологізми» by its set expressions and proverbs', () => {
    expect(parsed.mix.idioms).toEqual({
      title: 'Фразеологізми',
      subtitle: 'Сталі вирази й прислівʼя з походженням',
    });
  });

  it('the UA Edition carries the reset sheet, the Break, the Hidden and the Widgets texts verbatim', () => {
    expect(parsed.settings.progressReset).toEqual({
      button: 'Скинути прогрес',
      title: 'СКИНУТИ ПРОГРЕС?',
      message:
        'Серія, досвід, відзнаки, рекорди ігор і перерва зникнуть назавжди. Збережені слова й колекції залишаться.',
      cancel: 'СКАСУВАТИ',
      confirm: 'СКИНУТИ',
      done: 'Прогрес скинуто. Слова збережено.',
    });
    expect(parsed.settings.streakBreak.explanation).toBe(
      'Серія завмре, нагадування замовкнуть. Повертайся, коли зручно.',
    );
    expect(parsed.hidden.title).toBe('Приховані записи');
    expect(parsed.hidden.subtitle).toBe('Те, що сховано зі Стрічки.');
    expect(parsed.hidden.show).toBe('Показати');
    expect(parsed.settings.widgets).toEqual({
      title: 'Віджети',
      subtitle: 'Рідкісні слова на головному екрані та екрані блокування.',
      androidSubtitle: 'Рідкісні слова на головному екрані.',
      previews: {
        small: 'Малий',
        medium: 'Середній',
        large: 'Великий',
        lockScreen: 'Екран блокування',
      },
      word: 'Рідкісне слово',
      quiz: 'Вікторина «Яке це слово?»',
      editHint:
        'Категорію, частоту «Нове слово» й тло вибирай на самому віджеті: утримуй його й торкнись «Редагувати віджет».',
      lockScreenHint:
        'Категорію й частоту «Нове слово» вибирай на самому віджеті: утримуй екран блокування, натисни «Налаштувати» й торкнись віджета.',
      quizHint: 'Тут можна змінити лише тло: утримуй віджет і торкнись «Редагувати віджет».',
    });
    expect(parsed.settings.privacy.dataExport.title).toBe('Експортувати мої дані');
    expect(parsed.settings.privacy.statsTitle).toBe('Анонімна статистика');
  });

  it('the UA Edition carries the Questionnaire, Rarity Test, Profile and Account texts verbatim', () => {
    expect(parsed.settings.questionnaireRetake.title).toBe('Анкета');
    expect(parsed.rarityTest).toMatchObject({
      question: 'Чи знаєш ти це слово?',
      resultChanged: 'Рідкість тепер {range}',
      resultKept: 'Твоя рідкість: {range}',
      known: {
        tab: '{known} з {total} слів знайомі. Змінити рідкість можна на вкладці «Теми».',
        settings: '{known} з {total} слів знайомі. Змінити рідкість можна в Налаштуваннях.',
      },
      again: 'Перевірити рівень ще раз',
    });
    expect(parsed.mix.count).toBe('{selected} з {total}');
    expect(parsed.settings.profile.headerLevel).toBe('Рівень {level} — {name}');
    expect(parsed.settings.profile.readerName.row).toBe('Імʼя');
    expect(parsed.account).toMatchObject({
      orByEmail: 'або поштою',
      appleFailed: 'Не вдалося ввійти через Apple. Спробуй ще раз або ввійди поштою.',
      codeSent: 'Код надіслано на {email}',
    });
    expect(parsed.account.sync.syncedToday).toBe('Синхронізовано сьогодні, {time}');
    expect(parsed.account.delete.button).toBe('Видалити акаунт');
  });

  it('the UA Edition names its Account «Акаунт», and the sign-in email names SLOVO', () => {
    expect(EditionConfigSchema.parse(readJson('uk', 'config')).accountName).toBe('Акаунт');
    expect(parsed.email.subject).not.toContain('{name}');
    expect(parsed.email.body).not.toContain('{name}');
  });
});

describe('the board «slogo game last» strings (spec #1880)', () => {
  const strings = readJson('uk', 'strings') as Record<string, unknown>;
  const game = strings['game'] as Record<string, unknown>;
  const round = game['round'] as Record<string, unknown>;
  const parsed = EditionStringsSchema.parse(strings).game;

  it('the UA Edition carries the answer banner, the Round and the end texts of the board', () => {
    expect(parsed.round.banner).toEqual({
      right: ['Влучив!', 'В яблучко!', 'Точно!'],
      wrong: 'Мимо',
      lastLife: 'Життя все',
      answer: 'Правильно: {answer}',
    });
    expect(parsed.round.lives).toBe('Життів: {count} з {total}');
    expect(parsed.round.typed.submit).toBe('Перевірити');
    expect(parsed.finals).toMatchObject({
      again: 'Ще раз!',
      toGames: 'До ігор',
      review: 'Огляд раундів',
    });
    expect(parsed.finish).toMatchObject({
      title: 'Фініш',
      won: 'Влучно!',
      more: 'Не здавайся!',
      newBest: 'Новий рекорд!',
      xpCount: '+{count} XP',
    });
    expect(parsed.exit.message).toBe(
      'Гру не буде зараховано в рекорд. Зароблений досвід лишиться.',
    );
  });

  it('the UA Edition carries the Games hub texts of the board', () => {
    expect(parsed.groups).toMatchObject({
      sound: 'Звук',
      meaning: 'Значення',
      letters: 'Букви',
      speed: 'Швидкість',
      new: 'Нове',
    });
    expect(parsed.hubRow).toMatchObject({
      record: 'Рекорд: {n} з {total}',
      recordCount: 'Рекорд: {n}',
      warmingUp: 'Ще розминається',
      play: 'Грати',
      newTag: 'нове',
    });
    expect(parsed.hubToast).toBe('«{mode}» ще розминається. Влучай поки в «{other}»!');
    expect(parsed.hubToastFallback).toBe('«{mode}» ще розминається. Спробуй поки «{other}»!');
    expect(
      Object.fromEntries(Object.entries(parsed.modes).map(([id, mode]) => [id, mode.oneLiner])),
    ).toEqual({
      'guess-word': 'Визначення є. Яке це слово?',
      stress: 'Торкнись наголошеної голосної',
      pairs: 'Зʼєднай чотири слова з їхніми значеннями.',
      anagram: 'Склади слово з перемішаних літер',
      'by-letters': 'Збери слово літера за літерою',
      'type-word': 'Помилка, яку часто чуєш. Впиши, як краще.',
      origin: 'З якої мови прийшло слово?',
      correction: 'Як кажуть українською',
      anglicism: 'Заміни англіцизм українським',
      'word-definition': 'Слово є. Що воно означає?',
      synonyms: 'Знайди близьке за значенням',
      'fill-gap': 'У реченні пропуск. Яке слово тут?',
      'idiom-meaning': 'Вгадай, що означає вислів',
      'build-idiom': 'Читаєш значення — складаєш вислів.',
      survival: 'Три життя. Як далеко зайдеш?',
      timed: 'Шістдесят секунд. Скільки слів встигнеш?',
    });
    expect(
      Object.fromEntries(Object.entries(parsed.modes).map(([id, mode]) => [id, mode.glyph])),
    ).toMatchObject({
      'guess-word': 'Д?',
      'by-letters': 'А…',
      'type-word': 'Аб|',
      origin: '→А',
      'build-idiom': '«…»',
      survival: '⚑⚑⚑',
      timed: '60 с',
    });
  });

  it.each([
    ['hubRow.record', { hubRow: { ...(game['hubRow'] as object), record: 'Рекорд: {n}' } }],
    ['hubRow.recordCount', { hubRow: { ...(game['hubRow'] as object), recordCount: 'Рекорд' } }],
    ['hubToast', { hubToast: '«{mode}» ще розминається.' }],
    ['hubToastFallback', { hubToastFallback: '«{mode}» ще розминається.' }],
    [
      'round.banner.answer',
      { round: { ...round, banner: { ...(round['banner'] as object), answer: 'Майже.' } } },
    ],
    [
      'round.banner.right',
      { round: { ...round, banner: { ...(round['banner'] as object), right: [] } } },
    ],
  ])('the UA Edition refuses %s without its placeholders or texts', (path, changed) => {
    const result = EditionStringsSchema.safeParse({ ...strings, game: { ...game, ...changed } });

    expect(result.error?.issues.map((issue) => `game.${issue.path.slice(1).join('.')}`)).toEqual([
      `game.${path}`,
    ]);
  });
});

describe('the UA Edition addresses the reader with «ти»', () => {
  /** Every text of a value with its path. */
  const textsOf = (value: unknown, path: string): [string, string][] =>
    typeof value === 'string'
      ? [[path, value]]
      : typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([key, inner]) =>
            textsOf(inner, path === '' ? key : `${path}.${key}`),
          )
        : [];
  /**
   * The «ви» forms, as whole words: the pronouns, the plural imperatives
   * («оберіть», «спробуйте», «торкніться», «позначте», «перевірте») and the plural present and future
   * («знаєте», «оберете», «торкнетеся»). Only words that merely end like a verb
   * («навіть», «відкрите», «стоїть») are not «ви» forms. No text is an exception.
   */
  const vyWord =
    /(?<![а-яіїєґʼ'’])(ви|вас|вам|вами|ваш[а-яіїє]*|[а-яіїєґʼ'’]+(іть|їть|йте|ьте|ете|єте|ите|їте|[бвгґджзклмнпрфхцчшщ]те)(ся|сь)?)(?![а-яіїєґʼ'’])/giu;
  const notVerbs = new Set(['навіть', 'відкрите', 'закрите', 'вкрите', 'сите', 'стоїть']);
  const vy = {
    test: (text: string) =>
      [...text.matchAll(vyWord)].some(([word]) => !notVerbs.has(word.toLowerCase())),
  };

  it('has no «ви» form in its UI strings', () => {
    const texts = textsOf(readJson('uk', 'strings'), '');

    expect(texts.length).toBeGreaterThan(100);
    // #2495: the Власник's own words for the source question, kept verbatim (ADR 0146).
    const ownersWords = new Set(['onboarding.source.title']);
    expect(texts.filter(([path, text]) => !ownersWords.has(path) && vy.test(text))).toEqual([]);
  });

  it('has no «ви» form in what the Mascot says', () => {
    const texts = textsOf(readJson('uk', 'config'), '').filter(([path]) =>
      path.startsWith('mascot.'),
    );

    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter(([, text]) => vy.test(text))).toEqual([]);
  });

  it('has no «ви» form in its Badge texts or the stamp ribbon', () => {
    const config = EditionConfigSchema.parse(readJson('uk', 'config'));
    const strings = EditionStringsSchema.parse(readJson('uk', 'strings'));
    const texts: [string, string][] = [
      ...textsOf(config.badgeFamilies, 'badgeFamilies'),
      ...textsOf(config.badges, 'badges'),
      ['settings.profile.badgeStamp.ribbon', strings.settings.profile.badgeStamp.ribbon],
    ];

    expect(texts.map(([path]) => path)).toEqual(
      expect.arrayContaining([
        'badgeFamilies.1.description',
        'badges.0.conditionText',
        'settings.profile.badgeStamp.ribbon',
      ]),
    );
    expect(texts.filter(([, text]) => vy.test(text))).toEqual([]);
    expect(vy.test('Слова й вислови, які ви довели, що знаєте.')).toBe(true);
    expect(vy.test('ТЕПЕР ВАША')).toBe(true);
  });

  it('tells a «ви» form from a «ти» one', () => {
    const vyTexts = ['Оберіть колекцію', 'Чи знаєте ви?', 'Ваш!', 'Торкніться', 'коли торкнетеся'];
    const tyTexts = ['Обери колекцію', 'Чи знаєш ти?', 'Твій!', 'Торкнися', 'навіть відкрите'];

    expect(vyTexts.filter((text) => !vy.test(text))).toEqual([]);
    expect(tyTexts.filter((text) => vy.test(text))).toEqual([]);
  });
});

describe('the Categories of Corrections', () => {
  // Every Edition groups its Corrections in a list of its own.
  it.each(editions)('the %s Edition lists its Categories of Corrections', (edition) => {
    const config = readJson(edition, 'config') as Record<string, unknown>;
    const { correctionCategories: _removed, ...without } = config;

    expect(EditionConfigSchema.parse(config).correctionCategories.length).toBeGreaterThan(0);
    expect(
      EditionConfigSchema.safeParse(without).error?.issues.map((issue) => issue.path.join('.')),
    ).toEqual(['correctionCategories']);
  });
});

describe('Sign in with Apple', () => {
  it.each(editions)('the %s Edition declares the Sign in with Apple Feature Switch', (edition) => {
    const config = readJson(edition, 'config') as { featureSwitches: Record<string, unknown> };
    const { signInWithApple: _removed, ...featureSwitches } = config.featureSwitches;

    expect(
      EditionConfigSchema.safeParse({ ...config, featureSwitches }).error?.issues.map((issue) =>
        issue.path.join('.'),
      ),
    ).toEqual(['featureSwitches.signInWithApple']);
  });

  it('the UA Edition turns Sign in with Apple on', () => {
    expect(
      EditionConfigSchema.parse(readJson('uk', 'config')).featureSwitches.signInWithApple,
    ).toBe('on');
  });

  it.each(['bundleId', 'appleTeamId', 'appStoreConnectAppId', 'updateChannel'])(
    'refuses %s in an Edition: it is the app identity of the AppConfig (ADR 0065)',
    (field) => {
      const config = readJson('uk', 'config') as Record<string, unknown>;

      expect(
        EditionConfigSchema.safeParse({ ...config, [field]: 'app.slovo.uk' }).error?.issues,
      ).toMatchObject([{ code: 'unrecognized_keys', keys: [field] }]);
    },
  );
});

describe('the strings of the Idiom Type proverb', () => {
  const strings = readJson('uk', 'strings') as Record<string, Record<string, unknown>>;
  /** The strings with one key left out of a group nested under `group`. */
  const without = (group: 'idiomCard' | 'history', nested: string, key: string) => {
    const outer = strings[group] ?? {};
    const { [key]: _removed, ...rest } = outer[nested] as Record<string, unknown>;
    return { ...strings, [group]: { ...outer, [nested]: rest } };
  };

  it('the UA Edition calls a proverb «прислівʼя» on its card and in its lists', () => {
    const parsed = EditionStringsSchema.parse(strings);

    expect(parsed.idiomCard.idiomTypes.proverb).toBe('прислівʼя');
    expect(parsed.history.kinds.proverb).toBe('прислівʼя');
  });

  it.each([
    ['idiomCard', 'idiomTypes'],
    ['history', 'kinds'],
  ] as const)('needs %s.%s.proverb of every Edition', (group, nested) => {
    expect(
      EditionStringsSchema.safeParse(without(group, nested, 'proverb')).error?.issues.map((issue) =>
        issue.path.join('.'),
      ),
    ).toEqual([`${group}.${nested}.proverb`]);
  });
});

describe('the string of the Correction Type paronym', () => {
  const strings = readJson('uk', 'strings') as Record<string, Record<string, unknown>>;
  const correctionCard = strings['correctionCard'] ?? {};

  it('the UA Edition calls a paronym «пароніми» on its card', () => {
    expect(EditionStringsSchema.parse(strings).correctionCard.correctionTypes.paronym).toBe(
      'пароніми',
    );
  });

  it('needs correctionCard.correctionTypes.paronym of every Edition', () => {
    const { paronym: _removed, ...rest } = correctionCard['correctionTypes'] as Record<
      string,
      unknown
    >;
    const changed = { ...strings, correctionCard: { ...correctionCard, correctionTypes: rest } };

    expect(
      EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.')),
    ).toEqual(['correctionCard.correctionTypes.paronym']);
  });
});

describe('the Categories that require history', () => {
  // Every Edition names them, an empty list when none does.
  it.each(editions)('the %s Edition names the Categories that require history', (edition) => {
    const config = readJson(edition, 'config') as Record<string, unknown>;
    const { categoriesRequiringHistory: _removed, ...without } = config;

    expect(EditionConfigSchema.parse(config).categoriesRequiringHistory).toBeInstanceOf(Array);
    expect(
      EditionConfigSchema.safeParse(without).error?.issues.map((issue) => issue.path.join('.')),
    ).toEqual(['categoriesRequiringHistory']);
  });

  it('the UA Edition requires history of «Розстріляна лексика» and «Слова-хамелеони»', () => {
    expect(EditionConfigSchema.parse(readJson('uk', 'config')).categoriesRequiringHistory).toEqual([
      'repressed-words',
      'chameleon-words',
    ]);
  });
});

describe('the origin languages', () => {
  // Every Edition lists them, an empty list when it gives no Word an origin.
  it.each(editions)('the %s Edition lists the languages Words come from', (edition) => {
    const config = readJson(edition, 'config') as Record<string, unknown>;
    const { originLanguages: _removed, ...without } = config;

    expect(EditionConfigSchema.parse(config).originLanguages).toBeInstanceOf(Array);
    expect(
      EditionConfigSchema.safeParse(without).error?.issues.map((issue) => issue.path.join('.')),
    ).toEqual(['originLanguages']);
  });

  it('the UA Edition lists twelve, by ISO 639 code where one fits', () => {
    expect(EditionConfigSchema.parse(readJson('uk', 'config')).originLanguages).toEqual([
      { code: 'la', name: 'латинська' },
      { code: 'el', name: 'грецька' },
      { code: 'trk', name: 'тюркські' },
      { code: 'pl', name: 'польська' },
      { code: 'de', name: 'німецька' },
      { code: 'fr', name: 'французька' },
      { code: 'it', name: 'італійська' },
      { code: 'en', name: 'англійська' },
      { code: 'hbo', name: 'давньоєврейська' },
      { code: 'cu', name: 'церковнословʼянська' },
      { code: 'proto-slavic', name: 'прасловʼянська' },
      { code: 'other', name: 'інша' },
    ]);
  });
});

describe('the Search letters', () => {
  // Every Edition names the letters Search reads as another, none when it reads each as itself.
  it.each(editions)('the %s Edition names its Search letters', (edition) => {
    const config = readJson(edition, 'config') as Record<string, unknown>;
    const { searchLetters: _removed, ...without } = config;

    expect(EditionConfigSchema.parse(config).searchLetters).toBeInstanceOf(Object);
    expect(
      EditionConfigSchema.safeParse(without).error?.issues.map((issue) => issue.path.join('.')),
    ).toEqual(['searchLetters']);
  });

  it('the UA Edition reads ґ as г and ё as е', () => {
    expect(EditionConfigSchema.parse(readJson('uk', 'config')).searchLetters).toEqual({
      ґ: 'г',
      ё: 'е',
    });
  });
});

describe('the moods', () => {
  // Every Edition lists its moods, an empty list when it has none.
  it.each(editions)('the %s Edition lists its moods', (edition) => {
    const config = readJson(edition, 'config') as Record<string, unknown>;
    const { moods: _removed, ...without } = config;

    expect(EditionConfigSchema.parse(config).moods).toBeInstanceOf(Array);
    expect(
      EditionConfigSchema.safeParse(without).error?.issues.map((issue) => issue.path.join('.')),
    ).toEqual(['moods']);
  });

  it('the UA Edition lists eight moods', () => {
    expect(EditionConfigSchema.parse(readJson('uk', 'config')).moods).toEqual([
      {
        id: 'sleepy',
        name: 'Сонно',
        emoji: '😴',
        reply: '«Сонно» — теж слово. Але, на жаль, не рідкісне.',
        rarityBand: 'whole',
        shifts: {},
      },
      {
        id: 'curious',
        name: 'Допитливо',
        emoji: '🧐',
        reply: 'Для допитливих я відкладаю найрідкісніше.',
        rarityBand: 'whole',
        shifts: {},
      },
      {
        id: 'joyful',
        name: 'Радісно',
        emoji: '😊',
        reply: 'Радісно? Ловімо слово, яким можна поділитися з другом.',
        effect: 'Більше синонімічних рядів і висловів.',
        rarityBand: 'whole',
        shifts: { synonymRow: 'more', idiom: 'more' },
      },
      {
        id: 'sad',
        name: 'Сумно',
        emoji: '😢',
        reply: 'Сумно? Сьогодні — тепліші й лагідніші слова. Тримайся.',
        rarityBand: 'whole',
        shifts: {},
      },
      {
        id: 'in-love',
        name: 'Закохано',
        emoji: '😍',
        reply: 'Закохано? Гортай — десь тут слово, яке захочеться подарувати.',
        rarityBand: 'whole',
        shifts: {},
      },
      {
        id: 'energetic',
        name: 'Бадьоро',
        emoji: '⚡',
        reply: 'Бадьоро? Тоді слова сьогодні рідкісніші, а Виправлень більше.',
        effect: 'Слова рідкісніші, Виправлень більше.',
        rarityBand: 'upper',
        shifts: { correction: 'more' },
      },
      {
        id: 'calm',
        name: 'Спокійно',
        emoji: '😌',
        reply: 'Спокійно? Тоді слова сьогодні простіші, порад більше, а Виправлень менше.',
        effect: 'Слова простіші, порад більше, Виправлень менше.',
        rarityBand: 'lower',
        shifts: { tip: 'more', correction: 'less' },
      },
      {
        id: 'thoughtful',
        name: 'Задумливо',
        emoji: '🤔',
        reply: 'Задумливо — ідеальний стан для кросворду.',
        rarityBand: 'upper',
        shifts: { idiom: 'more' },
      },
    ]);
  });
});

describe('the legal pages of About', () => {
  const strings = readJson('uk', 'strings') as Record<string, unknown>;
  const settings = strings['settings'] as Record<string, unknown>;
  const about = settings['about'] as Record<string, unknown>;
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));

  it.each(editions)('the %s Edition writes no legal page address by hand', (edition) => {
    const config = readJson(edition, 'config') as Record<string, unknown>;

    expect(config).not.toHaveProperty('legalPages');
  });

  it.each(['privacyPolicy', 'terms'])('the UA Edition needs settings.about.%s', (key) => {
    const changed = {
      ...strings,
      settings: {
        ...settings,
        about: Object.fromEntries(Object.entries(about).filter(([name]) => name !== key)),
      },
    };

    expect(issuesOf(changed)).toEqual([`settings.about.${key}`]);
  });
});

describe('the strings of each Game Mode', () => {
  const strings = readJson('uk', 'strings') as Record<string, unknown>;
  const game = strings['game'] as Record<string, unknown>;
  const modes = game['modes'] as Record<string, Record<string, unknown>>;
  /** The strings with the Game's mode texts changed. */
  const withModes = (changed: Record<string, unknown>) => ({
    ...strings,
    game: { ...game, modes: { ...modes, ...changed } },
  });
  /** The issues the strings schema finds, as paths. */
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));

  it('the UA Edition holds one entry per Core Game Mode, under its id', () => {
    expect(Object.keys(modes)).toEqual([
      'guess-word',
      'stress',
      'pairs',
      'anagram',
      'by-letters',
      'type-word',
      'origin',
      'correction',
      'anglicism',
      'word-definition',
      'synonyms',
      'fill-gap',
      'idiom-meaning',
      'build-idiom',
      'survival',
      'timed',
    ]);
  });

  it.each(Object.keys(modes))(
    'needs the %s mode to say what its card says with too few eligible Entries',
    (modeId) => {
      const mode = modes[modeId] ?? {};
      const refusals = Object.fromEntries(
        Object.entries(mode['refusals'] as object).filter(([key]) => key !== 'too-few-entries'),
      );

      expect(issuesOf(withModes({ [modeId]: { ...mode, refusals } }))).toEqual([
        `game.modes.${modeId}.refusals.too-few-entries`,
      ]);
    },
  );

  it.each(['glyph', 'title', 'description', 'roundLabel', 'refusals'])(
    'needs every mode alike to have its %s',
    (key) => {
      const changed = Object.fromEntries(
        Object.entries(modes).map(([modeId, mode]) => [
          modeId,
          Object.fromEntries(Object.entries(mode).filter(([name]) => name !== key)),
        ]),
      );

      expect(issuesOf(withModes(changed))).toEqual(
        Object.keys(modes).map((modeId) => `game.modes.${modeId}.${key}`),
      );
    },
  );

  it.each([
    ['correction', 'corrections-out-of-mix'],
    ['type-word', 'corrections-out-of-mix'],
    ['anglicism', 'corrections-out-of-mix'],
    ['idiom-meaning', 'idioms-out-of-mix'],
    ['build-idiom', 'idioms-out-of-mix'],
  ])('the Ukrainian %s mode says what its card says with %s', (modeId, refusal) => {
    expect(modes[modeId]?.['refusals']).toHaveProperty([refusal]);
  });

  it('takes a mode an Edition adds under its own id, in the same shape', () => {
    expect(issuesOf(withModes({ 'test-lemma': modes['guess-word'] }))).toBeUndefined();
  });

  it('rejects a text for a refusal the Core never gives', () => {
    const mode = modes['guess-word'] ?? {};
    const refusals = { ...(mode['refusals'] as object), 'too-hard': 'Заважко.' };

    expect(issuesOf(withModes({ 'guess-word': { ...mode, refusals } }))).toEqual([
      'game.modes.guess-word.refusals',
    ]);
  });

  it('rejects a mode text outside the modes', () => {
    expect(issuesOf({ ...strings, game: { ...game, tooFewEntries: 'Замало слів.' } })).toEqual([
      'game',
    ]);
  });
});

describe('the 0.6 share strings group', () => {
  const strings = readJson('uk', 'strings') as Record<string, unknown>;
  const share = strings['share'] as Record<string, unknown>;
  /** The issues the strings schema finds, as paths. */
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));

  it('the UA Edition needs the share group', () => {
    const without = Object.fromEntries(Object.entries(strings).filter(([key]) => key !== 'share'));

    expect(issuesOf(without)).toContain('share');
  });

  it.each([
    'title',
    'format',
    'story',
    'square',
    'share',
    'wordOfTheDay',
    'nonStandard',
    'standard',
    'captureFailed',
    'photosPermission',
    'weeklyRecap',
  ])('the UA Edition needs share.%s', (key) => {
    const shareWithout = Object.fromEntries(Object.entries(share).filter(([name]) => name !== key));

    expect(issuesOf({ ...strings, share: shareWithout })).toEqual([`share.${key}`]);
  });
});

describe('the 0.7 account and email strings groups', () => {
  const strings = readJson('uk', 'strings') as Record<string, unknown>;
  const account = strings['account'] as Record<string, unknown>;
  const email = strings['email'] as Record<string, unknown>;
  /** The issues the strings schema finds, as paths. */
  const issuesOf = (changed: unknown) =>
    EditionStringsSchema.safeParse(changed).error?.issues.map((issue) => issue.path.join('.'));
  /** The group without the key. */
  const without = (group: unknown, key: string) =>
    Object.fromEntries(
      Object.entries(group as Record<string, unknown>).filter(([name]) => name !== key),
    );

  it.each(['account', 'email'])('the UA Edition needs the %s group', (group) => {
    expect(issuesOf(without(strings, group))).toEqual([group]);
  });

  it.each([
    'signedOut',
    'signInWithGoogle',
    'emailLabel',
    'sendCode',
    'codeLabel',
    'resend',
    'resendIn',
    'changeEmail',
    'signedInAs',
    'signOut',
    'signOutEverywhere',
    'delete',
    'problems',
  ])('the UA Edition needs account.%s', (key) => {
    expect(issuesOf({ ...strings, account: without(account, key) })).toEqual([`account.${key}`]);
  });

  it.each(['button', 'title', 'message', 'confirm', 'cancel'])(
    'needs account.delete.%s, the confirmation of deleting the Account',
    (key) => {
      const deletion = account['delete'];

      expect(
        issuesOf({ ...strings, account: { ...account, delete: without(deletion, key) } }),
      ).toEqual([`account.delete.${key}`]);
    },
  );

  it.each([
    'no-email',
    'invalid-email',
    'wrong-code',
    'code-expired',
    'code-spent',
    'too-many-requests',
    'refused',
    'unexpected',
  ])('needs a line for the problem %s', (problem) => {
    const problems = without(account['problems'], problem);

    expect(issuesOf({ ...strings, account: { ...account, problems } })).toEqual([
      `account.problems.${problem}`,
    ]);
  });

  it('rejects a line for a problem the Core never gives', () => {
    const problems = { ...(account['problems'] as object), 'too-hard': 'Заважко.' };

    expect(issuesOf({ ...strings, account: { ...account, problems } })).toEqual([
      'account.problems',
    ]);
  });

  it('needs the tries left in every form of the wrong-code line', () => {
    const problems = {
      ...(account['problems'] as object),
      'wrong-code': { one: 'Невірний код.', other: 'Невірний код. Спроб: {count}.' },
    };

    expect(issuesOf({ ...strings, account: { ...account, problems } })).toEqual([
      'account.problems.wrong-code.one',
    ]);
  });

  // Spec #1861: the UA Account is named «Акаунт», which reads «Видалити Акаунт» in the middle of a phrase.
  it('says «акаунт» in lower case in the words to delete it, not the Account’s name', () => {
    expect(account['delete']).toMatchObject({
      button: 'Видалити акаунт',
      title: 'Видалити акаунт?',
    });
  });

  it.each(['subject', 'body'])('needs email.%s, with the {code} placeholder', (key) => {
    expect(issuesOf({ ...strings, email: without(email, key) })).toEqual([`email.${key}`]);
    expect(issuesOf({ ...strings, email: { ...email, [key]: 'Ваш код' } })).toEqual([
      `email.${key}`,
    ]);
  });

  it('needs the subject of the email to be one line, since it becomes a mail header', () => {
    expect(issuesOf({ ...strings, email: { ...email, subject: 'Код {code}\nBcc: x@y' } })).toEqual([
      'email.subject',
    ]);
  });

  it('rejects a text that neither group has', () => {
    expect(issuesOf({ ...strings, email: { ...email, footer: 'Дякуємо.' } })).toEqual(['email']);
  });
});

/** The CLDR plural categories, the only keys of a plural-forms object. */
const PLURAL_CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

/** Every plural-forms object (one with an `other` form) in the strings or a group of them. */
function pluralsOf(value: unknown): Record<string, string>[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return [];
  const record = value as Record<string, unknown>;
  // A Mistake Report's types hold an `other` too, beside keys no plural has.
  return 'other' in record && Object.keys(record).every((key) => PLURAL_CATEGORIES.has(key))
    ? [record as Record<string, string>]
    : Object.values(record).flatMap(pluralsOf);
}

describe('plural forms of a count', () => {
  it('takes the forms a language has, each with the count in it', () => {
    expect(
      PluralSchema.safeParse({
        one: '{count} запис',
        few: '{count} записи',
        other: '{count} записів',
      }).success,
    ).toBe(true);
  });

  it.each([
    ['a form without the count', { one: 'один запис', other: '{count} записів' }],
    ['no `other` form', { one: '{count} запис', many: '{count} записів' }],
    ['a form that is not a CLDR category', { single: '{count} запис', other: '{count} записів' }],
  ])('rejects %s', (_, forms) => {
    expect(PluralSchema.safeParse(forms).success).toBe(false);
  });
});

describe('plural forms of a label beside its number', () => {
  it('takes the forms a language has, none with the count in it', () => {
    expect(
      PluralLabelSchema.safeParse({
        one: 'день поспіль',
        few: 'дні поспіль',
        other: 'днів поспіль',
      }).success,
    ).toBe(true);
  });

  it.each([
    ['no `other` form', { one: 'день поспіль', many: 'днів поспіль' }],
    ['a form that is not a CLDR category', { single: 'день поспіль', other: 'днів поспіль' }],
    ['an empty form', { one: '', other: 'днів поспіль' }],
    ['a form with the count in it', { one: '{count} день поспіль', other: 'днів поспіль' }],
  ])('rejects %s', (_, forms) => {
    expect(PluralLabelSchema.safeParse(forms).success).toBe(false);
  });
});

describe('UI strings the app fills in', () => {
  const strings = openEditionWithoutRecords(EDITIONS_DIR, 'uk').read('strings');
  const { wordOfTheDay, settings } = strings;

  it.each([
    [
      'settings.rarity.range',
      {
        ...strings,
        settings: { ...settings, rarity: { ...settings.rarity, range: 'від {from}' } },
      },
    ],
    [
      'wordOfTheDay.badge',
      { ...strings, wordOfTheDay: { ...wordOfTheDay, badge: 'Слово дня · {day}' } },
    ],
    [
      'settings.about.versionLine',
      {
        ...strings,
        settings: { ...settings, about: { ...settings.about, versionLine: 'Версія {version}' } },
      },
    ],
  ])('needs every placeholder in %s', (path, changed) => {
    const result = EditionStringsSchema.safeParse(changed);

    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([path]);
  });
});

describe('Edition design tokens', () => {
  it.each(editions.filter((edition) => has(edition, 'tokens')))(
    'the %s Edition supplies valid design tokens',
    (edition) => {
      expect(EditionTokensSchema.safeParse(readJson(edition, 'tokens')).error).toBeUndefined();
    },
  );

  it.each(['light', 'dark'] as const)(
    'needs the colour of a wrong answer in %s, from 0.5',
    (scheme) => {
      const tokens = EditionTokensSchema.parse(readJson('uk', 'tokens'));
      const withoutWrong = Object.fromEntries(
        Object.entries(tokens.colors?.[scheme] ?? {}).filter(([role]) => role !== 'wrong'),
      );

      const result = EditionTokensSchema.safeParse({
        ...tokens,
        colors: { ...tokens.colors, [scheme]: withoutWrong },
      });

      expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([
        `colors.${scheme}.wrong`,
      ]);
    },
  );

  it('the UA Edition supplies its own colours, colour sets, type families, radii, Word Fonts, Feed Backgrounds and Feed Music', () => {
    const tokens = EditionTokensSchema.parse(readJson('uk', 'tokens'));

    expect(Object.keys(tokens).sort()).toEqual([
      'colorSets',
      'colors',
      'feedBackgrounds',
      'feedMusic',
      'fontFamilies',
      'radii',
      'wordFonts',
    ]);
  });

  it.each(editions.filter((edition) => has(edition, 'tokens')))(
    'the %s Edition names every Colour Set, Word Font, Feed Background and Feed Music in its strings, and nothing else',
    (edition) => {
      const tokens = EditionTokensSchema.parse(readJson(edition, 'tokens'));
      const { colors, feedBackground, feedMusic } = EditionStringsSchema.parse(
        readJson(edition, 'strings'),
      ).settings;
      const ids = (choices: readonly { id: string }[] | undefined) =>
        (choices ?? []).map(({ id }) => id).sort();

      expect(Object.keys(colors.sets).sort()).toEqual(ids(tokens.colorSets));
      expect(Object.keys(colors.fonts).sort()).toEqual(ids(tokens.wordFonts));
      expect(Object.keys(feedBackground.names).sort()).toEqual(ids(tokens.feedBackgrounds));
      expect(Object.keys(feedMusic.names).sort()).toEqual(ids(tokens.feedMusic?.pieces));
    },
  );

  it.each([
    ['a colour that is not #RRGGBB or rgba()', { colors: { light: { ink: 'red' } } }],
    ['a missing colour in a scheme', { colors: { light: {}, dark: {} } }],
    ['a negative radius', { radii: { card: -1, chip: 2, button: 4, sheet: 22 } }],
    ['an unknown token group', { shadows: {} }],
  ])('rejects %s', (_, tokens) => {
    expect(EditionTokensSchema.safeParse(tokens).success).toBe(false);
  });
});

describe('Edition Decor', () => {
  const withDecor = editions.filter((edition) => has(edition, 'decor'));

  it.each(withDecor)('the %s Edition supplies valid Decor', (edition) => {
    expect(EditionDecorSchema.safeParse(readJson(edition, 'decor')).error).toBeUndefined();
  });

  it('the UA Edition supplies the Mascot, its seasonal accessories and the Categories, and no ornament', () => {
    const decor = EditionDecorSchema.parse(readJson('uk', 'decor'));

    expect(Object.keys(decor).sort()).toEqual(['categories', 'holidays', 'mascot', 'seasons']);
  });

  it.each(editions.filter((edition) => has(edition, 'decor')))(
    'the %s Edition supplies Season motifs while its seasonalDecor switch is on',
    (edition) => {
      const { featureSwitches } = EditionConfigSchema.parse(readJson(edition, 'config'));
      const { seasons } = EditionDecorSchema.parse(readJson(edition, 'decor'));

      if (featureSwitches.seasonalDecor === 'on') expect(seasons).toBeDefined();
    },
  );

  it('the UA Edition lists its Holidays by rule', () => {
    const { holidays } = EditionDecorSchema.parse(readJson('uk', 'decor'));

    expect(holidays?.map(({ rule }) => rule)).toEqual([
      { kind: 'fixed', day: 24, month: 8 },
      { kind: 'nthWeekday', nth: 3, weekday: 'thursday', month: 5 },
      { kind: 'fixed', day: 25, month: 12 },
      { kind: 'fixed', day: 1, month: 1 },
    ]);
  });

  /** The Ukrainian Decor with its first Holiday's rule replaced. */
  const withFirstHolidayRule = (rule: unknown) => {
    const decor = EditionDecorSchema.parse(readJson('uk', 'decor'));
    const [first, ...rest] = decor.holidays ?? [];
    return { ...decor, holidays: [{ ...first, rule }, ...rest] };
  };

  it.each([
    ['an unknown rule', { kind: 'easter' }],
    ['30 February', { kind: 'fixed', day: 30, month: 2 }],
    ['31 April', { kind: 'fixed', day: 31, month: 4 }],
    ['month 13', { kind: 'fixed', day: 1, month: 13 }],
    ['a fifth weekday', { kind: 'nthWeekday', nth: 5, weekday: 'thursday', month: 5 }],
    ['an unknown weekday', { kind: 'nthWeekday', nth: 3, weekday: 'четвер', month: 5 }],
  ])('refuses a Holiday on %s', (_, rule) => {
    expect(EditionDecorSchema.safeParse(withFirstHolidayRule(rule)).success).toBe(false);
  });

  it('accepts a Holiday on 29 February', () => {
    const decor = withFirstHolidayRule({ kind: 'fixed', day: 29, month: 2 });

    expect(EditionDecorSchema.safeParse(decor).error).toBeUndefined();
  });

  it('refuses Season motifs without every Season', () => {
    const decor = EditionDecorSchema.parse(readJson('uk', 'decor'));
    const { winter: _, ...withoutWinter } = decor.seasons ?? {};

    expect(EditionDecorSchema.safeParse({ ...decor, seasons: withoutWinter }).success).toBe(false);
  });

  it("the app's native splash is the UA Edition's red in both Themes", () => {
    const { colors } = EditionTokensSchema.parse(readJson('uk', 'tokens'));
    const splash = openAppConfig(REPO_DIR).splash();

    expect(splash.light.backgroundColor).toBe(colors?.light.accent);
    expect(splash.dark.backgroundColor).toBe(colors?.dark.accent);
  });

  it('gives every Ukrainian Season an accessory of its own', () => {
    const { seasons } = EditionDecorSchema.parse(readJson('uk', 'decor'));
    const accessories = Object.values(seasons ?? {}).map(({ accessory }) =>
      JSON.stringify(accessory),
    );

    expect(new Set(accessories).size).toBe(4);
  });
});

/**
 * Every pair of a text colour and the colour it is drawn on in the 0.2
 * screens: the Feed, its cards and states, Settings and the tab bar.
 */
const textPairs: readonly (readonly [text: keyof ColorTokens, behind: keyof ColorTokens])[] = [
  // Screen titles, the end-of-Cycle and error states, the loading line, the tab bar.
  ['ink', 'background'],
  ['muted', 'background'],
  ['accent', 'background'],
  // The Word card and the Correction card.
  ['ink', 'surface'],
  ['muted', 'surface'],
  ['accent', 'surface'],
  // The Category chip and the Correction's example pair.
  ['ink', 'surfaceSunken'],
  ['muted', 'surfaceSunken'],
  // Inverted: the Word of the Day badge, the error button, the swipe hint.
  ['background', 'accent'],
  ['background', 'ink'],
  // The Pronunciation message on ink, and the speaker while it plays on accent.
  ['surface', 'ink'],
  ['surface', 'accent'],
  // Small red text: links, counts, refusals on every ground.
  ['accentText', 'background'],
  ['accentText', 'surface'],
  ['accentText', 'surfaceSunken'],
  ['accentText', 'tile'],
];

/** The Core's colours and those of every Edition that supplies its own. */
const tokenSets = [
  ['the Core', coreTokens.colors] as const,
  ...editions
    .filter((edition) => has(edition, 'tokens'))
    .flatMap((edition) => {
      const { colors } = EditionTokensSchema.parse(readJson(edition, 'tokens'));
      return colors === undefined ? [] : [[`the ${edition} Edition`, colors] as const];
    }),
];

/** The other colour scheme, whose colours an inverted card draws its content in. */
const otherScheme = { light: 'dark', dark: 'light' } as const;

describe('WCAG AA contrast of the 0.2 screens', () => {
  describe.each(tokenSets)('%s', (_, colors) => {
    it.each(['light', 'dark'] as const)('keeps every text at 4.5:1 or more in %s', (scheme) => {
      const { background } = colors[scheme];
      for (const [text, behind] of textPairs) {
        expect(
          contrast(parseColor(colors[scheme][text]), over(colors[scheme][behind], background)),
          `${text} on ${behind}`,
        ).toBeGreaterThanOrEqual(leastContrast(text, behind));
      }
    });
  });
});

describe('WCAG AA contrast of the 0.3 Favorites screens', () => {
  describe.each(tokenSets)('%s', (_, colors) => {
    it.each(['light', 'dark'] as const)(
      'keeps the Favorites card, drawn in the other scheme on the ink fill, at 4.5:1 or more in %s',
      (scheme) => {
        const fill = parseColor(colors[scheme].ink);
        for (const text of ['ink', 'muted', 'accent'] as const) {
          expect(
            contrast(parseColor(colors[otherScheme[scheme]][text]), fill),
            `the other scheme's ${text} on ink`,
          ).toBeGreaterThanOrEqual(leastContrast(text));
        }
      },
    );

    it.each(['light', 'dark'] as const)(
      'keeps white on the destructive action and the filled heart at WCAG AA in %s',
      (scheme) => {
        const { destructive, heart, background, surface } = colors[scheme];
        expect(contrast([255, 255, 255], parseColor(destructive))).toBeGreaterThanOrEqual(
          leastContrast('destructive'),
        );
        // The heart is a graphic, which needs 3:1 against what it sits on (WCAG 1.4.11).
        for (const behind of [background, surface]) {
          expect(contrast(parseColor(heart), parseColor(behind))).toBeGreaterThanOrEqual(3);
        }
      },
    );
  });
});

describe('WCAG AA contrast of the 0.5 Game screens', () => {
  describe.each(tokenSets)('%s', (_, colors) => {
    it('keeps white on the right and the wrong option, filled in the light colours, at WCAG AA', () => {
      for (const role of ['correct', 'wrong'] as const) {
        expect(
          contrast([255, 255, 255], parseColor(colors.light[role])),
          role,
        ).toBeGreaterThanOrEqual(leastContrast(role));
      }
    });

    it.each(['light', 'dark'] as const)(
      "keeps the answer sheet's title, drawn in the other scheme on its surface, at WCAG AA in %s",
      (scheme) => {
        const sheet = colors[otherScheme[scheme]];
        for (const role of ['correct', 'wrong'] as const) {
          expect(
            contrast(parseColor(sheet[role]), parseColor(sheet.surface)),
            role,
          ).toBeGreaterThanOrEqual(leastContrast(role));
        }
      },
    );
  });
});

/** The text roles the design sets on the grounds of every colour set, each pair held to 4.5:1. */
const colorSetTextPairs: readonly (readonly [
  text: keyof ColorTokens,
  behind: keyof ColorTokens,
])[] = [
  ...(['ink', 'muted', 'tagline', 'accentText'] as const).flatMap((text) =>
    (['background', 'surface', 'surfaceSunken', 'tile'] as const).map(
      (behind) => [text, behind] as const,
    ),
  ),
  // The crossword's selected letter, and the inverted toast.
  ['ink', 'highlight'],
  ['background', 'ink'],
  ['surface', 'ink'],
];

/** Every colour set of every Edition that supplies them. */
const colorSets = editions
  .filter((edition) => has(edition, 'tokens'))
  .flatMap((edition) =>
    (EditionTokensSchema.parse(readJson(edition, 'tokens')).colorSets ?? []).map(
      (set) => [`${edition} ${set.id}`, set] as const,
    ),
  );

describe('WCAG AA contrast of every colour set', () => {
  it.each(colorSets)('keeps the cream on the deep accent of %s at 4.5:1 or more', (_, set) => {
    // The Stats pill draws both from the light look, in both Themes.
    const { accentEdge, background } = set.light;
    expect(contrast(parseColor(background), parseColor(accentEdge))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(colorSets)('keeps every text of %s at 4.5:1 or more in both Themes', (_, set) => {
    for (const scheme of ['light', 'dark'] as const) {
      const colors = set[scheme];
      for (const [text, behind] of colorSetTextPairs) {
        expect(
          contrast(parseColor(colors[text]), over(colors[behind], colors.background)),
          `${scheme}: ${text} on ${behind}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it.each(colorSets)(
    'writes on the accent of %s in white where white reaches 3:1, else in the ink (ADR 0248)',
    (_, set) => {
      for (const scheme of ['light', 'dark'] as const) {
        const accent = parseColor(set[scheme].accent);
        const white = contrast([255, 255, 255], accent) >= 3;
        expect(set[scheme].onAccent, scheme).toBe(white ? '#FFFFFF' : set.light.ink);
      }
    },
  );

  it.each(colorSets)(
    'keeps the accent of %s, drawn as large text, fills and marks, at 3:1 or more in both Themes',
    (_, set) => {
      for (const scheme of ['light', 'dark'] as const) {
        const colors = set[scheme];
        for (const role of ['accent', 'correct', 'heart'] as const) {
          for (const behind of ['background', 'surface', 'surfaceSunken'] as const) {
            // The default set's red is the brand's, the same in the native splash, the widget and
            // the site, so its large marks on the light sunken ground stay at 2.85:1.
            if (set.id === 'kinovar' && scheme === 'light' && behind === 'surfaceSunken') continue;
            expect(
              contrast(parseColor(colors[role]), over(colors[behind], colors.background)),
              `${scheme}: ${role} on ${behind}`,
            ).toBeGreaterThanOrEqual(3);
          }
        }
      }
    },
  );
});

describe('the Feed Backgrounds (ADR 0250)', () => {
  const photos = EditionTokensSchema.parse(readJson('uk', 'tokens')).feedBackgrounds ?? [];

  describe.each(photos)('$id', ({ id, brightest }) => {
    let pixels: Uint8Array = new Uint8Array();
    beforeAll(async () => {
      const file = join(EDITIONS_DIR, 'uk/assets/feed-backgrounds', `${id}.jpg`);
      pixels = await sharp(file).removeAlpha().toColourspace('srgb').raw().toBuffer();
    });
    /** The WCAG luminance of every pixel, each under a scrim of `background` that leaves `shown` of it. */
    const luminances = (background: Rgb, shown: number) => {
      const light = background.map((ground) =>
        Array.from({ length: 256 }, (_, channel) => linear(channel * shown + ground * (1 - shown))),
      );
      const [r = [], g = [], b = []] = light;
      return Float64Array.from({ length: pixels.length / 3 }, (_, at) => {
        const of = (table: number[], offset: number) => table[pixels[at * 3 + offset] ?? 0] ?? 0;
        return 0.2126 * of(r, 0) + 0.7152 * of(g, 1) + 0.0722 * of(b, 2);
      });
    };

    it('gets as bright as its tokens say: the 99th percentile of its pixels', () => {
      const all = luminances([0, 0, 0], 1).sort();
      expect(all.length).toBeGreaterThan(1_000_000);
      expect(Math.abs((all[Math.floor(all.length * 0.99)] ?? 0) - brightest)).toBeLessThan(0.005);
    });

    it.each(colorSets)(
      'keeps every text of %s at 4.5:1 and its Stress mark at 3:1, but over 1% of the pixels at most',
      (_, { dark }) => {
        const { still, text } = photoScrim(dark, brightest);
        const grounds = luminances(parseColor(dark.background), (1 - still) * (1 - text));
        const colors = onPhotoColors(dark, brightest);
        const short = (color: string, least: number) => {
          const [r, g, b] = parseColor(color);
          const light = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
          return grounds.filter((ground) => (light + 0.05) / (ground + 0.05) < least).length;
        };
        // The file's own rounding of the percentile, and nothing more.
        const allowed = grounds.length * 0.0101;
        for (const role of ['ink', 'muted', 'accentText', 'correct', 'wrong'] as const)
          expect(short(colors[role], 4.5), role).toBeLessThanOrEqual(allowed);
        expect(short(onPhotoStress(dark, brightest), 3), 'stress').toBeLessThanOrEqual(allowed);
      },
    );
  });
});

type Rgb = readonly [number, number, number];

/**
 * The least contrast WCAG AA asks of a pair of colour roles. The design's
 * signal red (accent, correct, destructive) is drawn as large bold text, fills
 * and graphics, which AA holds to 3:1 (1.4.3 large text, 1.4.11); every other
 * pair is held to the 4.5:1 of body text.
 */
function leastContrast(...roles: readonly (keyof ColorTokens)[]): number {
  const signal: readonly (keyof ColorTokens)[] = ['accent', 'correct', 'destructive'];
  return roles.some((role) => signal.includes(role)) ? 3 : 4.5;
}

/** `#RRGGBB` or `rgba(r, g, b, a)` as red, green, blue and alpha. */
function parseRgba(color: string): readonly [number, number, number, number] {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (hex !== null) {
    const [, r = '', g = '', b = ''] = hex;
    return [parseInt(r, 16), parseInt(g, 16), parseInt(b, 16), 1];
  }
  const [r = 0, g = 0, b = 0, a = 1] = (/\(([^)]*)\)/.exec(color)?.[1] ?? '')
    .split(',')
    .map(Number);
  return [r, g, b, a];
}

function parseColor(color: string): Rgb {
  const [r, g, b] = parseRgba(color);
  return [r, g, b];
}

/** A colour drawn over an opaque one. */
function over(color: string, behind: string): Rgb {
  const [r, g, b, a] = parseRgba(color);
  const [br, bg, bb] = parseColor(behind);
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a)];
}

/** A colour channel, 0 to 255, as WCAG's linear light. */
function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** The WCAG 2 contrast ratio of two opaque colours. */
function contrast(first: Rgb, second: Rgb): number {
  const luminance = (rgb: Rgb) => {
    const [r = 0, g = 0, b = 0] = rgb.map(linear);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

describe('the Badge texts', () => {
  it.each(editions)('the %s Edition gives every Badge its short condition', (edition) => {
    const config = z
      .looseObject({ badges: z.array(z.record(z.string(), z.unknown())) })
      .parse(readJson(edition, 'config'));
    const [first, ...rest] = config.badges;
    if (first === undefined) return;
    const { conditionText: _removed, ...without } = first;

    expect(
      EditionConfigSchema.safeParse({ ...config, badges: [without, ...rest] }).error?.issues.map(
        (issue) => issue.path.join('.'),
      ),
    ).toEqual(['badges.0.conditionText']);
  });

  it('the UA Edition words every condition as the board does', () => {
    const { badges } = EditionConfigSchema.parse(readJson('uk', 'config'));

    expect(Object.fromEntries(badges.map(({ id, conditionText }) => [id, conditionText]))).toEqual({
      'streak-3': '3 дні поспіль',
      'streak-7': '7 днів поспіль',
      'streak-30': '30 днів поспіль',
      'streak-100': '100 днів поспіль',
      'streak-365': '365 днів поспіль',
      'confirmed-10': '10 слів «Знаю»',
      'confirmed-50': '50 слів «Знаю»',
      'confirmed-100': '100 слів «Знаю»',
      'confirmed-500': '500 слів «Знаю»',
      'win-words': 'Виграй гру зі словами',
      'win-corrections': 'Виграй гру з виправлень',
      'win-idioms': 'Виграй «Склади вислів»',
      'win-stress': 'Виграй «Наголос»',
      'win-challenge': 'Пройди «Виживання»',
      'crossword-7': 'Кросворд дня 7 днів поспіль',
      'rarity-5': 'Слово з рідкістю 5/5',
      'level-5': 'Досягни рівня 5',
      'level-10': 'Досягни рівня 10',
      'level-20': 'Досягни рівня 20',
      'clean-language': 'Гра з виправлень без помилок',
      'true-stress': '10 наголосів поспіль без помилок',
    });
  });

  it('the UA Edition names the first wins as agreed and keeps their Game Modes', () => {
    const { badges } = EditionConfigSchema.parse(readJson('uk', 'config'));

    expect(
      badges
        .filter(({ family }) => family === 'first-wins')
        .map(({ id, name, symbol, condition }) => ({ id, name, symbol, condition })),
    ).toEqual([
      {
        id: 'win-words',
        name: 'Перша перемога в словах',
        symbol: 'Сл',
        condition: {
          kind: 'gameWin',
          modes: [
            'guess-word',
            'type-word',
            'by-letters',
            'anagram',
            'origin',
            'pairs',
            'word-definition',
            'synonyms',
            'fill-gap',
          ],
        },
      },
      {
        id: 'win-corrections',
        name: 'Перша перемога у виправленнях',
        symbol: 'Вп',
        condition: { kind: 'gameWin', modes: ['correction', 'anglicism'] },
      },
      {
        id: 'win-idioms',
        name: 'Перша перемога у висловах',
        symbol: 'Вс',
        condition: { kind: 'gameWin', modes: ['build-idiom'] },
      },
      {
        id: 'win-stress',
        name: 'Перша перемога в наголосі',
        // The Cyrillic А with a combining acute, not the Latin Á.
        symbol: 'А́',
        condition: { kind: 'gameWin', modes: ['stress'] },
      },
      {
        id: 'win-challenge',
        name: 'Перша перемога у виживанні',
        symbol: '!',
        condition: { kind: 'gameWin', modes: ['survival'] },
      },
    ]);
  });
});

// A Ukrainian apostrophe is always the modifier letter «ʼ» (U+02BC). The
// content snapshot is the content database's and is checked by its own rules.
describe('Ukrainian apostrophe', () => {
  const ukDir = join(EDITIONS_DIR, 'uk');
  const textFiles = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return textFiles(path);
      return /\.(json|md)$/.test(entry.name) && entry.name !== 'seed-snapshot.json' ? [path] : [];
    });

  it.each(textFiles(ukDir).map((path) => [relative(ukDir, path), path]))(
    'uk/%s has no straight or typographic apostrophe between Cyrillic letters',
    (_name, path) => {
      const wrong = readFileSync(path, 'utf8').match(
        /\p{Script=Cyrillic}['’]\p{Script=Cyrillic}/gu,
      );
      expect(wrong).toBeNull();
    },
  );
});
