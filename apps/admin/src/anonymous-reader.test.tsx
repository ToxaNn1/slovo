import type { AdminApiOutputs } from '@slovo/contracts/admin-api';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { formatMoment } from './format';
import { FIXTURES } from './mock/fixtures';
import { override, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

const READER = FIXTURES.anonymousReader.reader;
const ID = READER?.installId ?? '';
const PAGE = `/admin/security/readers/${ID}`;

beforeEach(() => {
  window.history.replaceState(null, '', PAGE);
});

/** The reader's page, once it has read the reader. */
async function readerPage() {
  render(<Admin />);
  return screen.findByRole('region', { name: 'Анонімний читач' });
}

/** One card of the reader's page. */
const card = (page: HTMLElement, name: string) =>
  within(within(page).getByRole('region', { name }));

test("a row of «Анонімні читачі» opens its reader's page, and «← Безпека» leads back", async () => {
  window.history.replaceState(null, '', '/admin/security');
  const user = userEvent.setup();
  render(<Admin />);
  const block = within(await screen.findByRole('region', { name: 'Анонімні читачі' }));

  await user.click(await block.findByRole('link', { name: 'Читач №3f9a1c7e' }));

  expect(window.location.pathname).toBe(PAGE);
  const page = within(await screen.findByRole('region', { name: 'Анонімний читач' }));
  expect(page.getByRole('heading', { name: 'Читач №3f9a1c7e' })).toBeDefined();
  expect(await page.findByText('Видання: Рідкісні слова')).toBeDefined();
  expect(page.getByText(`Уперше ${formatMoment('2026-10-12T07:30:00.000Z')}`)).toBeDefined();
  expect(page.getByText(`Востаннє ${formatMoment('2026-11-08T18:45:00.000Z')}`)).toBeDefined();

  await user.click(screen.getByRole('link', { name: '← Безпека' }));
  expect(window.location.pathname).toBe('/admin/security');
});

test('the page shows each card of the reader, names as Аналітика reads them and an unknown one as it came', async () => {
  const page = await readerPage();

  const visits = card(page, 'Відвідини');
  expect(visits.getByText(`${formatMoment('2026-11-08T18:30:00.000Z')} · 15 хв`)).toBeDefined();
  expect(visits.getByText(`${formatMoment('2026-11-07T06:10:00.000Z')} · 1 хв 15 с`)).toBeDefined();

  const screens = card(page, 'Екрани');
  expect(screens.getByText('Головна')).toBeDefined();
  expect(screens.getByText('31')).toBeDefined();
  expect(screens.getByText('/secret-lab').className).toContain('text-muted-foreground');

  const taps = card(page, 'Натискання');
  expect(taps.getByText('Головна · Вкладка «Ігри»')).toBeDefined();
  expect(taps.getByText('12')).toBeDefined();
  expect(taps.getByText('Головна · mystery-knob').className).toContain('text-muted-foreground');
  // A Category tapped in Теми keeps its name, or its id when the Edition has none.
  expect(await taps.findByText('Теми · Відкрити тему «Природа і погода»')).toBeDefined();
  expect(taps.getByText('Теми · Відкрити тему «dialects»')).toBeDefined();

  // A bar per Game Mode: the Games started, then how many were finished and won.
  const games = card(page, 'Ігри');
  expect(await games.findByText('Пари')).toBeDefined();
  expect(games.getByText('5')).toBeDefined();
  expect(games.getByText('завершено 4 · виграно 3')).toBeDefined();
  expect(games.getByText('riddles').className).toContain('text-muted-foreground');
  expect(games.queryByRole('table')).toBeNull();

  const events = card(page, 'Події за днями');
  // The events of each day as columns, oldest first, for screen readers as text.
  expect(
    within(events.getByRole('list'))
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['07.11 1', '08.11 20']);
  expect(events.getByRole('row', { name: '8 лист. 2026 р. Перегляд екрана 20' })).toBeDefined();
  expect(events.getByRole('row', { name: '7 лист. 2026 р. Початок сесії 1' })).toBeDefined();

  const device = card(page, 'Пристрій');
  for (const fact of ['iPhone 15 Pro', 'iOS 18.1', '1.4.0', 'uk-UA', 'Europe/Kyiv', '393×852']) {
    expect(device.getByText(fact)).toBeDefined();
  }

  const variants = card(page, 'Варіанти');
  expect(variants.getByRole('row', { name: 'Ігри b' })).toBeDefined();
  expect(variants.getByText('oldTest').className).toContain('text-muted-foreground');
});

test('the reader opens with tiles of their numbers', async () => {
  const page = await readerPage();

  const tiles = within(within(page).getByRole('region', { name: 'Підсумок' }));
  const value = (name: string) =>
    within(tiles.getByRole('group', { name })).getByText(/^\d+$/).textContent;
  expect(tiles.getAllByRole('group').map((tile) => tile.getAttribute('aria-label'))).toEqual([
    'Відвідини',
    'Перегляди екранів',
    'Натискання',
    'Ігор почато',
  ]);
  // The Відвідини the reader began, as the readers' list counts them, not only the finished ones.
  expect(value('Відвідини')).toBe('14');
  expect(
    card(page, 'Відвідини').getByText(
      'Тривалість відома для 2 з 14: решта ще тривали або обірвалися',
    ),
  ).toBeDefined();
  expect(value('Перегляди екранів')).toBe('33');
  expect(value('Натискання')).toBe('18');
  expect(value('Ігор почато')).toBe('6');
});

test('the Visits come a page at a time', async () => {
  const visits = Array.from({ length: 25 }, (_, i) => ({
    beganAt: new Date(Date.UTC(2026, 10, 8, 18, 59 - i)).toISOString(),
    seconds: 60,
  }));
  const pages: (string | null)[] = [];
  server.use(
    override('anonymousReader', ({ request }) => {
      const asked = new URL(request.url).searchParams.get('page');
      pages.push(asked);
      const page = Number(asked ?? '1');
      return {
        ...FIXTURES.anonymousReader,
        reader: READER && {
          ...READER,
          visitPage: { visits: visits.slice((page - 1) * 20, page * 20), total: visits.length },
        },
      };
    }),
  );
  const user = userEvent.setup();
  const page = await readerPage();
  const block = card(page, 'Відвідини');
  expect(block.getAllByRole('listitem')).toHaveLength(20);
  expect(block.getByText('1–20 з 25')).toBeDefined();

  await user.click(block.getByRole('button', { name: 'Далі' }));

  expect(await block.findByText('21–25 з 25')).toBeDefined();
  expect(block.getAllByRole('listitem')).toHaveLength(5);
  expect(pages).toEqual([null, '2']);
});

test('an Install id PostHog has no event of reads «Такого читача немає»', async () => {
  server.use(
    override('anonymousReader', () => ({ reader: null, fetchedAt: '2026-11-08T19:00:00.000Z' })),
  );
  render(<Admin />);

  expect(await screen.findByText('Такого читача немає')).toBeDefined();
  expect(screen.queryByRole('region', { name: 'Анонімний читач' })).toBeNull();
});

test('a card with no event reads «Немає даних»', async () => {
  const empty: AdminApiOutputs['anonymousReader'] = {
    ...FIXTURES.anonymousReader,
    reader: READER && {
      ...READER,
      visitPage: { visits: [], total: 0 },
      screens: [],
      taps: [],
      games: [],
      eventsByDay: [],
      device: null,
      variants: [],
    },
  };
  server.use(override('anonymousReader', () => empty));
  const page = await readerPage();

  for (const name of [
    'Відвідини',
    'Екрани',
    'Натискання',
    'Ігри',
    'Події за днями',
    'Пристрій',
    'Варіанти',
  ]) {
    expect(card(page, name).getByText('Немає даних')).toBeDefined();
  }
});

test('the page says PostHog is down while it cannot answer', async () => {
  server.use(override('anonymousReader', () => refusal(503, { code: 'ANALYTICS_UNAVAILABLE' })));
  render(<Admin />);

  expect(await screen.findByText('PostHog недоступний')).toBeDefined();
  expect(screen.queryByText('Такого читача немає')).toBeNull();
});

test('an Адмін cannot open the page', async () => {
  server.use(override('me', () => ({ email: 'a@example.com', role: 'admin' })));
  render(<Admin />);

  expect(await screen.findByText('Безпека відкрита лише Власнику.')).toBeDefined();
  expect(screen.queryByRole('region', { name: 'Анонімний читач' })).toBeNull();
});

test('the page links to no Account, and an Account page links to no reader', async () => {
  await readerPage();
  expect(
    screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.includes('/accounts')),
  ).toEqual([]);

  const accountId = FIXTURES.getAccount.account?.id ?? '';
  window.history.replaceState(null, '', `/admin/security/accounts/${accountId}`);
  render(<Admin />);
  await screen.findByRole('region', { name: 'Акаунт читача' });
  expect(
    screen.getAllByRole('link').filter((link) => link.getAttribute('href')?.includes('/readers')),
  ).toEqual([]);
});
