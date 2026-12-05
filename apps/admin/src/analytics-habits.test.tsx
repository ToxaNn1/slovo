import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { periodDays } from './filters';

import { override, refusal } from './mock/handlers';
import { pick } from './mock/pick';
import { server } from './mock/server';
import { Admin } from './router';

/** Opens «Звички й поступ» of Аналітика from the section links. */
async function openHabits() {
  const user = userEvent.setup();
  render(<Admin />);
  const sections = within(await screen.findByRole('navigation', { name: 'Розділи' }));
  await user.click(sections.getByRole('link', { name: 'Аналітика' }));
  await screen.findByRole('region', { name: 'Аналітика' });
  await user.click(screen.getByRole('tab', { name: 'Звички й поступ' }));
  return within(await screen.findByRole('tabpanel', { name: 'Звички й поступ' }));
}

/** The text of each row of a card's list. */
const rowsOf = (card: HTMLElement) =>
  within(card)
    .getAllByRole('listitem')
    .map(({ textContent }) => textContent);

const FETCHED_AT = '2026-11-07T11:58:00.000Z';

/** The cards of the tab, each by its name. */
const CARDS = [
  'Щоденна ціль',
  'Ціль виконано',
  'Серію обірвано',
  'Заморозки використано',
  'Перерви почато',
  'Рівні',
  'Значки',
  'Кросворд дня розв’язано',
  'Час кросворда дня',
  'Відповіді на повторення',
  'Швидкі питання',
  'Настрій обрано',
  'Настрій знято',
  'Настрій пропущено',
];

test('«Звички й поступ» comes right after «Вміст»', async () => {
  await openHabits();
  const tabs = screen.getAllByRole('tab').map(({ textContent }) => textContent);
  expect(tabs[tabs.indexOf('Вміст') + 1]).toBe('Звички й поступ');
});

test('«Звички й поступ» draws the Daily Goal, Streak, progress, learning and Mood cards', async () => {
  window.history.replaceState(null, '', '/admin/analytics?tab=habits');
  const reads: string[] = [];
  server.events.on('request:start', ({ request }) => {
    const { pathname } = new URL(request.url);
    if (pathname.includes('/analytics/'))
      reads.push(pathname.slice(pathname.indexOf('/editions/')));
  });
  render(<Admin />);
  const section = within(await screen.findByRole('tabpanel', { name: 'Звички й поступ' }));

  const goals = await section.findByRole('figure', { name: 'Щоденна ціль' });
  expect(rowsOf(goals)).toEqual(['Без цілі14', '10 слів62', '25 слів31', '50 слів9']);
  const met = within(section.getByRole('figure', { name: 'Ціль виконано' }));
  expect(met.getByText('07.11')).toBeDefined();
  expect(met.getByText('53')).toBeDefined();
  const broken = within(section.getByRole('figure', { name: 'Серію обірвано' }));
  expect(broken.getByText('6')).toBeDefined();

  expect(rowsOf(section.getByRole('figure', { name: 'Рівні' }))).toEqual([
    'Рівень 140',
    'Рівень 222',
    'Рівень 53',
  ]);
  expect(rowsOf(section.getByRole('figure', { name: 'Значки' }))).toEqual([
    'streak-318',
    'first-win-words11',
  ]);
  const crosswords = within(section.getByRole('figure', { name: 'Кросворд дня розв’язано' }));
  expect(crosswords.getByText('25')).toBeDefined();

  expect(rowsOf(section.getByRole('figure', { name: 'Відповіді на повторення' }))).toEqual([
    'Знаю230',
    'Не знаю70',
  ]);
  expect(
    within(section.getByRole('figure', { name: 'Швидкі питання' })).getByText(
      '180 відповідей · правильних 72 %',
    ),
  ).toBeDefined();
  expect(rowsOf(section.getByRole('figure', { name: 'Настрій обрано' }))).toEqual([
    'curious44',
    'calm30',
  ]);

  expect(new Set(reads)).toEqual(
    new Set(['/editions/all/analytics/habits', '/editions/all/analytics/snapshots']),
  );
});

test('«Звички й поступ» shows the median time of the Daily Crossword and the spread of its middle half', async () => {
  const section = await openHabits();
  const time = within(await section.findByRole('figure', { name: 'Час кросворда дня' }));

  expect(time.getByText('Медіана 2 хв 32 с')).toBeDefined();
  expect(
    time.getByText('Половина розв’язків — від 1 хв 32 с до 4 хв 0 с · 24 розв’язки'),
  ).toBeDefined();
});

test('a card whose event never came in the period says «Немає даних», never 0', async () => {
  server.use(
    override('analyticsHabits', () => ({
      dailyGoalsChosen: [],
      dailyGoalsMetByDay: [],
      streaksBrokenByDay: [],
      freezesUsedByDay: [],
      breaksStartedByDay: [],
      levelsReached: [],
      badgesEarned: [],
      dailyCrosswordsByDay: [],
      dailyCrosswordTime: null,
      reviewAnswers: [],
      quickQuestions: null,
      moodsChosen: [],
      moodsUnpickedByDay: [],
      moodsSkippedByDay: [],
      fetchedAt: FETCHED_AT,
    })),
  );
  const section = await openHabits();
  await section.findByRole('figure', { name: 'Щоденна ціль' });
  for (const name of CARDS) {
    const card = within(section.getByRole('figure', { name }));
    expect(card.getByText('Немає даних')).toBeDefined();
    expect(card.queryByText('0')).toBeNull();
  }
});

test('the Streak freezes, Breaks, Moods unpicked and skipped say «Немає даних» while no event came', async () => {
  const section = await openHabits();
  await section.findByRole('figure', { name: 'Щоденна ціль' });
  for (const name of [
    'Заморозки використано',
    'Перерви почато',
    'Настрій знято',
    'Настрій пропущено',
  ]) {
    expect(within(section.getByRole('figure', { name })).getByText('Немає даних')).toBeDefined();
  }
});

test('«Звички й поступ» says «PostHog недоступний» while PostHog can not answer', async () => {
  server.use(
    override('analyticsHabits', () =>
      refusal(503, {
        defined: true,
        code: 'ANALYTICS_UNAVAILABLE',
        status: 503,
        message: 'PostHog недоступний',
      }),
    ),
  );
  const section = await openHabits();
  expect(await section.findByText('PostHog недоступний')).toBeDefined();
  expect(section.queryByRole('figure', { name: 'Щоденна ціль' })).toBeNull();
});

test('«Звички й поступ» reads the Edition and the period of the filters', async () => {
  window.history.replaceState(null, '', '/admin/analytics?tab=habits');
  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  const user = userEvent.setup();
  render(<Admin />);
  await screen.findByRole('tabpanel', { name: 'Звички й поступ' });

  await pick(user, await screen.findByRole('combobox', { name: 'Edition' }), 'Рідкісні слова');
  await user.click(
    within(screen.getByRole('group', { name: 'Період' })).getByRole('button', {
      name: 'Сьогодні',
    }),
  );
  const { from, to } = periodDays('1d', new Date());
  await vi.waitFor(() => {
    expect(
      requests.some((url) =>
        url.includes(`/admin/editions/uk/analytics/habits?from=${from}&to=${to}`),
      ),
    ).toBe(true);
  });
  server.events.removeAllListeners();
});
