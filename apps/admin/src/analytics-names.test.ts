import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { ANALYTICS_EVENT, FEATURE_SWITCHES } from '@slovo/contracts';
import { expect, test } from 'vitest';

import { controlName, eventName, featureName, pickModeName, screenName } from './analytics-names';
import { settingName, settingValueName, stepName } from './onboarding-names';

/** The app's own routes folder (apps/admin/turbo.json names it in the test's inputs). */
const appRoutes = join(import.meta.dirname, '../../mobile/src/app');

/**
 * Every screen route of the app as `ScreenViews` names it: the file's path
 * under `app`, an `index` the folder itself, a route group such as `(home)` no
 * segment, layouts and native intents none.
 */
function screenRoutes(): string[] {
  return readdirSync(appRoutes, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx'))
    .map((file) => file.replace(/\\/g, '/').replace(/\.tsx$/, ''))
    .filter((file) => !file.split('/').some((part) => part.startsWith('_') || part.startsWith('+')))
    .map((file) =>
      file
        .split('/')
        .filter((part) => !/^\(.+\)$/.test(part))
        .join('/'),
    )
    .map((file) => `/${file.replace(/(^|\/)index$/, '')}`);
}

test('every screen route of the app has a Ukrainian name', () => {
  const routes = screenRoutes();
  expect(routes).toContain('/');
  expect(routes).toContain('/settings/profile');
  expect(routes.filter((route) => screenName(route) === undefined)).toEqual([]);
});

test('every Feature Switch has its Ukrainian name from the Свічі catalogue', () => {
  for (const [feature, { name }] of Object.entries(FEATURE_SWITCHES)) {
    expect(featureName(feature), feature).toBe(name);
  }
  expect(featureName('notASwitch')).toBeUndefined();
});

test('a named control has a Ukrainian name by its test ID, or by its kind', () => {
  expect(controlName('tab-game')).toBe('Вкладка «Ігри»');
  expect(controlName('settings-row-badges')).toBe('Рядок «Відзнаки»');
  expect(controlName('badges-back')).toBe('Назад');
  expect(controlName('dashboard-category-animals')).toBe('Категорія на головній');
  expect(controlName('word-reveal')).toBe('Показати слово');
  expect(controlName('some-new-button')).toBeUndefined();
});

test('the controls a reader taps the most have a Ukrainian name', () => {
  expect(controlName('dashboard-to-card')).toBe('Ще про слово');
  expect(controlName('dashboard-reveal')).toBe('Показати слово на головній');
  expect(controlName('game-exit-dialog-destructive')).toBe('Вийти з гри');
  expect(controlName('crossing-crossword-clue-next')).toBe('Кросворд дня: наступне питання');
  expect(controlName('gestures-hint-dismiss')).toBe('Підказка жестів: закрити');
  expect(controlName('correction-types-russianism')).toBe('Тип виправлень');
});

test('given the names of their items, a control of a kind keeps the item it was tapped on', () => {
  const items = new Map([['nature-weather', 'Природа і погода']]);
  expect(controlName('mix-chip-nature-weather', items)).toBe('Відкрити тему «Природа і погода»');
  expect(controlName('mix-chip-nature-weather-toggle', items)).toBe(
    'Перемкнути тему «Природа і погода»',
  );
  expect(controlName('correction-types-russianism', items)).toBe('Тип виправлень «Росіянізми»');
  expect(controlName('mix-chip-gone', items)).toBe('Відкрити тему «gone»');
  expect(controlName('mix-chip-gone-toggle', items)).toBe('Перемкнути тему «gone»');
  expect(controlName('mix-chip-nature-weather-toggle')).toBe('Перемкнути тему');
  expect(controlName('tab-game', items)).toBe('Вкладка «Ігри»');
});

test('a control whose items the app names itself is named with its item, never its raw id', () => {
  expect(controlName('new-level-done')).toBe('Новий рівень: готово');
  expect(controlName('entry-menu-share')).toBe('Меню запису «Поділитися»');
  expect(controlName('narrator-voice-voice-solomiia')).toBe('Голос диктора «Соломія»');
  expect(controlName('colors-set-malva')).toBe('Набір кольорів «Мальва»');
  expect(controlName('colors-font-book')).toBe('Шрифт слова «Книжний»');
  expect(controlName('mix-tile-kinds')).toBe('Плитка Тем «Типи карток»');
  expect(controlName('mix-tile-rarity', new Map())).toBe('Плитка Тем «Рідкість»');
  expect(controlName('mix-tile-quickQuestion')).toBe('Плитка Тем «Швидке питання»');
  expect(controlName('mix-quick-question-often')).toBe('Швидке запитання «Часто»');
});

test('an event has a Ukrainian name, an unknown one none', () => {
  expect(eventName('screenViewed')).toBe('Перегляд екрана');
  expect(eventName('sessionStarted')).toBe('Початок сесії');
  expect(eventName('$pageview')).toBeUndefined();
  expect(eventName('toString')).toBeUndefined();
});

test('every event of the Analytics catalogue has its own Ukrainian name', () => {
  const names = Object.keys(ANALYTICS_EVENT).map((event) => eventName(event));
  expect(names.filter((name) => name === undefined)).toEqual([]);
  expect(new Set(names).size).toBe(names.length);
});

test('an unknown screen has no name', () => {
  expect(screenName('/somewhere/new')).toBeUndefined();
});

test.each(['__proto__', 'constructor', 'toString'])(
  'a key named as what every object inherits, %s, has no name',
  (key) => {
    expect(screenName(key)).toBeUndefined();
    expect(controlName(key)).toBeUndefined();
    expect(controlName(`tab-${key}`)).toBeUndefined();
    expect(controlName(`settings-row-${key}`)).toBeUndefined();
    expect(controlName(`correction-types-${key}`, new Map())).toBe(`Тип виправлень «${key}»`);
    expect(pickModeName(key)).toBeUndefined();
    expect(stepName(key)).toBeUndefined();
    expect(settingName(key)).toBeUndefined();
    expect(settingValueName('theme', key, [])).toBeUndefined();
    expect(settingValueName(key, key, [])).toBeUndefined();
  },
);
