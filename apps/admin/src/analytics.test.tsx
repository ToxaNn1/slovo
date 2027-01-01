import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, onTestFinished, test, vi } from 'vitest';

import { periodDays } from './filters';
import { FIXTURES } from './mock/fixtures';
import { override, refusal } from './mock/handlers';
import { pick } from './mock/pick';
import { server } from './mock/server';
import { Admin } from './router';

/** The tabs of Аналітика, in their order. */
const TABS = [
  'Огляд',
  'Аудиторія',
  'Вміст',
  'Звички й поступ',
  'Ігри',
  'Екрани',
  'Онбординг і налаштування',
];

/** Opens Аналітика from the section links, on the tab named or on «Огляд». */
async function openAnalytics(tab = 'Огляд') {
  const user = userEvent.setup();
  render(<Admin />);
  const sections = within(await screen.findByRole('navigation', { name: 'Розділи' }));
  await user.click(sections.getByRole('link', { name: 'Аналітика' }));
  await screen.findByRole('region', { name: 'Аналітика' });
  if (tab !== 'Огляд') {
    await user.click(screen.getByRole('tab', { name: tab }));
  }
  const panel = await screen.findByRole('tabpanel', { name: tab });
  return { user, section: within(panel) };
}

/** Opens another tab of the Аналітика already open. */
async function openTab(user: ReturnType<typeof userEvent.setup>, tab: string) {
  await user.click(screen.getByRole('tab', { name: tab }));
  return within(await screen.findByRole('tabpanel', { name: tab }));
}

/** Records the paths of the admin API's Аналітика reads, from now on. */
function analyticsReads(): string[] {
  const reads: string[] = [];
  server.events.on('request:start', ({ request }) => {
    const { pathname } = new URL(request.url);
    if (/\/analytics\/|reader-counts|landing-visits|variants/.test(pathname))
      reads.push(pathname.slice(pathname.indexOf('/editions/')));
  });
  return reads;
}

const POSTHOG_DOWN = () =>
  refusal(503, {
    defined: true,
    code: 'ANALYTICS_UNAVAILABLE',
    status: 503,
    message: 'PostHog недоступний',
  });

const FETCHED_AT = '2026-11-07T11:58:00.000Z';

test('Аналітика shows its tabs in order, «Огляд» chosen first', async () => {
  await openAnalytics();
  expect(screen.getAllByRole('tab').map(({ textContent }) => textContent)).toEqual(TABS);
  expect(screen.getByRole('tab', { name: 'Огляд' }).getAttribute('aria-selected')).toBe('true');
});

test('«Огляд» draws the active people, the Відвідини and the time in the app, the same texts in both themes', async () => {
  const { user, section } = await openAnalytics();
  await screen.findByText(/^Останні дані за \d+ листопада, 13:58 · Аналітика$/);

  const active = within(await section.findByRole('figure', { name: 'Активні за днями' }));
  expect(active.getByText('07.11')).toBeDefined();
  expect(active.getByText('135')).toBeDefined();
  expect(section.getByText('Медіана відвідин: 4 хв 5 с')).toBeDefined();
  const time = within(section.getByRole('figure', { name: 'Час у застосунку' }));
  expect(time.getByText('07.11')).toBeDefined();
  expect(time.getByText('610')).toBeDefined();
  expect(time.getByText('У середньому 4,3 хв на активного читача за день')).toBeDefined();
  await section.findByRole('list', { name: 'Читачі' });

  const light = screen.getByRole('region', { name: 'Аналітика' }).textContent;
  await user.click(screen.getByRole('button', { name: /^owner@example\.com\s*Власник$/ }));
  await user.click(screen.getByRole('button', { name: 'Темна' }));
  expect(document.documentElement.dataset['theme']).toBe('dark');
  expect(screen.getByRole('region', { name: 'Аналітика' }).textContent).toBe(light);
});

test('«Огляд» shows the retention of each first-Visit week, a day not reached yet empty', async () => {
  const { section } = await openAnalytics();
  const card = within(await section.findByRole('figure', { name: 'Утримання' }));
  const rows = card
    .getAllByRole('row')
    .map((row) =>
      [...within(row).queryAllByRole('columnheader'), ...within(row).queryAllByRole('cell')].map(
        ({ textContent }) => textContent,
      ),
    );
  expect(rows).toEqual([
    ['Тиждень перших відвідин', 'Читачі', 'День 1', 'День 7', 'День 30'],
    ['26.10', '20', '50 %', '25 %', '0 %'],
    ['02.11', '8', '38 %', '', ''],
  ]);
});

test('«Огляд» shows the Entries seen in one Visit, and says it is an average', async () => {
  const { section } = await openAnalytics();
  const card = within(await section.findByRole('figure', { name: 'Записи за одні відвідини' }));
  expect(card.getByText('07.11')).toBeDefined();
  expect(card.getByText('У середньому 5,8 запису за одні відвідини')).toBeDefined();
  expect(
    card.getByText(
      'Середнє: переглянуті записи, поділені на відвідини, бо події не знають своїх відвідин',
    ),
  ).toBeDefined();
});

test.each([
  [1, 'У середньому 1 запис за одні відвідини'],
  [3, 'У середньому 3 записи за одні відвідини'],
  [4.04, 'У середньому 4 записи за одні відвідини'],
  [7, 'У середньому 7 записів за одні відвідини'],
  [21, 'У середньому 21 запис за одні відвідини'],
  [2.5, 'У середньому 2,5 запису за одні відвідини'],
])('«Огляд» says %s Entries a Visit with the Ukrainian plural', async (entriesPerVisit, line) => {
  server.use(
    override('analyticsOverview', () => ({ ...FIXTURES.analyticsOverview, entriesPerVisit })),
  );
  const { section } = await openAnalytics();
  const card = within(await section.findByRole('figure', { name: 'Записи за одні відвідини' }));
  expect(card.getByText(line)).toBeDefined();
});

test('«Огляд» shows the openings of the app by entry point, each with its share, the most first', async () => {
  const { section } = await openAnalytics();
  const card = within(await section.findByRole('figure', { name: 'Звідки відкривають' }));

  expect(card.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Іконка12060 % відкриттів',
    'Сповіщення5025 % відкриттів',
    'Віджет2010 % відкриттів',
    'Посилання на добірку105 % відкриттів',
  ]);
});

test('«Аудиторія» draws the devices, the app versions and the countries', async () => {
  const { section } = await openAnalytics('Аудиторія');

  expect(
    within(await section.findByRole('figure', { name: 'Пристрої' })).getByText('iPhone 15'),
  ).toBeDefined();
  expect(
    within(section.getByRole('figure', { name: 'Версії застосунку' })).getByText('1.0.0'),
  ).toBeDefined();
  const countries = within(section.getByRole('figure', { name: 'Країни' }));
  expect(countries.getByText('Україна')).toBeDefined();
  expect(countries.getByText('Оцінка за часовим поясом')).toBeDefined();
});

test('«Аудиторія» draws the readers by language, time zone, OS version and screen size', async () => {
  const { section } = await openAnalytics('Аудиторія');

  const cards = {
    Мови: ['українська', '125'],
    'Часові пояси': ['Europe/Warsaw', '25'],
    'Версії системи': ['iOS 17.6', '45'],
    'Розміри екрана': ['393×852', '80'],
  };
  for (const [name, texts] of Object.entries(cards)) {
    const card = within(await section.findByRole('figure', { name }));
    for (const text of texts) expect(card.getByText(text)).toBeDefined();
  }
});

test('«Аудиторія» draws the sign-ins by Sign-in method and the notifications', async () => {
  const { section } = await openAnalytics('Аудиторія');

  const signIns = within(await section.findByRole('figure', { name: 'Входи' }));
  expect(signIns.getByText('Код на пошту')).toBeDefined();
  expect(signIns.getByText('Apple')).toBeDefined();
  const permission = within(section.getByRole('figure', { name: 'Дозвіл на сповіщення' }));
  expect(permission.getByText('75 %')).toBeDefined();
  expect(permission.getByText('75 з 100, хто відповів')).toBeDefined();
  const opened = within(section.getByRole('figure', { name: 'Відкриті сповіщення' }));
  expect(opened.getByText('Слово')).toBeDefined();
  expect(opened.getByText('Вечірнє')).toBeDefined();
});

test('«Вміст» draws the marks of the Community Counters', async () => {
  const { section } = await openAnalytics('Вміст');

  const marks = within(await section.findByRole('list', { name: 'Позначки читачів' }));
  expect(marks.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Натиснули «Знаю»1200 · 78 % позначок',
    'Натиснули «Не знаю»340 · 22 % позначок',
    'Додали в Улюблене95',
  ]);
});

test('opening a tab reads only that tab', async () => {
  const reads = analyticsReads();
  const { user, section } = await openAnalytics();
  await section.findByRole('list', { name: 'Читачі' });
  await section.findByRole('figure', { name: 'Активні за днями' });
  expect(new Set(reads)).toEqual(
    new Set(['/editions/all/analytics/overview', '/editions/all/reader-counts']),
  );

  reads.length = 0;
  const games = await openTab(user, 'Ігри');
  await games.findByRole('figure', { name: 'Ігри' });
  expect(new Set(reads)).toEqual(
    new Set(['/editions/all/analytics/games', '/editions/all/analytics/pick-choices']),
  );

  reads.length = 0;
  const onboarding = await openTab(user, 'Онбординг і налаштування');
  await onboarding.findByRole('figure', { name: '«Як добре ти знаєш мову?»' });
  expect(new Set(reads)).toEqual(
    new Set(['/editions/all/analytics/onboarding', '/editions/all/analytics/onboarding-choices']),
  );
  server.events.removeAllListeners();
});

test('the tab survives a reload and stays when the Edition or the period changes, and its read follows them', async () => {
  window.history.replaceState(null, '', '/admin/analytics?tab=screens');
  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  const user = userEvent.setup();
  render(<Admin />);
  await screen.findByRole('tabpanel', { name: 'Екрани' });
  expect(screen.getByRole('tab', { name: 'Екрани' }).getAttribute('aria-selected')).toBe('true');

  await pick(user, await screen.findByRole('combobox', { name: 'Edition' }), 'Рідкісні слова');
  await user.click(
    within(screen.getByRole('group', { name: 'Період' })).getByRole('button', {
      name: 'Сьогодні',
    }),
  );
  const search = new URLSearchParams(window.location.search);
  expect([search.get('tab'), search.get('edition'), search.get('period')]).toEqual([
    'screens',
    'uk',
    '1d',
  ]);
  await screen.findByRole('tabpanel', { name: 'Екрани' });
  const { from, to } = periodDays('1d', new Date());
  await vi.waitFor(() => {
    expect(
      requests.some((url) =>
        url.includes(`/admin/editions/uk/analytics/screens?from=${from}&to=${to}`),
      ),
    ).toBe(true);
  });
  server.events.removeAllListeners();
});

test('every tab read from PostHog says so when PostHog is down', async () => {
  server.use(
    override('analyticsOverview', POSTHOG_DOWN),
    override('analyticsAudience', POSTHOG_DOWN),
    override('analyticsGames', POSTHOG_DOWN),
    override('analyticsScreens', POSTHOG_DOWN),
  );
  const { user } = await openAnalytics();
  for (const tab of ['Огляд', 'Аудиторія', 'Ігри', 'Екрани']) {
    const panel = await openTab(user, tab);
    expect(await panel.findByText('PostHog недоступний')).toBeDefined();
  }
});

test('every card says «Немає даних» when its read has no data', async () => {
  server.use(
    override('analyticsOverview', () => ({
      activeByDay: [],
      visitsByDay: [],
      medianVisitSeconds: 0,
      minutesByDay: [],
      minutesPerReader: null,
      retention: [],
      entriesPerVisit: null,
      entriesPerVisitByDay: [],
      openings: [],
      fetchedAt: FETCHED_AT,
    })),
    override('analyticsAudience', () => ({
      devices: [],
      appVersions: [],
      languages: [],
      timeZones: [],
      countries: [],
      osVersions: [],
      screenSizes: [],
      signIns: [],
      notificationPermission: null,
      notificationsOpened: [],
      fetchedAt: FETCHED_AT,
    })),
    override('analyticsGames', () => ({ games: [], fetchedAt: FETCHED_AT })),
    override('analyticsScreens', () => ({
      screens: [],
      features: [],
      taps: [],
      fetchedAt: FETCHED_AT,
    })),
    override('analyticsOnboarding', () => ({ answers: [], countedFrom: null })),
    override('analyticsContent', () => ({
      ...FIXTURES.analyticsContent,
      entries: { seen: [], listened: [], shared: [] },
      hardest: [],
    })),
    override('analyticsSearchNotFound', () => ({ words: [] })),
  );
  const cards: Readonly<Record<string, readonly string[]>> = {
    Огляд: [
      'Активні за днями',
      'Відвідини',
      'Час у застосунку',
      'Утримання',
      'Записи за одні відвідини',
      'Звідки відкривають',
    ],
    Аудиторія: [
      'Пристрої',
      'Версії застосунку',
      'Країни',
      'Мови',
      'Часові пояси',
      'Версії системи',
      'Розміри екрана',
      'Входи',
      'Дозвіл на сповіщення',
      'Відкриті сповіщення',
    ],
    Ігри: ['Ігри'],
    Екрани: ['Екрани', 'Функції', 'Дотики'],
    'Онбординг і налаштування': ['Відповіді анкети'],
    Вміст: [
      'Найчастіше переглядали',
      'Найчастіше слухали',
      'Найчастіше ділилися',
      'Найважчі слова в іграх',
      'Не знайдено в пошуку',
    ],
  };
  const { user } = await openAnalytics();
  for (const [tab, names] of Object.entries(cards)) {
    const panel = await openTab(user, tab);
    for (const name of names) {
      const card = within(await panel.findByRole('figure', { name }));
      expect(card.getByText('Немає даних')).toBeDefined();
    }
  }
  expect(screen.queryByText(/У середньому/)).toBeNull();
});

test('the median of the Відвідини says «Немає даних» when the period has no Відвідини', async () => {
  server.use(
    override('analyticsOverview', () => ({
      activeByDay: [],
      visitsByDay: [],
      medianVisitSeconds: 0,
      minutesByDay: [],
      minutesPerReader: null,
      retention: [],
      entriesPerVisit: null,
      entriesPerVisitByDay: [],
      openings: [],
      fetchedAt: FETCHED_AT,
    })),
  );
  const { section } = await openAnalytics();
  const visits = within(await section.findByRole('figure', { name: 'Відвідини' }));
  expect(visits.getByText('Медіана відвідин: Немає даних')).toBeDefined();
});

test('Аналітика says at once when the Counters, the answers, the Edition cards or the Variants are down', async () => {
  const down = () => refusal(500, { code: 'INTERNAL_SERVER_ERROR' });
  server.use(
    override('analyticsContent', down),
    override('analyticsOnboarding', down),
    override('editionCard', down),
    override('switches', down),
  );
  const { user, section } = await openAnalytics('Вміст');
  expect(await section.findByText('Лічильники спільноти недоступні')).toBeDefined();

  const onboarding = await openTab(user, 'Онбординг і налаштування');
  expect(await onboarding.findByText('Відповіді анкети недоступні')).toBeDefined();
  expect(await onboarding.findByText('Назви відповідей недоступні')).toBeDefined();

  const screens = await openTab(user, 'Екрани');
  expect(await screens.findByText('Варіанти недоступні')).toBeDefined();
});

test('«Огляд» counts the readers, each number with the one line saying what it counts', async () => {
  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  const { section } = await openAnalytics();
  const readers = within(await section.findByRole('list', { name: 'Читачі' }));

  expect(readers.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Зареєстровані312Читачі з SLOVO ID. Фільтр видання на це число не діє: тут усі SLOVO ID.',
    'Без реєстрації≥ 845Активні вчора, за повний день за Києвом, у PostHog мінус зареєстровані. Оцінка знизу: PostHog бачить лише тих, хто ділиться статистикою.',
    'iOS і Android1\u00a0021iOS136AndroidАктивні вчора, за повний день за Києвом, у PostHog на кожній платформі. Фільтр «Платформа» на це число не діє: тут обидві.',
    'Вимкнули статистику27Скільки разів «Ділитися анонімною статистикою» вимкнули за період. Кожне вимкнення окремо, а не скільки читачів мають її вимкненою зараз.',
    'Із синхронізацією198SLOVO ID із записами синхронізації у вибраних виданнях: це число йде за фільтром видання.',
  ]);
  expect(requests.some((url) => /\/admin\/editions\/all\/reader-counts\?.*from=/.test(url))).toBe(
    true,
  );
  server.events.removeAllListeners();
});

test('the PostHog counts say PostHog is down, and the other counts stay', async () => {
  server.use(
    override('readerCounts', () => ({
      registered: 312,
      unregisteredAtLeast: null,
      activeByPlatform: null,
      statisticsOff: 27,
      syncing: 198,
    })),
  );
  const { section } = await openAnalytics();
  const readers = within(await section.findByRole('list', { name: 'Читачі' }));
  const [registered, unregistered, byPlatform, switchOffs, syncing] =
    readers.getAllByRole('listitem');

  expect(registered?.textContent).toContain('312');
  expect(unregistered?.textContent).toContain('PostHog недоступний');
  expect(unregistered?.textContent).not.toContain('≥ 0');
  expect(byPlatform?.textContent).toContain('PostHog недоступний');
  expect(byPlatform?.textContent).not.toMatch(/\d/);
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
  const { section } = await openAnalytics('Онбординг і налаштування');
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
  expect(await answersOf('«Звідки ви дізналися про SLOVO?»')).toEqual([
    'TikTok3 · 75 %',
    'Від друзів1 · 25 %',
  ]);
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

// Ticket #2495: «Звідки ви дізналися про SLOVO?» beside the two questions.
const SOURCE = '«Звідки ви дізналися про SLOVO?»';

test('«Звідки ви дізналися?» comes after the two questions', async () => {
  const { section } = await openAnalytics('Онбординг і налаштування');
  await section.findByRole('figure', { name: SOURCE });
  const questions = section
    .getAllByRole('figure')
    .map((figure) => figure.getAttribute('aria-label') ?? '')
    .filter((label) => label.startsWith('«'));
  expect(questions).toEqual([
    '«Як добре ти знаєш мову?»',
    '«Навіщо тобі рідкісні слова?»',
    SOURCE,
    '«Скільки слів на день?»',
    '«Коли нагадати?»',
    '«Хто ви?» (старі версії застосунку)',
  ]);
});

test('«Звідки ви дізналися?» names the answer both stores share by neither of them', async () => {
  server.use(
    override('analyticsOnboarding', () => ({
      ...FIXTURES.analyticsOnboarding,
      answers: [{ question: 'source', answer: 'app-store', count: 2 }],
    })),
  );
  const { section } = await openAnalytics('Онбординг і налаштування');
  const source = await section.findByRole('figure', { name: SOURCE });
  expect(within(source).getByRole('listitem').textContent).toBe('Магазин застосунків2 · 100 %');
});

test('«Звідки ви дізналися?» says «Немає даних» while none of its answers came', async () => {
  server.use(
    override('analyticsOnboarding', () => ({
      ...FIXTURES.analyticsOnboarding,
      answers: FIXTURES.analyticsOnboarding.answers.filter(({ question }) => question !== 'source'),
    })),
  );
  const { section } = await openAnalytics('Онбординг і налаштування');
  const source = await section.findByRole('figure', { name: SOURCE });
  expect(source.textContent).toContain('Немає даних');
});

test('the top Words of each mark come as the Lemma and its readers, the most first, and say so when none is marked', async () => {
  const { section } = await openAnalytics('Вміст');
  await section.findByRole('list', { name: 'Найчастіше «Не знаю»' });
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

test('«Вміст» names the Entries most seen, listened to and shared, and the hardest Words with their share right, the most first', async () => {
  const { section } = await openAnalytics('Вміст');
  await section.findByRole('list', { name: 'Найчастіше переглядали' });
  const listOf = (label: string) =>
    within(section.getByRole('list', { name: label }))
      .getAllByRole('listitem')
      .map(({ textContent }) => textContent);

  expect(listOf('Найчастіше переглядали')).toEqual(['1обручик120', '2бити байдики80']);
  expect(listOf('Найчастіше слухали')).toEqual(['1обручик12']);
  expect(listOf('Найважчі слова в іграх')).toEqual([
    '1жмут20 % правильних · 10 відповідей',
    '2обручик75 % правильних · 40 відповідей',
  ]);
  const shared = within(section.getByRole('figure', { name: 'Найчастіше ділилися' }));
  expect(shared.getByText('Немає даних')).toBeDefined();
});

test('«Ігри» shows the Games of each mode by the Edition names', async () => {
  const { section } = await openAnalytics('Ігри');
  const games = within(await section.findByRole('figure', { name: 'Ігри' }));
  await games.findByText('Пари');
  expect(games.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Пари40завершено 32 · не завершено 8 · виграно 75 % · медіана 1 хв 36 с · разом 56 хв 20 с · у покинутих 4 хв 10 с',
    'Наголос12завершено 0 · не завершено 12 · разом 6 хв 50 с · у покинутих 6 хв 50 с',
  ]);
});

test('«Екрани» shows the screens, features and taps by their Ukrainian names, an unknown key muted, and the Variant result', async () => {
  const { section } = await openAnalytics('Екрани');

  const screens = within(await section.findByRole('figure', { name: 'Екрани' }));
  expect(screens.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Стрічка820',
    'Ігри260',
    'Профіль140',
    '/old-screen3',
  ]);
  expect(screens.getByText('/old-screen').className).toContain('text-muted-foreground');
  expect(screens.getByText('Стрічка').className).not.toContain('text-muted-foreground');

  const features = within(section.getByRole('figure', { name: 'Функції' }));
  expect(features.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Ціль дня90',
    'Відзнаки45',
    'oldFeature2',
  ]);
  expect(features.getByText('oldFeature').className).toContain('text-muted-foreground');

  const taps = within(section.getByRole('figure', { name: 'Дотики' }));
  expect(taps.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Головна120Категорія на головній «Природа і погода» 70 · Вкладка «Ігри» 50',
    'Ігри30Гра «Пари» 30',
  ]);
  // A Game Mode's control keeps the Edition's name of the mode, never its raw id.
  expect(taps.queryByText('game-mode-pairs')).toBeNull();
  expect(
    taps.getByText('Число в рядку: дотики на екрані; під ним кнопки, які натискають найчастіше'),
  ).toBeDefined();

  const variants = within(await section.findByRole('figure', { name: 'Варіанти gameTimed' }));
  expect(variants.getByText('a')).toBeDefined();
  expect(variants.getByText('61')).toBeDefined();
});

test('«Аудиторія» draws the landing site’s visits in «Лендинг»', async () => {
  const { section } = await openAnalytics('Аудиторія');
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
  const { section } = await openAnalytics('Аудиторія');
  const landing = within(await section.findByRole('region', { name: 'Лендинг' }));
  expect((await landing.findByRole('status')).textContent).toContain('Джерело не налаштовано');
});

test('«Лендинг» says Cloudflare is down', async () => {
  server.use(override('landingVisits', () => ({ state: 'unavailable' })));
  const { section } = await openAnalytics('Аудиторія');
  const landing = within(await section.findByRole('region', { name: 'Лендинг' }));
  expect(await landing.findByText('Cloudflare недоступний')).toBeDefined();
});

test('the Variants say they count all time, the period filter aside', async () => {
  const { section } = await openAnalytics('Екрани');
  const variants = within(await section.findByRole('figure', { name: 'Варіанти gameTimed' }));
  expect(variants.getByText(/^За весь час, фільтр періоду не діє/)).toBeDefined();
});

/** `YYYY-MM-DD` as the cards write a day. */
const dayOf = (iso: string) => iso.split('-').reverse().join('.');

test('the Counters and the answers read the period, from the day their counting starts', async () => {
  const periods: string[] = [];
  const counted = (url: string) => {
    const search = new URL(url).searchParams;
    periods.push(`${search.get('from') ?? ''}..${search.get('to') ?? ''}`);
    // Counted from the last day of the period, so the days before it have no counts.
    return search.get('to') ?? '';
  };
  server.use(
    override('analyticsContent', ({ request }) => ({
      ...FIXTURES.analyticsContent,
      countedFrom: counted(request.url),
    })),
    override('analyticsOnboarding', ({ request }) => ({
      ...FIXTURES.analyticsOnboarding,
      countedFrom: counted(request.url),
    })),
  );
  const { user } = await openAnalytics();
  const { from, to } = periodDays('7d', new Date());
  const startsOn = `Рахуємо з ${dayOf(to)}, раніших днів немає.`;

  const content = await openTab(user, 'Вміст');
  const counters = within(await content.findByRole('region', { name: 'Лічильники спільноти' }));
  expect(counters.getByText(startsOn)).toBeDefined();

  const onboarding = await openTab(user, 'Онбординг і налаштування');
  expect(await onboarding.findByText(startsOn)).toBeDefined();
  expect(periods).toEqual([`${from}..${to}`, `${from}..${to}`]);
});

test('the Counters and the answers say «Немає даних» for a period with nothing counted', async () => {
  server.use(
    override('analyticsContent', () => ({
      known: 0,
      unknown: 0,
      saved: 0,
      top: { known: [], unknown: [], saved: [] },
      entries: { seen: [], listened: [], shared: [] },
      hardest: [],
      countedFrom: '2026-11-01',
    })),
    override('analyticsOnboarding', () => ({ answers: [], countedFrom: null })),
  );
  const { user } = await openAnalytics();

  const content = await openTab(user, 'Вміст');
  const counters = await content.findByRole('figure', { name: 'Лічильники спільноти' });
  expect(within(counters).getByText('Немає даних')).toBeDefined();
  expect(content.queryByText(/^Рахуємо з/)).toBeNull();
  // An empty card takes a place in the grid of its siblings, not the whole row.
  const read = content.getByRole('region', { name: 'Що читають' });
  expect(read.contains(counters)).toBe(true);
  expect(read.contains(await content.findByRole('figure', { name: 'Не знайдено в пошуку' }))).toBe(
    true,
  );

  const onboarding = await openTab(user, 'Онбординг і налаштування');
  const answers = await onboarding.findByRole('figure', { name: 'Відповіді анкети' });
  expect(within(answers).getByText('Немає даних')).toBeDefined();
  expect(answers.parentElement?.className).toContain('grid-cols-12');
  expect(answers.className).toContain('col-span-12');
});

test('the Variants and «Лендинг» name when their data was read, with the day when not today', async () => {
  const { user, section } = await openAnalytics('Екрани');
  const variants = within(await section.findByRole('figure', { name: 'Варіанти gameTimed' }));
  expect(variants.getByText(/Останні дані за 8 листопада, 13:58/)).toBeDefined();

  const audience = await openTab(user, 'Аудиторія');
  const landing = within(await audience.findByRole('region', { name: 'Лендинг' }));
  expect(await landing.findByText(/Останні дані за 8 листопада, 13:58/)).toBeDefined();
});

/** The rows of a card of «Вміст», each its text. */
async function rowsOf(section: Awaited<ReturnType<typeof openAnalytics>>['section'], card: string) {
  const figure = within(await section.findByRole('figure', { name: card }));
  return figure.getAllByRole('listitem').map(({ textContent }) => textContent);
}

/** The cards of «Вміст» read from PostHog, by their names. */
const CONTENT_USE_CARDS = [
  'Знаю і Не знаю за рідкістю',
  'Знаю і Не знаю за категоріями',
  'Знаю і Не знаю за видами записів',
  'Вимова',
  'Вимова за голосами',
  'Історія слова',
  'Додали в Улюблене',
  'Прибрали з Улюбленого',
  'Поширені картки',
  'Пошук без результатів',
];

test('«Вміст» shows Known against Unknown by Rarity, by Category and by Entry kind, each with the share Known', async () => {
  const { section } = await openAnalytics('Вміст');

  expect(await rowsOf(section, 'Знаю і Не знаю за рідкістю')).toEqual([
    'Рідкість 1100Знаю 90 · Не знаю 10 · 90 % знають',
    'Рідкість 440Знаю 10 · Не знаю 30 · 25 % знають',
    'Без рідкості3Знаю 3 · Не знаю 0 · 100 % знають',
  ]);
  expect(await rowsOf(section, 'Знаю і Не знаю за категоріями')).toEqual([
    'Емоції та характер80Знаю 40 · Не знаю 40 · 50 % знають',
  ]);
  expect(await rowsOf(section, 'Знаю і Не знаю за видами записів')).toEqual([
    'Слова140Знаю 100 · Не знаю 40 · 71 % знають',
    'Ідіоми3Знаю 3 · Не знаю 0 · 100 % знають',
  ]);
});

test('«Вміст» shows the uses by Entry kind, the Share Cards by kind and the searches with no result by query length', async () => {
  const { section } = await openAnalytics('Вміст');

  expect(await rowsOf(section, 'Вимова')).toEqual(['Слова30', 'Ідіоми2']);
  expect(await rowsOf(section, 'Історія слова')).toEqual(['Слова5']);
  expect(await rowsOf(section, 'Додали в Улюблене')).toEqual(['Слова7']);
  expect(await rowsOf(section, 'Прибрали з Улюбленого')).toEqual(['Слова1']);
  expect(await rowsOf(section, 'Поширені картки')).toEqual(['Картка слова6', 'Серія1']);
  expect(await rowsOf(section, 'Пошук без результатів')).toEqual(['3 літери8', '12 літер1']);
});

test('«Вміст» shows the pronunciation plays by Narrator Voice, by the names the Edition card gives', async () => {
  const { section } = await openAnalytics('Вміст');

  expect(await rowsOf(section, 'Вимова за голосами')).toEqual(['Тарас12', 'Соломія3']);
});

test('every card of «Вміст» from PostHog says «Немає даних» when its event never came', async () => {
  server.use(
    override('analyticsContentUse', () => ({
      marksByRarity: [],
      marksByCategory: [],
      marksByEntryKind: [],
      pronunciations: [],
      pronunciationsByNarratorVoice: [],
      historyOpens: [],
      favoritesAdded: [],
      favoritesRemoved: [],
      shares: [],
      searchesWithoutResult: [],
      fetchedAt: FETCHED_AT,
    })),
  );
  const { section } = await openAnalytics('Вміст');
  for (const name of CONTENT_USE_CARDS) {
    const card = within(await section.findByRole('figure', { name }));
    expect(card.getByText('Немає даних')).toBeDefined();
    expect(card.queryByText('0')).toBeNull();
  }
});

test('«Вміст» says PostHog is down, and the Community Counters stay', async () => {
  server.use(override('analyticsContentUse', POSTHOG_DOWN));
  const { section } = await openAnalytics('Вміст');
  expect(await section.findByText('PostHog недоступний')).toBeDefined();
  expect(await section.findByRole('list', { name: 'Позначки читачів' })).toBeDefined();
  expect(section.queryByRole('figure', { name: 'Вимова' })).toBeNull();
});

test('«Вміст» reads its own procedures only, over the Edition and the period', async () => {
  const reads = analyticsReads();
  const { user, section } = await openAnalytics();
  await section.findByRole('figure', { name: 'Активні за днями' });
  reads.length = 0;
  const content = await openTab(user, 'Вміст');
  await content.findByRole('figure', { name: 'Вимова' });
  expect(new Set(reads)).toEqual(
    new Set([
      '/editions/all/analytics/content',
      '/editions/all/analytics/content-use',
      '/editions/all/analytics/favorites-adds',
      '/editions/all/analytics/search-not-found',
    ]),
  );
  server.events.removeAllListeners();
});

test('«Вміст» reads PostHog over the Edition and the period chosen', async () => {
  window.history.replaceState(null, '', '/admin/analytics?tab=content&edition=uk&period=1d');
  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  render(<Admin />);
  await screen.findByRole('tabpanel', { name: 'Вміст' });
  const { from, to } = periodDays('1d', new Date());
  await vi.waitFor(() => {
    expect(
      requests.some((url) =>
        url.includes(`/admin/editions/uk/analytics/content-use?from=${from}&to=${to}`),
      ),
    ).toBe(true);
  });
  server.events.removeAllListeners();
});

test('«Вміст» lists the Words Search did not find with how often, the most first, over the Edition and the period chosen', async () => {
  window.history.replaceState(null, '', '/admin/analytics?tab=content&edition=uk&period=1d');
  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  render(<Admin />);
  const panel = within(await screen.findByRole('tabpanel', { name: 'Вміст' }));
  const list = within(await panel.findByRole('list', { name: 'Не знайдено в пошуку' }));

  expect(list.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    '1жмуток14',
    '2обручик3',
  ]);
  const { from, to } = periodDays('1d', new Date());
  expect(
    requests.some((url) =>
      url.includes(`/admin/editions/uk/analytics/search-not-found?from=${from}&to=${to}`),
    ),
  ).toBe(true);
  server.events.removeAllListeners();
});

test('«Вміст» says when the Words not found are unavailable, and the Community Counters stay', async () => {
  server.use(
    override('analyticsSearchNotFound', () => refusal(500, { code: 'INTERNAL_SERVER_ERROR' })),
  );
  const { section } = await openAnalytics('Вміст');

  expect(await section.findByText('Ненайдені слова недоступні')).toBeDefined();
  expect(await section.findByRole('list', { name: 'Найчастіше переглядали' })).toBeDefined();
});

/** What a card of the backend's own tables says while the readers filter is not «Усі». */
const READERS_OFF = 'Рахує всіх читачів: фільтр «Читачі» тут не діє';

test('every PostHog read of every tab asks for the readers and the platform chosen, and the reads of the backend’s own tables do not', async () => {
  window.history.replaceState(null, '', '/admin/analytics?readers=signedOut&platform=android');
  const requests: URL[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(new URL(request.url));
  });
  const user = userEvent.setup();
  render(<Admin />);
  await screen.findByRole('tabpanel', { name: 'Огляд' });
  for (const tab of TABS.slice(1)) {
    const panel = await openTab(user, tab);
    await panel.findAllByText(/Останні дані|Немає даних|\d/);
  }
  await vi.waitFor(() => {
    const read = (part: string) => requests.filter(({ pathname }) => pathname.endsWith(part));
    for (const posthog of [
      '/analytics/overview',
      '/analytics/audience',
      '/analytics/content-use',
      '/analytics/habits',
      '/analytics/snapshots',
      '/analytics/games',
      '/analytics/screens',
      '/analytics/onboarding-choices',
    ]) {
      expect(read(posthog).length, posthog).toBeGreaterThan(0);
      expect(
        read(posthog).map(({ searchParams }) => [
          searchParams.get('readers'),
          searchParams.get('platform'),
        ]),
        posthog,
      ).toEqual(read(posthog).map(() => ['signedOut', 'android']));
    }
    const variants = requests.filter(({ pathname }) => pathname.endsWith('/variants'));
    expect(variants.length).toBeGreaterThan(0);
    expect(
      variants.map(({ searchParams }) => [
        searchParams.get('readers'),
        searchParams.get('platform'),
      ]),
    ).toEqual(variants.map(() => ['signedOut', 'android']));
    for (const own of ['/reader-counts', '/analytics/content', '/analytics/onboarding']) {
      expect(read(own).length, own).toBeGreaterThan(0);
      expect(
        read(own).map(
          ({ searchParams }) => searchParams.has('readers') || searchParams.has('platform'),
        ),
      ).toEqual(read(own).map(() => false));
    }
  });
  server.events.removeAllListeners();
});

test('«Усі» asks the PostHog reads as before, with no readers named', async () => {
  const requests: URL[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(new URL(request.url));
  });
  const { section } = await openAnalytics();
  await section.findByRole('figure', { name: 'Активні за днями' });
  const overview = requests.filter(({ pathname }) => pathname.endsWith('/analytics/overview'));
  expect(overview.length).toBeGreaterThan(0);
  expect(
    overview.map(({ searchParams }) => searchParams.has('readers') || searchParams.has('platform')),
  ).toEqual(overview.map(() => false));
  expect(screen.queryByText(READERS_OFF)).toBeNull();
  server.events.removeAllListeners();
});

test('a card with no event of the readers chosen says «Немає даних», never 0', async () => {
  server.use(
    override('analyticsGames', ({ request }) =>
      new URL(request.url).searchParams.get('readers') === 'signedIn'
        ? { games: [], fetchedAt: FETCHED_AT }
        : FIXTURES.analyticsGames,
    ),
  );
  const { user, section } = await openAnalytics('Ігри');
  const games = within(await section.findByRole('figure', { name: 'Ігри' }));
  await games.findAllByText(/\d/);

  await user.click(
    within(screen.getByRole('group', { name: 'Читачі' })).getByRole('button', { name: 'Увійшли' }),
  );
  const none = await section.findByRole('figure', { name: 'Ігри' });
  await within(none).findByText('Немає даних');
});

test('the cards of the backend’s own tables say the readers filter does not reach them', async () => {
  window.history.replaceState(null, '', '/admin/analytics?readers=signedIn');
  const user = userEvent.setup();
  render(<Admin />);
  const overview = within(await screen.findByRole('tabpanel', { name: 'Огляд' }));
  await overview.findByRole('list', { name: 'Читачі' });
  expect(overview.getAllByText(READERS_OFF).length).toBeGreaterThan(0);

  const content = await openTab(user, 'Вміст');
  const counters = await content.findByRole('region', { name: 'Лічильники спільноти' });
  expect(within(counters).getByText(READERS_OFF)).toBeDefined();

  const onboarding = await openTab(user, 'Онбординг і налаштування');
  const answers = await onboarding.findByRole('region', { name: 'Відповіді анкети' });
  expect(within(answers).getByText(READERS_OFF)).toBeDefined();
});

test('the cards of the backend’s own tables say which of the readers and platform filters do not reach them', async () => {
  window.history.replaceState(null, '', '/admin/analytics?platform=ios');
  const { unmount } = render(<Admin />);
  const overview = within(await screen.findByRole('tabpanel', { name: 'Огляд' }));
  await overview.findByRole('list', { name: 'Читачі' });
  expect(
    overview.getAllByText('Рахує обидві платформи: фільтр «Платформа» тут не діє').length,
  ).toBeGreaterThan(0);
  expect(overview.queryByText(READERS_OFF)).toBeNull();
  unmount();

  window.history.replaceState(null, '', '/admin/analytics?readers=signedIn&platform=android');
  render(<Admin />);
  const both = within(await screen.findByRole('tabpanel', { name: 'Огляд' }));
  await both.findByRole('list', { name: 'Читачі' });
  expect(
    both.getAllByText(
      'Рахує всіх читачів обох платформ: фільтри «Читачі» і «Платформа» тут не діють',
    ).length,
  ).toBeGreaterThan(0);
});

test('«Лендинг» counts the site’s visitors, so it carries no readers note while the reader cards do', async () => {
  window.history.replaceState(null, '', '/admin/analytics?readers=signedIn');
  const user = userEvent.setup();
  render(<Admin />);
  const overview = within(await screen.findByRole('tabpanel', { name: 'Огляд' }));
  await overview.findByRole('list', { name: 'Читачі' });
  expect(overview.getAllByText(READERS_OFF).length).toBeGreaterThan(0);

  const audience = await openTab(user, 'Аудиторія');
  const landing = within(await audience.findByRole('region', { name: 'Лендинг' }));
  await landing.findByRole('list', { name: 'Лендинг за період' });
  expect(landing.queryByText(READERS_OFF)).toBeNull();
});

test('the tab chosen scrolls into view in the tab row, which scrolls on a phone', async () => {
  const scrolled: Element[] = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  onTestFinished(() => {
    Element.prototype.scrollIntoView = () => undefined;
  });
  window.history.replaceState(null, '', '/admin/analytics?tab=onboarding');
  render(<Admin />);
  const tab = await screen.findByRole('tab', { name: 'Онбординг і налаштування' });

  expect(scrolled).toContain(tab);
});

test('a value named as what every object inherits is shown as it came, on every tab that names values', async () => {
  const rows = [{ key: '__proto__', count: 5 }];
  server.use(
    override('analyticsOverview', () => ({ ...FIXTURES.analyticsOverview, openings: rows })),
    override('analyticsAudience', () => ({
      ...FIXTURES.analyticsAudience,
      signIns: rows,
      notificationsOpened: rows,
    })),
    override('analyticsContentUse', () => ({ ...FIXTURES.analyticsContentUse, shares: rows })),
    override('analyticsHabits', () => ({ ...FIXTURES.analyticsHabits, reviewAnswers: rows })),
    override('analyticsScreens', () => ({ ...FIXTURES.analyticsScreens, screens: rows })),
  );
  const { user, section } = await openAnalytics();
  expect(await section.findAllByText('__proto__')).toHaveLength(1);
  for (const [tab, times] of [
    ['Аудиторія', 2],
    ['Вміст', 1],
    ['Звички й поступ', 1],
    ['Екрани', 1],
  ] as const) {
    const opened = await openTab(user, tab);
    expect(await opened.findAllByText('__proto__'), tab).toHaveLength(times);
  }
});
