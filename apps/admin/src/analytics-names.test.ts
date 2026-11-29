import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { FEATURE_SWITCHES } from '@slovo/contracts';
import { expect, test } from 'vitest';

import { controlName, featureName, screenName } from './analytics-names';

/** The app's own routes folder (apps/admin/turbo.json names it in the test's inputs). */
const appRoutes = join(import.meta.dirname, '../../mobile/src/app');

/**
 * Every screen route of the app as `ScreenViews` names it: the file's path
 * under `app`, an `index` the folder itself, layouts and native intents none.
 */
function screenRoutes(): string[] {
  return readdirSync(appRoutes, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx'))
    .map((file) => file.replace(/\\/g, '/').replace(/\.tsx$/, ''))
    .filter((file) => !file.split('/').some((part) => part.startsWith('_') || part.startsWith('+')))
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

test('an unknown screen has no name', () => {
  expect(screenName('/somewhere/new')).toBeUndefined();
});
