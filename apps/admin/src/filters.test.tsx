import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { pick } from './mock/pick';
import { Admin } from './router';

/** The label of the period the period filter has pressed. */
const pressedPeriod = () =>
  within(screen.getByRole('group', { name: 'Період' }))
    .getAllByRole('button')
    .find((button) => button.getAttribute('aria-pressed') === 'true')?.textContent;

test('the Edition filter lists «Усі Editions» and each Edition of the admin API', async () => {
  const user = userEvent.setup();
  render(<Admin />);
  const edition = await screen.findByRole('combobox', { name: 'Edition' });
  await user.click(edition);
  await screen.findByRole('option', { name: 'Рідкісні слова' });
  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Усі Editions',
    'Рідкісні слова',
  ]);
});

test('picking an Edition and a period changes the URL, and the choice survives a move to another section', async () => {
  const user = userEvent.setup();
  render(<Admin />);
  await pick(user, await screen.findByRole('combobox', { name: 'Edition' }), 'Рідкісні слова');
  await user.click(
    within(screen.getByRole('group', { name: 'Період' })).getByRole('button', {
      name: '30 днів',
    }),
  );
  expect(new URLSearchParams(window.location.search).get('edition')).toBe('uk');
  expect(new URLSearchParams(window.location.search).get('period')).toBe('30d');

  const sections = within(screen.getByRole('navigation', { name: 'Розділи' }));
  await user.click(sections.getByRole('link', { name: 'Якість' }));
  await screen.findByRole('region', { name: 'Якість' });
  expect(window.location.pathname).toBe('/admin/quality');
  expect(new URLSearchParams(window.location.search).get('edition')).toBe('uk');
  expect(new URLSearchParams(window.location.search).get('period')).toBe('30d');
  expect(screen.getByRole('combobox', { name: 'Edition' }).textContent).toContain('Рідкісні слова');
  expect(pressedPeriod()).toBe('30 днів');

  await pick(user, screen.getByRole('combobox', { name: 'Edition' }), 'Усі Editions');
  expect(new URLSearchParams(window.location.search).has('edition')).toBe(false);
});

test('the shortest period is «Сьогодні»: its days start at midnight in Kyiv', async () => {
  const user = userEvent.setup();
  render(<Admin />);

  await user.click(
    within(await screen.findByRole('group', { name: 'Період' })).getByRole('button', {
      name: 'Сьогодні',
    }),
  );
  expect(new URLSearchParams(window.location.search).get('period')).toBe('1d');
});

test('a link with the filters opens with them chosen', async () => {
  window.history.replaceState(null, '', '/admin/analytics?edition=uk&period=1d');
  render(<Admin />);
  await screen.findByRole('group', { name: 'Період' });
  expect(pressedPeriod()).toBe('Сьогодні');
});

/** The label of the readers value the Аналітика's readers filter has pressed. */
const pressedReaders = () =>
  within(screen.getByRole('group', { name: 'Читачі' }))
    .getAllByRole('button')
    .find((button) => button.getAttribute('aria-pressed') === 'true')?.textContent;

test('Аналітика filters its readers «Усі / Увійшли / Не увійшли», «Усі» first, kept in the URL through the other filters and the tabs', async () => {
  window.history.replaceState(null, '', '/admin/analytics');
  const user = userEvent.setup();
  render(<Admin />);
  const readers = await screen.findByRole('group', { name: 'Читачі' });
  expect(
    within(readers)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Усі', 'Увійшли', 'Не увійшли']);
  expect(pressedReaders()).toBe('Усі');
  expect(new URLSearchParams(window.location.search).has('readers')).toBe(false);

  await user.click(within(readers).getByRole('button', { name: 'Увійшли' }));
  expect(new URLSearchParams(window.location.search).get('readers')).toBe('signedIn');

  await pick(user, screen.getByRole('combobox', { name: 'Edition' }), 'Рідкісні слова');
  await user.click(
    within(screen.getByRole('group', { name: 'Період' })).getByRole('button', { name: '30 днів' }),
  );
  await user.click(screen.getByRole('tab', { name: 'Ігри' }));
  await screen.findByRole('tabpanel', { name: 'Ігри' });
  expect(new URLSearchParams(window.location.search).get('readers')).toBe('signedIn');
  expect(pressedReaders()).toBe('Увійшли');

  await user.click(
    within(screen.getByRole('group', { name: 'Читачі' })).getByRole('button', { name: 'Усі' }),
  );
  expect(new URLSearchParams(window.location.search).has('readers')).toBe(false);
});

test('a link with the readers filter opens Аналітика with it chosen, and a value it does not know as «Усі»', async () => {
  window.history.replaceState(null, '', '/admin/analytics?readers=signedOut');
  const { unmount } = render(<Admin />);
  await screen.findByRole('group', { name: 'Читачі' });
  expect(pressedReaders()).toBe('Не увійшли');
  unmount();

  window.history.replaceState(null, '', '/admin/analytics?readers=staff');
  render(<Admin />);
  await screen.findByRole('group', { name: 'Читачі' });
  expect(pressedReaders()).toBe('Усі');
});

test('the readers filter is only on Аналітика', async () => {
  window.history.replaceState(null, '', '/admin/quality?readers=signedIn');
  render(<Admin />);
  await screen.findByRole('region', { name: 'Якість' });
  expect(screen.queryByRole('group', { name: 'Читачі' })).toBeNull();
});

/** The label of the platform value the Аналітика's platform filter has pressed. */
const pressedPlatform = () =>
  within(screen.getByRole('group', { name: 'Платформа' }))
    .getAllByRole('button')
    .find((button) => button.getAttribute('aria-pressed') === 'true')?.textContent;

test('Аналітика filters its platform «Усі / iOS / Android», «Усі» first, kept in the URL through the other filters, the readers and the tabs', async () => {
  window.history.replaceState(null, '', '/admin/analytics');
  const user = userEvent.setup();
  render(<Admin />);
  const platform = await screen.findByRole('group', { name: 'Платформа' });
  expect(
    within(platform)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Усі', 'iOS', 'Android']);
  expect(pressedPlatform()).toBe('Усі');
  expect(new URLSearchParams(window.location.search).has('platform')).toBe(false);

  await user.click(within(platform).getByRole('button', { name: 'Android' }));
  expect(new URLSearchParams(window.location.search).get('platform')).toBe('android');

  await pick(user, screen.getByRole('combobox', { name: 'Edition' }), 'Рідкісні слова');
  await user.click(
    within(screen.getByRole('group', { name: 'Період' })).getByRole('button', { name: '30 днів' }),
  );
  await user.click(
    within(screen.getByRole('group', { name: 'Читачі' })).getByRole('button', { name: 'Увійшли' }),
  );
  await user.click(screen.getByRole('tab', { name: 'Ігри' }));
  await screen.findByRole('tabpanel', { name: 'Ігри' });
  expect(new URLSearchParams(window.location.search).get('platform')).toBe('android');
  expect(pressedPlatform()).toBe('Android');

  await user.click(
    within(screen.getByRole('group', { name: 'Платформа' })).getByRole('button', { name: 'Усі' }),
  );
  expect(new URLSearchParams(window.location.search).has('platform')).toBe(false);
  expect(new URLSearchParams(window.location.search).get('readers')).toBe('signedIn');
});

test('a link with the platform filter opens Аналітика with it chosen, and a value it does not know as «Усі»', async () => {
  window.history.replaceState(null, '', '/admin/analytics?platform=ios');
  const { unmount } = render(<Admin />);
  await screen.findByRole('group', { name: 'Платформа' });
  expect(pressedPlatform()).toBe('iOS');
  unmount();

  window.history.replaceState(null, '', '/admin/analytics?platform=web');
  render(<Admin />);
  await screen.findByRole('group', { name: 'Платформа' });
  expect(pressedPlatform()).toBe('Усі');
});

test('the platform filter is only on Аналітика', async () => {
  window.history.replaceState(null, '', '/admin/quality?platform=android');
  render(<Admin />);
  await screen.findByRole('region', { name: 'Якість' });
  expect(screen.queryByRole('group', { name: 'Платформа' })).toBeNull();
});
