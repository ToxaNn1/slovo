import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { FIXTURES } from './mock/fixtures';
import { override, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

async function openDevelopment() {
  window.history.replaceState(null, '', '/admin/development');
  render(<Admin />);
  return within(await screen.findByRole('region', { name: 'Розробка' }));
}

test('Розробка shows the pull requests, CI on main, versions, releases and EAS builds', async () => {
  const section = await openDevelopment();
  const { github, eas } = FIXTURES.development;
  if (github.state !== 'ok' || eas.state !== 'ok') throw new Error('the fixture reads both');

  const pulls = within(await section.findByRole('region', { name: 'Pull requests' }));
  expect(pulls.getByRole('link', { name: 'feat(admin): Розробка' })).toBeDefined();
  const ci = within(section.getByRole('region', { name: 'CI на main' }));
  // The newest run is still running: its pill and its square.
  expect(ci.getAllByRole('link', { name: 'триває' })).toHaveLength(2);
  const runs = ci.getByRole('list', { name: 'Останні 20 запусків' });
  expect(within(runs).getAllByRole('listitem')).toHaveLength(20);
  expect(within(runs).getAllByRole('link', { name: 'впав' })).toHaveLength(2);
  expect(ci.getByText('85%')).toBeDefined();
  expect(ci.getByText('успішно · 17')).toBeDefined();
  expect(ci.getByText('впав · 2')).toBeDefined();
  expect(ci.getByText('триває · 1')).toBeDefined();
  const versions = within(section.getByRole('region', { name: 'Прогрес версій' }));
  expect(
    within(versions.getByRole('listitem', { name: '0.9' })).getByText('12 з 16'),
  ).toBeDefined();
  expect(within(section.getByRole('region', { name: 'Релізи' })).getByText('v0.8.0')).toBeDefined();
  const perDay = within(section.getByRole('region', { name: 'Збірки за днями' }));
  expect(
    perDay.getByRole('img', {
      name: '25.11 — 1, 26.11 — 0, 27.11 — 3, 28.11 — 4, 29.11 — 0, 30.11 — 0',
    }),
  ).toBeDefined();
  const builds = within(section.getByRole('region', { name: 'Збірки EAS' }));
  expect(builds.getByText('production')).toBeDefined();
  expect(builds.getByText('0.8.0 (42)')).toBeDefined();
  // 09:30 UTC is 11:30 in Kyiv in November; a read of another day names its day.
  expect(section.getAllByText('Останні дані за 8 листопада, 11:30')).toHaveLength(2);
  expect(section.queryByText('застаріло')).toBeNull();
});

test('a read GitHub failed to repeat stands marked «застаріло»', async () => {
  const { github, eas } = FIXTURES.development;
  if (github.state !== 'ok') throw new Error('the fixture reads GitHub');
  server.use(override('development', () => ({ github: { ...github, stale: true }, eas })));
  const section = await openDevelopment();

  expect(await section.findByText('застаріло')).toBeDefined();
  expect(section.getAllByText('застаріло')).toHaveLength(1);
});

test('a failing GitHub or EAS shows its own unavailable state, the same in both themes', async () => {
  server.use(
    override('development', () => ({
      github: { state: 'unavailable' },
      eas: { state: 'unavailable' },
    })),
  );
  const user = userEvent.setup();
  const section = await openDevelopment();

  expect(await section.findByText('GitHub недоступний')).toBeDefined();
  expect(section.getByText('EAS недоступний')).toBeDefined();
  const light = screen.getByRole('region', { name: 'Розробка' }).textContent;
  await user.click(screen.getByRole('button', { name: /^owner@example\.com\s*Власник$/ }));
  await user.click(screen.getByRole('button', { name: 'Темна' }));
  expect(document.documentElement.dataset['theme']).toBe('dark');
  expect(screen.getByRole('region', { name: 'Розробка' }).textContent).toBe(light);
});

test('a failed read of Розробка shows GitHub and EAS unavailable at once, with no retries', async () => {
  server.use(override('development', () => refusal(500, { code: 'INTERNAL_SERVER_ERROR' })));
  const section = await openDevelopment();

  expect(await section.findByText('GitHub недоступний')).toBeDefined();
  expect(section.getByText('EAS недоступний')).toBeDefined();
});

test('Розробка says it is loading while its read is on the way', async () => {
  server.use(override('development', () => new Promise<never>(() => undefined)));
  const section = await openDevelopment();

  expect(await section.findByText('Завантаження…')).toBeDefined();
});

test('Розробка reads neither filter: both are switched off and say so', async () => {
  await openDevelopment();
  const edition = screen.getByRole('combobox', { name: 'Edition' });
  expect(edition.matches(':disabled')).toBe(true);
  expect(edition.closest('label')?.title).toBe('Фільтри тут не діють');
  const period = screen.getByRole('group', { name: 'Період' });
  expect(
    within(period)
      .getAllByRole('button')
      .every((button) => button.matches(':disabled')),
  ).toBe(true);
  expect(screen.getByText('Фільтри тут не діють')).toBeDefined();
});
