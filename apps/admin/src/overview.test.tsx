import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, onTestFinished, test, vi } from 'vitest';

import { FIXTURES } from './mock/fixtures';
import { override, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

/** Every block of Огляд, in order. */
const BLOCKS = [
  'Відвідини',
  'Активні люди',
  'Здоровʼя',
  'Збої',
  'Помилки',
  'p95 бекенду',
  'Зареєстровані читачі',
  'Відкриті пачки',
  'Користувачі без збоїв',
  'Час на читача',
  'CI на main',
  'Останні сповіщення',
];

/** The latest alerts as their titles: the text's first line, its leading emoji left out. */
const [NEWEST = '', OLDER = ''] = FIXTURES.latestAlerts.alerts.map(({ text }) =>
  text.replace(/^[^\p{L}\p{N}]+/u, ''),
);

async function openOverview(url = '/admin/') {
  window.history.replaceState(null, '', url);
  render(<Admin />);
  const region = await screen.findByRole('region', { name: 'Огляд' });
  const overview = within(region);
  await overview.findByText('триває');
  return overview;
}

const block = (
  overview: { getByRole: (role: 'region', options: { name: string }) => HTMLElement },
  title: string,
) => within(overview.getByRole('region', { name: title }));

test('Огляд reads every block of the picked Edition and period, each with the time of its data', async () => {
  const requests: string[] = [];
  server.events.on('request:start', ({ request }) => {
    requests.push(decodeURIComponent(request.url));
  });
  const overview = await openOverview('/admin/?edition=uk&period=30d');
  await overview.findByText(NEWEST);

  expect(
    overview.getAllByRole('region').map((region) => region.getAttribute('aria-label')),
  ).toEqual(BLOCKS);
  // The newest day's active people; the visits of the period summed.
  expect(block(overview, 'Активні люди').getByText('135')).toBeDefined();
  expect(block(overview, 'Активні люди').getByText('за 07.11')).toBeDefined();
  expect(block(overview, 'Відвідини').getByText('652')).toBeDefined();
  expect(block(overview, 'Здоровʼя').getByText('99,6%')).toBeDefined();
  // The Accounts of every Edition, whatever the filter.
  expect(block(overview, 'Зареєстровані читачі').getByText('312')).toBeDefined();
  expect(block(overview, 'Зареєстровані читачі').getByText('в усіх виданнях')).toBeDefined();
  expect(block(overview, 'Збої').getByText('3')).toBeDefined();
  expect(block(overview, 'Помилки').getByText('42')).toBeDefined();
  expect(block(overview, 'p95 бекенду').getByText('Немає даних')).toBeDefined();
  expect(block(overview, 'Відкриті пачки').getByText('1')).toBeDefined();
  // The latest alerts newest first, the one still to be sent marked so, at 13:45 in Kyiv.
  const alerts = within(block(overview, 'Останні сповіщення').getByRole('list'));
  const [newest, older, ...rest] = alerts.getAllByRole('listitem').map((item) => item.textContent);
  expect(rest).toEqual([]);
  expect(newest).toContain(NEWEST);
  expect(newest).toMatch(/не надіслано08\.11 · 13:45$/);
  expect(older).toContain(OLDER);
  expect(older).not.toContain('не надіслано');
  expect(older).toMatch(/08\.11 · 12:15$/);
  // PostHog at 11:58 UTC and Sentry at 10:00: 13:58 and 12:00 in Kyiv, on a day before today.
  expect(
    block(overview, 'Відвідини').getByText('Останні дані за 8 листопада, 13:58'),
  ).toBeDefined();
  expect(block(overview, 'Здоровʼя').getByText('Sentry · 8 листопада, 12:00')).toBeDefined();
  // The CI chart is our own history of runs: GitHub's read time says nothing of it.
  expect(block(overview, 'CI на main').queryByText(/Останні дані за/)).toBeNull();
  expect(overview.queryByText('застаріло')).toBeNull();

  expect(requests.some((url) => url.includes('/admin/editions/uk/analytics/overview?'))).toBe(true);
  expect(requests.some((url) => url.includes('/admin/editions/uk/reader-counts?'))).toBe(true);
  expect(requests.some((url) => /\/admin\/quality\?.*editionId=uk/.test(url))).toBe(true);
  expect(requests.some((url) => /\/admin\/quality\?.*period=30d/.test(url))).toBe(true);
  expect(requests.some((url) => /\/batches\?.*editionId=uk/.test(url))).toBe(true);
  expect(requests.some((url) => url.endsWith('/admin/alerts'))).toBe(true);
  server.events.removeAllListeners();
});

test('a number Sentry or GitHub failed to read again stands marked «застаріло»', async () => {
  const { github, eas } = FIXTURES.development;
  if (github.state !== 'ok') throw new Error('the fixture reads GitHub');
  server.use(
    override('quality', () => ({
      ...FIXTURES.quality,
      kpis: {
        ...FIXTURES.quality.kpis,
        crashFree: { ...FIXTURES.quality.kpis.crashFree, stale: true },
      },
    })),
    override('development', () => ({ github: { ...github, stale: true }, eas })),
  );
  const overview = await openOverview();

  expect(
    block(overview, 'Здоровʼя').getByText('Sentry · 8 листопада, 12:00 · застаріло'),
  ).toBeDefined();
  expect(block(overview, 'CI на main').getByText('застаріло')).toBeDefined();
  expect(block(overview, 'Збої').queryByText(/застаріло/)).toBeNull();
});

test('Огляд reads its sources again every 5 minutes while it stays open', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  let reads = 0;
  server.events.on('request:start', ({ request }) => {
    if (request.url.endsWith('/admin/development')) reads += 1;
  });
  onTestFinished(() => {
    server.events.removeAllListeners();
  });
  await openOverview();
  await vi.waitFor(() => {
    expect(reads).toBe(1);
  });

  await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

  await vi.waitFor(() => {
    expect(reads).toBe(2);
  });
});

test('a failing source shows its own unavailable state in its blocks', async () => {
  server.use(
    override('analyticsOverview', () => refusal(500, { code: 'INTERNAL_SERVER_ERROR' })),
    override('quality', () => refusal(500, { code: 'INTERNAL_SERVER_ERROR' })),
    override('development', () => ({
      github: { state: 'unavailable' },
      eas: { state: 'unavailable' },
    })),
  );
  window.history.replaceState(null, '', '/admin/');
  render(<Admin />);
  const overview = within(await screen.findByRole('region', { name: 'Огляд' }));

  expect(await block(overview, 'Активні люди').findByText('PostHog недоступний')).toBeDefined();
  expect(block(overview, 'Відвідини').getAllByText('PostHog недоступний')).toHaveLength(2);
  expect(block(overview, 'Час на читача').getByText('PostHog недоступний')).toBeDefined();
  expect(await block(overview, 'Збої').findByText('Sentry недоступний')).toBeDefined();
  expect(block(overview, 'p95 бекенду').getByText('Sentry недоступний')).toBeDefined();
  expect(await block(overview, 'CI на main').findByText('GitHub недоступний')).toBeDefined();
  expect(await block(overview, 'Відкриті пачки').findByText('1')).toBeDefined();
});

test('a failed read of Розробка or the alerts shows unavailable at once, with no retries', async () => {
  server.use(
    override('development', () => refusal(500, { code: 'INTERNAL_SERVER_ERROR' })),
    override('latestAlerts', () => refusal(500, { code: 'INTERNAL_SERVER_ERROR' })),
  );
  window.history.replaceState(null, '', '/admin/');
  render(<Admin />);
  const overview = within(await screen.findByRole('region', { name: 'Огляд' }));

  expect(await block(overview, 'CI на main').findByText('GitHub недоступний')).toBeDefined();
  expect(
    await block(overview, 'Останні сповіщення').findByText('Сповіщення недоступні'),
  ).toBeDefined();
});

test('an empty queue and no alerts read as such', async () => {
  server.use(
    override('contentQueue.batches', () => ({ batches: [] })),
    override('latestAlerts', () => ({ alerts: [] })),
  );
  const overview = await openOverview();
  expect(await block(overview, 'Відкриті пачки').findByText('0')).toBeDefined();
  expect(await block(overview, 'Останні сповіщення').findByText('Сповіщень немає')).toBeDefined();
});

test('Огляд renders the same texts in both themes', async () => {
  const user = userEvent.setup();
  const overview = await openOverview();
  await overview.findByText(NEWEST);
  const light = screen.getByRole('region', { name: 'Огляд' }).textContent;

  await user.click(screen.getByRole('button', { name: /^owner@example\.com\s*Власник$/ }));
  await user.click(screen.getByRole('button', { name: 'Темна' }));
  expect(document.documentElement.dataset['theme']).toBe('dark');
  expect(screen.getByRole('region', { name: 'Огляд' }).textContent).toBe(light);
});

test('the sections sit in the top bar, with no second navigation', async () => {
  await openOverview();

  expect(screen.getByRole('navigation', { name: 'Розділи' })).toBeDefined();
  expect(screen.queryByRole('navigation', { name: 'Вкладки' })).toBeNull();
});
