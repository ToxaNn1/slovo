import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { FIXTURES } from './mock/fixtures';
import { override, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

/** The admin API's refusal as the backend answers it. */
const refused = (status: number, code: string, data?: object) =>
  refusal(status, { defined: true, code, status, message: code, ...(data ? { data } : {}) });

/** A backend with no session until a sign-in succeeds; the bodies it was sent, in order. */
function signedOut(role: 'owner' | 'admin' = 'owner', recoveryCodes?: string[]) {
  let signedIn = false;
  const bodies: unknown[] = [];
  const me = { email: `${role}@example.com`, role };
  server.use(
    override('me', () => (signedIn ? me : refused(401, 'UNAUTHORIZED'))),
    override('requestCode', async ({ request }) => {
      bodies.push(await request.json());
      return { sent: true };
    }),
    override('verifyCode', async ({ request }) => {
      bodies.push(await request.json());
      return FIXTURES.verifyCode;
    }),
    override('signIn', async ({ request }) => {
      bodies.push(await request.json());
      signedIn = true;
      return recoveryCodes === undefined ? me : { ...me, recoveryCodes };
    }),
    override('signOutEverywhere', () => {
      signedIn = false;
      return { signedOut: true };
    }),
  );
  return bodies;
}

/** The step the sign-in's step bar marks as the current one. */
function currentStep() {
  const steps = within(screen.getByRole('list', { name: 'Кроки входу' })).getAllByRole('listitem');
  return steps.find((step) => step.getAttribute('aria-current') === 'step')?.textContent;
}

async function typeInto(label: string, text: string, button: string) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(label), text);
  await user.click(screen.getByRole('button', { name: button }));
}

test('without a session the admin signs in by the emailed code and a TOTP it sets up', async () => {
  const bodies = signedOut();
  render(<Admin />);

  expect(await screen.findByRole('heading', { name: 'Увійти' })).toBeDefined();
  expect(currentStep()).toBe('Email');
  expect(screen.queryByRole('navigation', { name: 'Розділи' })).toBeNull();
  await typeInto('Пошта', 'owner@example.com', 'Надіслати код');
  expect(await screen.findByRole('heading', { name: 'Код з листа' })).toBeDefined();
  expect(currentStep()).toBe('Код з листа');
  await typeInto('Код із листа', '123456', 'Далі');
  expect(await screen.findByRole('heading', { name: 'Налаштуйте TOTP' })).toBeDefined();
  expect(currentStep()).toBe('Коди');
  expect(screen.getByText('JBSWY3DPEHPK3PXP')).toBeDefined();
  const codes = within(screen.getByRole('list', { name: 'Коди відновлення' }));
  expect(codes.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'k7Qm2xPa',
    'Zr4tLw9e',
  ]);
  await typeInto('Код із застосунку', '654321', 'Увійти');

  expect(await screen.findByRole('navigation', { name: 'Розділи' })).toBeDefined();
  expect(bodies).toEqual([
    { email: 'owner@example.com' },
    { email: 'owner@example.com', code: '123456' },
    {
      email: 'owner@example.com',
      code: '123456',
      factor: { kind: 'totp', totp: '654321' },
    },
  ]);
});

test('an Admin user given new recovery codes sees them before the admin, and tells when they are saved', async () => {
  signedOut('owner', ['k7qm2xpa3d', 'zr4tlw9e5f']);
  let saved = 0;
  server.use(
    override('verifyCode', () => ({ next: 'totp' })),
    override('recoveryCodesSaved', () => {
      saved += 1;
      return { saved: true };
    }),
  );
  render(<Admin />);

  await typeInto('Пошта', 'owner@example.com', 'Надіслати код');
  await typeInto('Код із листа', '123456', 'Далі');
  expect(await screen.findByRole('heading', { name: 'Код із застосунку' })).toBeDefined();
  const user = userEvent.setup();
  await user.type(screen.getByRole('textbox', { name: 'Код із застосунку' }), '654321');
  await user.click(screen.getByRole('button', { name: 'Увійти' }));

  expect(await screen.findByRole('heading', { name: 'Нові коди відновлення' })).toBeDefined();
  expect(currentStep()).toBe('Коди');
  const codes = within(screen.getByRole('list', { name: 'Коди відновлення' }));
  expect(codes.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'k7qm2xpa3d',
    'zr4tlw9e5f',
  ]);
  expect(screen.queryByRole('navigation', { name: 'Розділи' })).toBeNull();
  expect(saved).toBe(0);
  await user.click(screen.getByRole('button', { name: 'Коди збережено' }));

  expect(await screen.findByRole('navigation', { name: 'Розділи' })).toBeDefined();
  expect(saved).toBe(1);
});

test('a wrong code shows the attempts left, and a blocked email when to try again', async () => {
  signedOut();
  let attemptsLeft = 2;
  server.use(
    override('verifyCode', () =>
      attemptsLeft > 0
        ? refused(401, 'UNAUTHORIZED', { attemptsLeft: attemptsLeft-- })
        : refused(429, 'TOO_MANY_REQUESTS', { retryAfterSeconds: 900 }),
    ),
  );
  render(<Admin />);
  await typeInto('Пошта', 'owner@example.com', 'Надіслати код');

  await typeInto('Код із листа', '000000', 'Далі');
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Код неправильний або застарів. Спроб лишилося: 2.',
  );
  await typeInto('Код із листа', '0', 'Далі');
  await typeInto('Код із листа', '0', 'Далі');
  expect(await screen.findByText('Забагато невдалих спроб. Спробуйте за 15 хв.')).toBeDefined();
});

test('once the emailed code has expired, the TOTP step sends a new one and goes back to it', async () => {
  const bodies = signedOut();
  server.use(override('signIn', () => refused(401, 'UNAUTHORIZED')));
  render(<Admin />);
  await typeInto('Пошта', 'owner@example.com', 'Надіслати код');
  await typeInto('Код із листа', '123456', 'Далі');
  await typeInto('Код із застосунку', '654321', 'Увійти');
  expect((await screen.findByRole('alert')).textContent).toContain('застарів');

  await userEvent.setup().click(screen.getByRole('button', { name: 'Надіслати новий код' }));

  expect(await screen.findByRole('heading', { name: 'Код з листа' })).toBeDefined();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(bodies.at(-1)).toEqual({ email: 'owner@example.com' });
  expect(
    bodies.filter((body) => JSON.stringify(body) === '{"email":"owner@example.com"}'),
  ).toHaveLength(2);
});

test('an Адмін has no Безпека in the sidebar, and its page stays closed', async () => {
  server.use(override('me', () => ({ email: 'a@example.com', role: 'admin' })));
  window.history.replaceState(null, '', '/admin/security');
  render(<Admin />);

  const sidebar = within(await screen.findByRole('navigation', { name: 'Розділи' }));
  expect(sidebar.getAllByRole('link').map((link) => link.textContent)).not.toContain('Безпека');
  expect(await screen.findByText('Безпека відкрита лише Власнику.')).toBeDefined();
});

test('«Мої сесії» lists the sessions, and «Вийти всюди» goes back to the sign-in', async () => {
  signedOut();
  render(<Admin />);
  await typeInto('Пошта', 'owner@example.com', 'Надіслати код');
  await typeInto('Код із листа', '123456', 'Далі');
  await typeInto('Код із застосунку', '654321', 'Увійти');
  const user = userEvent.setup();

  await user.click(await screen.findByRole('button', { name: /^owner@example\.com\s*Власник$/ }));
  await user.click(screen.getByRole('link', { name: 'Мої сесії' }));
  const sessions = within(await screen.findByRole('list', { name: 'Сесії' }));
  expect(sessions.getAllByRole('listitem')).toHaveLength(2);
  expect(sessions.getByText(/ця сесія/)).toBeDefined();
  await user.click(screen.getByRole('button', { name: 'Вийти всюди' }));

  expect(await screen.findByRole('heading', { name: 'Увійти' })).toBeDefined();
});

test('a sign-out drops what the signed-out user loaded, so the next one never sees it', async () => {
  signedOut();
  let release = () => undefined;
  const released = new Promise<undefined>((resolve) => {
    release = () => {
      resolve(undefined);
    };
  });
  let loads = 0;
  server.use(
    override('sessions', async () => {
      loads += 1;
      if (loads > 1) await released;
      return FIXTURES.sessions;
    }),
  );
  render(<Admin />);
  await typeInto('Пошта', 'owner@example.com', 'Надіслати код');
  await typeInto('Код із листа', '123456', 'Далі');
  await typeInto('Код із застосунку', '654321', 'Увійти');
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: /^owner@example\.com\s*Власник$/ }));
  await user.click(screen.getByRole('link', { name: 'Мої сесії' }));
  expect(await screen.findByText(/ця сесія/)).toBeDefined();
  await user.click(screen.getByRole('button', { name: 'Вийти всюди' }));

  await typeInto('Пошта', 'owner@example.com', 'Надіслати код');
  await typeInto('Код із листа', '123456', 'Далі');
  await typeInto('Код із застосунку', '654321', 'Увійти');
  expect(await screen.findByRole('button', { name: 'Вийти всюди' })).toBeDefined();
  expect(screen.queryByText(/ця сесія/)).toBeNull();
  release();
  expect(await screen.findByText(/ця сесія/)).toBeDefined();
});

test('a backend that fails to answer who is signed in offers to try again', async () => {
  let failing = true;
  server.use(
    override('me', () =>
      failing
        ? refused(502, 'INTERNAL_SERVER_ERROR')
        : { email: 'owner@example.com', role: 'owner' },
    ),
  );
  const user = userEvent.setup();
  render(<Admin />);

  expect(await screen.findByText('Не вдалося. Спробуйте ще раз.')).toBeDefined();
  failing = false;
  await user.click(screen.getByRole('button', { name: 'Спробувати ще раз' }));

  expect(await screen.findByRole('navigation', { name: 'Розділи' })).toBeDefined();
  expect(screen.queryByText('Не вдалося. Спробуйте ще раз.')).toBeNull();
});
