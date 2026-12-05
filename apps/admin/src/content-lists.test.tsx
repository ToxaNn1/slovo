import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { periodDays } from './filters';
import { override } from './mock/handlers';
import { pick } from './mock/pick';
import { server } from './mock/server';
import { Admin } from './router';

/** Opens «Вміст» of the Аналітика. */
async function openContent() {
  window.history.replaceState(null, '', '/admin/analytics?tab=content');
  const user = userEvent.setup();
  render(<Admin />);
  const panel = await screen.findByRole('tabpanel', { name: 'Вміст' });
  return { user, section: within(panel) };
}

const textsOf = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map(({ textContent }) => textContent);

test('«Вміст» shows the Words most added to Favorites in each week, the newest week first', async () => {
  const { section } = await openContent();
  const card = within(await section.findByRole('figure', { name: 'Улюблене за тижнями' }));

  expect(textsOf(card.getByRole('list', { name: 'Тиждень з 2 листопада' }))).toEqual(['1обручик4']);
  expect(textsOf(card.getByRole('list', { name: 'Тиждень з 26 жовтня' }))).toEqual([
    '1жмут5',
    '2весна2',
  ]);
  expect(card.getAllByRole('list').map((list) => list.getAttribute('aria-label'))).toEqual([
    'Тиждень з 2 листопада',
    'Тиждень з 26 жовтня',
  ]);
});

test('«Вміст» lists the Collection Links with their name, number of Entries and date, and pages them', async () => {
  const { user, section } = await openContent();
  const card = within(await section.findByRole('figure', { name: 'Посилання на добірки' }));
  const rows = card.getAllByRole('row').map(({ textContent }) => textContent);

  expect(rows).toEqual(['НазваЗаписівДата', 'Море103.11.2026', 'Осінь301.11.2026']);
  // A long name wraps on a phone, never cut to «Для по…».
  expect(card.getByRole('cell', { name: 'Море' }).className).not.toContain('truncate');
  expect(card.getByRole('navigation', { name: 'Сторінки посилань' }).textContent).toContain(
    '1–50 з 51',
  );

  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  await user.click(card.getByRole('button', { name: '2' }));
  await vi.waitFor(() => {
    expect(
      requests.some((url) => url.includes('/admin/editions/all/collection-links?page=2')),
    ).toBe(true);
  });
  server.events.removeAllListeners();
});

test('both «Вміст» lists say «Немає даних» when empty', async () => {
  server.use(
    override('analyticsFavoritesAdds', () => ({ weeks: [] })),
    override('collectionLinks', () => ({ links: [], total: 0 })),
  );
  const { section } = await openContent();

  for (const name of ['Улюблене за тижнями', 'Посилання на добірки']) {
    const card = within(await section.findByRole('figure', { name }));
    expect(await card.findByText('Немає даних')).toBeDefined();
  }
});

test('the Favorites adds follow the Edition and the period, the Collection Links the Edition', async () => {
  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  const { user } = await openContent();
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
        url.includes(`/admin/editions/uk/analytics/favorites-adds?from=${from}&to=${to}`),
      ),
    ).toBe(true);
    expect(requests.some((url) => url.includes('/admin/editions/uk/collection-links'))).toBe(true);
  });
  server.events.removeAllListeners();
});
