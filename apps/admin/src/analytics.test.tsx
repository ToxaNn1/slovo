import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { periodDays } from './filters';
import { override, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

async function openAnalytics() {
  const user = userEvent.setup();
  render(<Admin />);
  const sections = within(await screen.findByRole('navigation', { name: 'Розділи' }));
  await user.click(sections.getByRole('link', { name: 'Аналітика' }));
  const section = await screen.findByRole('region', { name: 'Аналітика' });
  await screen.findByText(/^Останні дані за \d+ листопада, 13:58 · Аналітика$/);
  return { user, section: within(section) };
}

test('Аналітика draws the fixtures, the Counters and the Variant result, with the same texts in both themes', async () => {
  const { user, section } = await openAnalytics();

  const active = within(section.getByRole('figure', { name: 'Активні за днями' }));
  expect(active.getByText('07.11')).toBeDefined();
  expect(active.getByText('135')).toBeDefined();
  expect(section.getByText('Медіана відвідин: 4 хв 5 с')).toBeDefined();
  expect(
    within(section.getByRole('figure', { name: 'Пристрої' })).getByText('iPhone 15'),
  ).toBeDefined();
  expect(
    within(section.getByRole('figure', { name: 'Версії застосунку' })).getByText('1.0.0'),
  ).toBeDefined();
  expect(
    within(section.getByRole('figure', { name: 'Країни' })).getByText('Немає даних'),
  ).toBeDefined();

  const marks = within(section.getByRole('list', { name: 'Позначки читачів' }));
  expect(marks.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Натиснули «Знаю»1200 · 78 % позначок',
    'Натиснули «Не знаю»340 · 22 % позначок',
    'Додали в Улюблене95',
  ]);

  const variants = within(await section.findByRole('figure', { name: 'Варіанти gameTimed' }));
  expect(variants.getByText('a')).toBeDefined();
  expect(variants.getByText('61')).toBeDefined();

  const light = screen.getByRole('region', { name: 'Аналітика' }).textContent;
  await user.click(screen.getByRole('button', { name: /^owner@example\.com\s*Власник$/ }));
  await user.click(screen.getByRole('button', { name: 'Темна' }));
  expect(document.documentElement.dataset['theme']).toBe('dark');
  expect(screen.getByRole('region', { name: 'Аналітика' }).textContent).toBe(light);
});

test('Аналітика says PostHog is down when its read fails', async () => {
  server.use(
    override('analytics', () =>
      refusal(503, {
        defined: true,
        code: 'ANALYTICS_UNAVAILABLE',
        status: 503,
        message: 'PostHog недоступний',
      }),
    ),
  );
  const user = userEvent.setup();
  render(<Admin />);
  const sections = within(await screen.findByRole('navigation', { name: 'Розділи' }));
  await user.click(sections.getByRole('link', { name: 'Аналітика' }));

  expect(await screen.findByText('PostHog недоступний')).toBeDefined();
});

test('Аналітика says at once when the Counters, the Edition cards or the Variants are down', async () => {
  const down = () => refusal(500, { code: 'INTERNAL_SERVER_ERROR' });
  server.use(override('counters', down), override('editionCard', down), override('switches', down));
  const { section } = await openAnalytics();

  expect(await section.findByText('Лічильники спільноти недоступні')).toBeDefined();
  expect(section.getByText('Назви відповідей недоступні')).toBeDefined();
  expect(section.getByText('Варіанти недоступні')).toBeDefined();
});

test('Аналітика counts the readers, each number with the one line saying what it counts', async () => {
  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  const { section } = await openAnalytics();
  const readers = within(await section.findByRole('list', { name: 'Читачі' }));

  expect(readers.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Зареєстровані312Читачі з SLOVO ID. Фільтр видання на це число не діє: тут усі SLOVO ID.',
    'Без реєстрації, щонайменше≥ 845Активні вчора, за повний день за Києвом, у PostHog мінус зареєстровані. Оцінка знизу: PostHog бачить лише тих, хто ділиться статистикою.',
    'Вимкнули статистику27Скільки разів «Ділитися анонімною статистикою» вимкнули за період. Кожне вимкнення окремо, а не скільки читачів мають її вимкненою зараз.',
    'Із синхронізацією198SLOVO ID із записами синхронізації у вибраних виданнях: це число йде за фільтром видання.',
  ]);
  expect(requests.some((url) => /\/admin\/editions\/all\/reader-counts\?.*from=/.test(url))).toBe(
    true,
  );
  server.events.removeAllListeners();
});

test('the unregistered estimate says PostHog is down, and the other counts stay', async () => {
  server.use(
    override('readerCounts', () => ({
      registered: 312,
      unregisteredAtLeast: null,
      statisticsOff: 27,
      syncing: 198,
    })),
  );
  const { section } = await openAnalytics();
  const readers = within(await section.findByRole('list', { name: 'Читачі' }));
  const [registered, unregistered, switchOffs, syncing] = readers.getAllByRole('listitem');

  expect(registered?.textContent).toContain('312');
  expect(unregistered?.textContent).toContain('PostHog недоступний');
  expect(unregistered?.textContent).not.toContain('≥ 0');
  expect(switchOffs?.textContent).toContain('27');
  expect(syncing?.textContent).toContain('198');
});

test('the reader counts say they are unavailable when their read fails', async () => {
  server.use(override('readerCounts', () => refusal(500, { message: 'down' })));
  const { section } = await openAnalytics();

  expect(await section.findByText('Кількість читачів недоступна')).toBeDefined();
  expect(section.queryByRole('list', { name: 'Читачі' })).toBeNull();
});

test('a period reads its days up to today, in Kyiv', () => {
  const now = new Date('2026-11-08T23:30:00.000Z');
  expect(periodDays('7d', now)).toEqual({ from: '2026-11-03', to: '2026-11-09' });
  expect(periodDays('1d', now)).toEqual({ from: '2026-11-09', to: '2026-11-09' });
});

test('the questionnaire answers come grouped per question, in Ukrainian, with counts and shares', async () => {
  const { section } = await openAnalytics();
  const answersOf = async (question: string) =>
    within(await section.findByRole('figure', { name: question }))
      .getAllByRole('listitem')
      .map(({ textContent }) => textContent);

  expect(await answersOf('«Як добре ти знаєш мову?»')).toEqual([
    'Добре12 · 71 %',
    'Не знаю4 · 24 %',
    'expert1 · 6 %',
  ]);
  expect(section.getByText('Відповіли 17 разів')).toBeDefined();
  expect(await answersOf('«Навіщо тобі рідкісні слова?»')).toEqual(['Грати зі словами5 · 100 %']);
  expect(await answersOf('«Скільки слів на день?»')).toEqual([
    '10 слів на день6 · 75 %',
    'Без цілі (крок пропущено)2 · 25 %',
  ]);
  expect(await answersOf('«Коли нагадати?»')).toEqual([
    'Зранку, 09:003 · 75 %',
    'Без нагадувань1 · 25 %',
  ]);
  expect(await answersOf('«Хто ви?» (старі версії застосунку)')).toEqual(['student2 · 100 %']);
});

test('the top Words of each mark come as the Lemma and its readers, the most first, and say so when none is marked', async () => {
  const { section } = await openAnalytics();
  const topOf = (label: string) =>
    within(section.getByRole('list', { name: label }))
      .getAllByRole('listitem')
      .map(({ textContent }) => textContent);

  expect(topOf('Найчастіше «Не знаю»')).toEqual(['1обручик41', '2жмут17']);
  expect(topOf('Найчастіше «Знаю»')).toEqual(['1весна300']);
  expect(section.getByRole('figure', { name: 'Найчастіше в Улюбленому' }).textContent).toContain(
    'Ще ніхто не додав',
  );
});

test('Аналітика shows the time in the app, the Games of each mode by the Edition names, and the screens, features and taps by their Ukrainian names, an unknown key muted', async () => {
  const { section } = await openAnalytics();

  const time = within(section.getByRole('figure', { name: 'Час у застосунку' }));
  expect(time.getByText('07.11')).toBeDefined();
  expect(time.getByText('610')).toBeDefined();
  expect(time.getByText('У середньому 4,3 хв на активного читача за день')).toBeDefined();

  const games = within(section.getByRole('figure', { name: 'Ігри' }));
  expect(games.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Пари40завершено 32 · не завершено 8 · виграно 75 % · медіана 1 хв 36 с · разом 56 хв 20 с · у покинутих 4 хв 10 с',
    'Наголос12завершено 0 · не завершено 12 · разом 6 хв 50 с · у покинутих 6 хв 50 с',
  ]);

  const screens = within(section.getByRole('figure', { name: 'Екрани' }));
  expect(screens.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Стрічка820',
    'Ігри260',
    'Профіль140',
    '/old-screen3',
  ]);
  expect(screens.getByText('/old-screen').className).toContain('text-muted-foreground');
  expect(screens.getByText('Стрічка').className).not.toContain('text-muted-foreground');
  expect(screens.queryByText(/Дотики не записуються/)).toBeNull();

  const features = within(section.getByRole('figure', { name: 'Функції' }));
  expect(features.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Ціль дня90',
    'Відзнаки45',
    'oldFeature2',
  ]);
  expect(features.getByText('oldFeature').className).toContain('text-muted-foreground');

  const taps = within(section.getByRole('figure', { name: 'Дотики' }));
  expect(taps.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Головна120Категорія на головній 70 · Вкладка «Ігри» 50',
    'Ігри30game-mode-pairs 30',
  ]);
  expect(taps.getByText('game-mode-pairs').className).toContain('font-mono');
  expect(
    taps.getByText('Число в рядку: дотики на екрані; під ним кнопки, які натискають найчастіше'),
  ).toBeDefined();
});

test('Аналітика says «Немає даних» for the time, the Games, the screens, the features and the taps when none came', async () => {
  server.use(
    override('analytics', () => ({
      activeByDay: [],
      visitsByDay: [],
      medianVisitSeconds: 0,
      devices: [],
      appVersions: [],
      minutesByDay: [],
      minutesPerReader: null,
      games: [],
      screens: [],
      features: [],
      taps: [],
      fetchedAt: '2026-11-07T11:58:00.000Z',
    })),
  );
  const { section } = await openAnalytics();

  for (const name of ['Час у застосунку', 'Ігри', 'Екрани', 'Функції', 'Дотики']) {
    expect(within(section.getByRole('figure', { name })).getByText('Немає даних')).toBeDefined();
  }
  expect(section.queryByText(/У середньому/)).toBeNull();
});

test('Аналітика draws the landing site’s visits in «Лендинг»', async () => {
  const { section } = await openAnalytics();
  const landing = within(await section.findByRole('region', { name: 'Лендинг' }));

  const totals = within(await landing.findByRole('list', { name: 'Лендинг за період' }));
  expect(totals.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Відвідини50',
    'Перегляди сторінок150',
  ]);
  expect(
    within(landing.getByRole('figure', { name: 'Відвідини за днями' })).getByText('07.11'),
  ).toBeDefined();
  expect(
    within(landing.getByRole('figure', { name: 'Сторінки' })).getByText('/privacy'),
  ).toBeDefined();
  const referrers = within(landing.getByRole('figure', { name: 'Звідки приходять' }));
  expect(referrers.getByText('google.com')).toBeDefined();
  expect(referrers.getByText('Напряму')).toBeDefined();
  expect(
    within(landing.getByRole('figure', { name: 'Країни відвідувачів' })).getByText('Україна'),
  ).toBeDefined();
});

test('«Лендинг» says when its source is not set up', async () => {
  server.use(override('landingVisits', () => ({ state: 'off' })));
  const { section } = await openAnalytics();
  const landing = within(await section.findByRole('region', { name: 'Лендинг' }));
  expect((await landing.findByRole('status')).textContent).toContain('Джерело не налаштовано');
});

test('«Лендинг» says Cloudflare is down', async () => {
  server.use(override('landingVisits', () => ({ state: 'unavailable' })));
  const { section } = await openAnalytics();
  const landing = within(await section.findByRole('region', { name: 'Лендинг' }));
  expect(await landing.findByText('Cloudflare недоступний')).toBeDefined();
});

test('the Variants and the Counters say they count all time, the period filter aside', async () => {
  const { section } = await openAnalytics();
  const variants = within(await section.findByRole('figure', { name: 'Варіанти gameTimed' }));
  expect(variants.getByText(/^За весь час, фільтр періоду не діє/)).toBeDefined();
  const counters = within(await section.findByRole('region', { name: 'Лічильники спільноти' }));
  expect(counters.getByText('За весь час, фільтр періоду не діє.')).toBeDefined();
});

test('the Variants and «Лендинг» name when their data was read, with the day when not today', async () => {
  const { section } = await openAnalytics();
  const variants = within(await section.findByRole('figure', { name: 'Варіанти gameTimed' }));
  expect(variants.getByText(/Останні дані за 8 листопада, 13:58/)).toBeDefined();
  const landing = within(await section.findByRole('region', { name: 'Лендинг' }));
  expect(await landing.findByText(/Останні дані за 8 листопада, 13:58/)).toBeDefined();
});
