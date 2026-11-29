import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { fakeStudioApi } from './api';
import { Studio } from './studio';

test('the owner signs in to the studio with the password', async () => {
  const user = userEvent.setup();
  render(<Studio api={fakeStudioApi({ password: 'рупор' })} />);

  expect(await screen.findByRole('heading', { name: 'Студія Рупора' })).toBeTruthy();
  await user.type(await screen.findByLabelText('Пароль'), 'не той');
  await user.click(screen.getByRole('button', { name: 'Увійти' }));
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Неправильний пароль.');

  await user.clear(screen.getByLabelText('Пароль'));
  await user.type(screen.getByLabelText('Пароль'), 'рупор');
  await user.click(screen.getByRole('button', { name: 'Увійти' }));
  expect(await screen.findByText('Ви в студії.')).toBeTruthy();
});

test('a browser that holds a session opens the studio without the password', async () => {
  render(<Studio api={fakeStudioApi({ password: 'рупор', signedIn: true })} />);

  expect(await screen.findByText('Ви в студії.')).toBeTruthy();
  expect(screen.queryByLabelText('Пароль')).toBeNull();
});
