import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { periodDays } from './filters';

import { override } from './mock/handlers';
import { pick } from './mock/pick';
import { server } from './mock/server';
import { Admin } from './router';

/** The cards of the weekly snapshots, each by its name. */
const CARDS = [
  'Довжина серії',
  'Рівень читача',
  'Слів в обраному',
  'Добірок',
  'Знайомих слів',
] as const;

/** The text of each row of a card's list. */
const rowsOf = (card: HTMLElement) =>
  within(card)
    .getAllByRole('listitem')
    .map(({ textContent }) => textContent);

/** «Звички й поступ» of Аналітика, opened from its URL. */
async function openHabits(search = '?tab=habits') {
  window.history.replaceState(null, '', `/admin/analytics${search}`);
  render(<Admin />);
  return within(await screen.findByRole('tabpanel', { name: 'Звички й поступ' }));
}

// Ticket #2490: the readers by band of each number of their newest weekly snapshot.
test('«Звички й поступ» draws the five weekly snapshot cards, each band named', async () => {
  const section = await openHabits();

  const streak = await section.findByRole('figure', { name: 'Довжина серії' });
  expect(rowsOf(streak)).toEqual([
    '0 днів4',
    '1–2 дні10',
    '3–6 днів6',
    '7–13 днів3',
    '14–29 днів2',
    '30–99 днів1',
    '100 днів і більше0',
  ]);
  expect(rowsOf(section.getByRole('figure', { name: 'Рівень читача' }))).toEqual([
    'Рівень 03',
    'Рівні 1–28',
    'Рівні 3–45',
    'Рівні 5–92',
    'Рівні 10–191',
    'Рівень 20 і вище0',
  ]);
  expect(rowsOf(section.getByRole('figure', { name: 'Добірок' }))).toEqual([
    'Жодної9',
    '15',
    '2–43',
    '5–92',
    '10 і більше1',
  ]);
  for (const name of ['Слів в обраному', 'Знайомих слів'])
    expect(rowsOf(section.getByRole('figure', { name }))[0]).toBe('Жодного0');
});

test('a snapshot card says «Немає даних» while the event never came, never 0', async () => {
  server.use(
    override('analyticsSnapshots', () => ({
      streak: [],
      level: [],
      favorites: [],
      collections: [],
      known: [],
      fetchedAt: '2026-11-07T11:58:00.000Z',
    })),
  );
  const section = await openHabits();
  await section.findByRole('figure', { name: 'Довжина серії' });
  for (const name of CARDS) {
    const card = within(section.getByRole('figure', { name }));
    expect(card.getByText('Немає даних')).toBeDefined();
    expect(card.queryByText('0')).toBeNull();
  }
});

test('the snapshot cards read the Edition and the period of the filters', async () => {
  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  const user = userEvent.setup();
  await openHabits();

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
        url.includes(`/admin/editions/uk/analytics/snapshots?from=${from}&to=${to}`),
      ),
    ).toBe(true);
  });
  server.events.removeAllListeners();
});
