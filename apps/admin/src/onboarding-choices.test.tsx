import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { DEFAULT_PERIOD, periodDays } from './filters';
import { override, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

const FETCHED_AT = '2026-11-07T11:58:00.000Z';

/** Opens «Онбординг і налаштування» of the Аналітика. */
async function openOnboarding() {
  const user = userEvent.setup();
  render(<Admin />);
  const sections = within(await screen.findByRole('navigation', { name: 'Розділи' }));
  await user.click(sections.getByRole('link', { name: 'Аналітика' }));
  await screen.findByRole('region', { name: 'Аналітика' });
  await user.click(screen.getByRole('tab', { name: 'Онбординг і налаштування' }));
  return {
    user,
    section: within(await screen.findByRole('tabpanel', { name: 'Онбординг і налаштування' })),
  };
}

/** The rows of a card, each as its text reads. */
async function rowsOf(
  section: Awaited<ReturnType<typeof openOnboarding>>['section'],
  card: string,
) {
  return within(await section.findByRole('figure', { name: card }))
    .getAllByRole('listitem')
    .map(({ textContent }) => textContent);
}

/** Records the admin API's reads of the funnel, the settings and the NPS, from now on. */
function choicesReads(): URL[] {
  const reads: URL[] = [];
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url);
    if (url.pathname.includes('/analytics/onboarding-choices')) reads.push(url);
  });
  return reads;
}

test('the funnel shows every step in Ukrainian with its readers and the share lost, and the share who skipped', async () => {
  const { section } = await openOnboarding();

  expect(await rowsOf(section, 'Воронка онбордингу')).toEqual([
    'Вітання100втратили 20 %',
    'Статистика80втратили 25 %',
    'Рівень60втратили 17 %',
    'Тест рідкісності20',
    'Навіщо50втратили 20 %',
    'newStep5',
  ]);
  const funnel = within(section.getByRole('figure', { name: 'Воронка онбордингу' }));
  expect(funnel.getByText('Завершили 40 · пропуском 10 % тих, хто почав')).toBeDefined();
});

test('the settings card names each setting and value as the app does, the Narrator Voices by their names, an unknown value as it came', async () => {
  const { section } = await openOnboarding();
  const card = within(await section.findByRole('figure', { name: 'Вибір у налаштуваннях' }));
  const setting = (name: string) =>
    within(card.getByRole('list', { name }))
      .getAllByRole('listitem')
      .map(({ textContent }) => textContent);

  expect(setting('Тема')).toEqual(['Темна7', 'Системна2']);
  expect(setting('Шрифт і розмір')).toEqual(['Більший3']);
  expect(setting('Голос диктора')).toEqual(['Тарас3', 'marta1', 'Оксана1']);
  expect(setting('Без лічильників')).toEqual(['Увімкнено4']);
  expect(setting('Перевір себе')).toEqual(['Вимкнено1']);
  expect(setting('Вібрація')).toEqual(['Немає даних']);
  expect(setting('Звуки')).toEqual(['Вимкнено2', 'loud1']);
  expect(card.getByText('marta')).toBeDefined();
});

test('the NPS card shows every score and the NPS', async () => {
  const { section } = await openOnboarding();
  const card = within(await section.findByRole('figure', { name: 'NPS' }));

  expect(card.getByText('NPS 40')).toBeDefined();
  expect(card.getByText('10 відповідей')).toBeDefined();
  expect(
    within(card.getByRole('list', { name: 'Оцінки' }))
      .getAllByRole('listitem')
      .map(({ textContent }) => textContent),
  ).toEqual(['00', '10', '20', '32', '40', '50', '60', '72', '80', '91', '105']);
});

test('«Час сповіщень» shows each hour the Notification time was changed to, for the Word and the Reminder', async () => {
  const { section } = await openOnboarding();

  expect(await rowsOf(section, 'Час сповіщень')).toEqual([
    '07:00Слово 6 · Нагадування 1',
    '21:00Слово 0 · Нагадування 2',
  ]);
});

test('a card whose event never came says «Немає даних», never 0', async () => {
  server.use(
    override('analyticsOnboardingChoices', () => ({
      funnel: null,
      settings: [
        'theme',
        'textSize',
        'narratorVoice',
        'noCounters',
        'selfCheck',
        'vibration',
        'sounds',
      ].map((setting) => ({ setting, values: [] })),
      nps: null,
      notificationHours: [],
      fetchedAt: FETCHED_AT,
    })),
  );
  const { section } = await openOnboarding();

  for (const name of ['Воронка онбордингу', 'Вибір у налаштуваннях', 'NPS', 'Час сповіщень']) {
    const card = within(await section.findByRole('figure', { name }));
    expect(card.getByText('Немає даних')).toBeDefined();
    expect(card.queryByText(/^0$|NPS 0/)).toBeNull();
  }
});

test('the cards say «PostHog недоступний» while PostHog is down, and the questionnaire answers stay', async () => {
  server.use(
    override('analyticsOnboardingChoices', () =>
      refusal(503, {
        defined: true,
        code: 'ANALYTICS_UNAVAILABLE',
        status: 503,
        message: 'PostHog недоступний',
      }),
    ),
  );
  const { section } = await openOnboarding();

  expect(await section.findByText('PostHog недоступний')).toBeDefined();
  expect(await section.findByRole('figure', { name: '«Як добре ти знаєш мову?»' })).toBeDefined();
});

test('the tab reads its cards over the Edition and the period of the filters', async () => {
  const reads = choicesReads();
  await openOnboarding();
  await screen.findByRole('figure', { name: 'NPS' });

  const { from, to } = periodDays(DEFAULT_PERIOD, new Date());
  expect(
    reads.map(({ pathname, searchParams }) => [
      pathname.slice(pathname.indexOf('/editions/')),
      searchParams.get('from'),
      searchParams.get('to'),
    ]),
  ).toEqual([['/editions/all/analytics/onboarding-choices', from, to]]);
  server.events.removeAllListeners();
});
