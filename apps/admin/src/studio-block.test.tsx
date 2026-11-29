import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { FIXTURES } from './mock/fixtures';
import { override, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

beforeEach(() => {
  window.history.replaceState(null, '', '/admin/security');
});

/** The studio's state as the fake backend keeps it; the bodies of the writes. */
function backend() {
  let state = { ...FIXTURES.studio.studio };
  const actions: unknown[] = [];
  const limits: unknown[] = [];
  server.use(
    override('studio', () => ({ studio: state })),
    override('studioAction', async ({ request }) => {
      const action = (await request.json()) as { action: string };
      actions.push(action);
      if (action.action === 'sign-out-everywhere') state = { ...state, signedInDevices: 0 };
      if (action.action === 'enable-server-render') {
        state = { ...state, serverRender: true, failuresInRow: 0 };
      }
      return { studio: state };
    }),
    override('setStudioMonthlyLimit', async ({ request }) => {
      const body = (await request.json()) as { monthlyUsd: number };
      limits.push(body);
      state = { ...state, monthlyUsd: body.monthlyUsd };
      return { studio: state };
    }),
  );
  return { actions, limits };
}

const block = async () => within(await screen.findByRole('region', { name: 'Студія' }));

/** Confirms the open write: these take no reason. */
async function confirm(button: string) {
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.queryByLabelText('Причина')).toBeNull();
  await userEvent.setup().click(dialog.getByRole('button', { name: button }));
}

test('shows the server render, the devices and the monthly cap', async () => {
  backend();
  render(<Admin />);
  const studio = await block();
  expect(
    await studio.findByText(
      'Серверний рендер вимкнено після 3 невдач поспіль: відео рендеряться в браузері.',
    ),
  ).toBeDefined();
  expect(studio.getByText('Увійшли: 2 пристрої.')).toBeDefined();
  expect(studio.getByLabelText('Місячний ліміт, $')).toHaveProperty('value', '30');
});

test('has exactly the three actions and the cap', async () => {
  backend();
  render(<Admin />);
  const studio = await block();
  await studio.findByText(/Увійшли/);
  expect(studio.getAllByRole('button').map((button) => button.textContent)).toEqual([
    'Вийти з усіх пристроїв',
    'Увімкнути серверний рендер',
    'Змінити пароль студії',
    'Змінити ліміт',
  ]);
});

test('signs every device out after a confirmation', async () => {
  const { actions } = backend();
  const user = userEvent.setup();
  render(<Admin />);
  const studio = await block();
  await user.click(await studio.findByRole('button', { name: 'Вийти з усіх пристроїв' }));
  await confirm('Вийти з усіх');
  expect(await studio.findByText('Усі пристрої вийшли зі студії.')).toBeDefined();
  expect(await studio.findByText('Увійшли: 0 пристроїв.')).toBeDefined();
  expect(actions).toEqual([{ action: 'sign-out-everywhere' }]);
});

test('turns the server render back on, then has nothing to turn on', async () => {
  const { actions } = backend();
  const user = userEvent.setup();
  render(<Admin />);
  const studio = await block();
  await user.click(await studio.findByRole('button', { name: 'Увімкнути серверний рендер' }));
  await confirm('Увімкнути');
  expect(
    await studio.findByText('Серверний рендер увімкнено.', { selector: 'p:not([role])' }),
  ).toBeDefined();
  expect(studio.getByRole('button', { name: 'Увімкнути серверний рендер' })).toHaveProperty(
    'disabled',
    true,
  );
  expect(actions).toEqual([{ action: 'enable-server-render' }]);
});

test('changes the studio password only when it is long enough', async () => {
  const { actions } = backend();
  const user = userEvent.setup();
  render(<Admin />);
  const studio = await block();
  const change = await studio.findByRole('button', { name: 'Змінити пароль студії' });
  await user.type(studio.getByLabelText(/Новий пароль студії/), 'too short');
  expect(change).toHaveProperty('disabled', true);
  await user.type(studio.getByLabelText(/Новий пароль студії/), ' but now long');
  await user.click(change);
  await confirm('Змінити пароль');
  expect(await studio.findByText(/Пароль студії змінено/)).toBeDefined();
  expect(studio.getByLabelText(/Новий пароль студії/)).toHaveProperty('value', '');
  expect(actions).toEqual([{ action: 'change-password', password: 'too short but now long' }]);
});

test('sets the monthly cap', async () => {
  const { limits } = backend();
  const user = userEvent.setup();
  render(<Admin />);
  const studio = await block();
  const field = await studio.findByLabelText('Місячний ліміт, $');
  await user.clear(field);
  await user.type(field, '0');
  expect(studio.getByRole('button', { name: 'Змінити ліміт' })).toHaveProperty('disabled', true);
  await user.clear(field);
  await user.type(field, '45');
  await user.click(studio.getByRole('button', { name: 'Змінити ліміт' }));
  await confirm('Змінити ліміт');
  expect(await studio.findByText('Місячний ліміт студії: $45.')).toBeDefined();
  expect(limits).toEqual([{ monthlyUsd: 45 }]);
});

test('says the studio is off when the server has none', async () => {
  server.use(override('studio', () => refusal(404, { code: 'NOT_FOUND' })));
  render(<Admin />);
  const studio = await block();
  expect(await studio.findByText('Студія Рупора вимкнена на цьому сервері.')).toBeDefined();
  expect(studio.queryAllByRole('button')).toEqual([]);
});

test('is not shown to an Адмін', async () => {
  server.use(override('me', () => ({ email: 'a@example.com', role: 'admin' })));
  render(<Admin />);
  await screen.findByRole('region', { name: 'Безпека' });
  expect(screen.queryByRole('region', { name: 'Студія' })).toBeNull();
});
