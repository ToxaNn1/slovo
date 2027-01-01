import { type AdminApiOutputs, supportCodeOf } from '@slovo/contracts/admin-api';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { FIXTURES } from './mock/fixtures';
import { override, type Refusal, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

const ISSUED = FIXTURES.issueAgentToken;

beforeEach(() => {
  window.history.replaceState(null, '', '/admin/security');
});

/** A backend that lists the issued token by name once it is issued; the bodies of the writes. */
function backend() {
  let issued = false;
  const bodies: unknown[] = [];
  server.use(
    override('agentTokens', () => ({
      tokens: [
        ...FIXTURES.agentTokens.tokens,
        ...(issued
          ? [
              {
                name: ISSUED.name,
                createdAt: '2026-11-08T10:00:00.000Z',
                revokedAt: null,
                actionsPerDay: [],
                requestsPerDay: [],
              },
            ]
          : []),
      ],
    })),
    override('issueAgentToken', async ({ request }) => {
      bodies.push(await request.json());
      issued = true;
      return ISSUED;
    }),
  );
  return bodies;
}

/** Confirms the open write: its button is disabled until a reason is typed. */
async function confirmWith(reason: string, button: string, totp?: string) {
  const user = userEvent.setup();
  const dialog = within(await screen.findByRole('dialog'));
  const confirm = dialog.getByRole('button', { name: button });
  expect(confirm).toHaveProperty('disabled', true);
  await user.type(dialog.getByLabelText('Причина'), '   ');
  expect(confirm).toHaveProperty('disabled', true);
  await user.type(dialog.getByLabelText('Причина'), reason);
  if (totp === undefined) {
    expect(dialog.queryByLabelText('Код із застосунку')).toBeNull();
  } else {
    expect(confirm).toHaveProperty('disabled', true);
    await user.type(dialog.getByLabelText('Код із застосунку'), totp);
  }
  expect(confirm).toHaveProperty('disabled', false);
  await user.click(confirm);
}

test('an issued Агент token is shown once, then only by its name', async () => {
  const bodies = backend();
  const user = userEvent.setup();
  render(<Admin />);
  const tokens = within(await screen.findByRole('region', { name: 'Токени Агентів' }));

  await user.type(tokens.getByLabelText('Назва Агента'), ISSUED.name);
  await user.click(tokens.getByRole('button', { name: 'Видати токен' }));
  await confirmWith('content batches', 'Видати токен');

  expect(await tokens.findByText(ISSUED.token)).toBeDefined();
  expect(bodies).toEqual([{ name: ISSUED.name, reason: 'content batches' }]);
  await user.click(tokens.getByRole('button', { name: 'Закрити' }));

  const list = within(tokens.getByRole('list', { name: 'Токени' }));
  expect(await list.findByText(new RegExp(ISSUED.name))).toBeDefined();
  expect(screen.queryByText(ISSUED.token)).toBeNull();
  expect(document.body.textContent).not.toContain(ISSUED.token);
});

test('every write opens the confirmation, its button disabled until a reason is typed', async () => {
  const user = userEvent.setup();
  render(<Admin />);
  const people = within(await screen.findByRole('region', { name: 'Люди і доступ' }));
  const tokens = within(screen.getByRole('region', { name: 'Токени Агентів' }));
  await people.findByText(/editor@example.com/);

  await user.type(people.getByLabelText('Пошта'), 'new@example.com');
  await user.click(people.getByRole('button', { name: 'Запросити' }));
  expect(within(await screen.findByRole('dialog')).getByText('підтвердження')).toBeDefined();
  await confirmWith('a new editor', 'Запросити');

  await user.click(people.getByRole('button', { name: 'Зробити Власником' }));
  await confirmWith('trusted', 'Змінити роль', '123456');

  await user.click(people.getByRole('button', { name: 'Забрати доступ' }));
  expect(within(await screen.findByRole('dialog')).getByText('небезпечна дія')).toBeDefined();
  await confirmWith('left', 'Забрати доступ');

  await user.click(await tokens.findByRole('button', { name: 'Відкликати' }));
  await confirmWith('leaked', 'Відкликати');

  await user.type(tokens.getByLabelText('Назва Агента'), 'claude-next');
  await user.click(tokens.getByRole('button', { name: 'Видати токен' }));
  await confirmWith('batches', 'Видати токен');

  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

test('only giving the role Власник asks for a fresh TOTP, and sends it', async () => {
  const bodies: unknown[] = [];
  server.use(
    override('people', () => ({
      people: [
        ...FIXTURES.people.people,
        { email: 'second@example.com', role: 'owner', signedInYet: true },
      ],
    })),
    override('invite', async ({ request }) => {
      bodies.push(await request.json());
      return { invited: true };
    }),
    override('setRole', async ({ params, request }) => {
      bodies.push({ email: params['email'], ...Object(await request.json()) });
      return { changed: true };
    }),
  );
  const user = userEvent.setup();
  render(<Admin />);
  const people = within(await screen.findByRole('region', { name: 'Люди і доступ' }));

  await user.click(await people.findByRole('button', { name: 'Зробити Власником' }));
  await confirmWith('trusted', 'Змінити роль', ' 123456 ');
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  await user.click(people.getByRole('button', { name: 'Зробити Адміном' }));
  await confirmWith('less access', 'Змінити роль');
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  await user.type(people.getByLabelText('Пошта'), 'new@example.com');
  await user.selectOptions(people.getByLabelText('Роль'), 'owner');
  await user.click(people.getByRole('button', { name: 'Запросити' }));
  await confirmWith('a new owner', 'Запросити', '654321');

  await waitFor(() => {
    expect(bodies).toEqual([
      { email: 'editor@example.com', role: 'owner', reason: 'trusted', totp: '123456' },
      { email: 'second@example.com', role: 'admin', reason: 'less access' },
      { email: 'new@example.com', role: 'owner', reason: 'a new owner', totp: '654321' },
    ]);
  });
});

test.each([
  [
    { status: 400, code: 'WRONG_CODE', data: { attemptsLeft: 2 } },
    'Код неправильний або вже використаний. Спроб лишилося: 2.',
  ],
  [
    { status: 429, code: 'TOO_MANY_REQUESTS', data: { retryAfterSeconds: 900 } },
    'Забагато неправильних кодів. Спробуйте за 15 хв.',
  ],
  [{ status: 400, code: 'TOTP_REQUIRED' }, 'Введіть свіжий код із застосунку.'],
])('a TOTP refused with %o stays in the dialog, its code cleared', async (error, text) => {
  server.use(
    override('setRole', () =>
      refusal(error.status, { defined: true, message: error.code, ...error }),
    ),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await user.click(await screen.findByRole('button', { name: 'Зробити Власником' }));
  await confirmWith('trusted', 'Змінити роль', '000000');

  const dialog = within(screen.getByRole('dialog'));
  expect((await dialog.findByRole('alert')).textContent).toBe(text);
  expect(dialog.getByLabelText('Код із застосунку')).toHaveProperty('value', '');
  expect(dialog.getByLabelText('Причина')).toHaveProperty('value', '   trusted');
  expect(dialog.getByRole('button', { name: 'Змінити роль' })).toHaveProperty('disabled', true);
});

test('an alert threshold changes only with a reason, and shows its default', async () => {
  const bodies: unknown[] = [];
  server.use(
    override('setAlertThreshold', async ({ params, request }) => {
      bodies.push({ key: params['key'], ...Object(await request.json()) });
      return FIXTURES.setAlertThreshold;
    }),
  );
  const user = userEvent.setup();
  render(<Admin />);
  const thresholds = within(await screen.findByRole('region', { name: 'Пороги сповіщень' }));
  const crashFree = within(
    await thresholds.findByRole('form', { name: 'Поріг: Сесії без падінь, %' }),
  );
  const value = crashFree.getByLabelText('Сесії без падінь, %');

  expect(value).toHaveProperty('value', '99');
  expect(crashFree.getByText('Типово 99,5')).toBeDefined();
  await user.clear(value);
  await user.type(value, '99.5');
  await user.click(crashFree.getByRole('button', { name: 'Змінити поріг' }));
  expect(bodies).toEqual([]);
  await confirmWith('too noisy', 'Змінити поріг');

  await waitFor(() => {
    expect(bodies).toEqual([{ key: 'crashFree', value: 99.5, reason: 'too noisy' }]);
  });
});

test('Безпека draws the new Accounts, their Sign-in methods, the Action log and each Агент a day at a time', async () => {
  render(<Admin />);

  const accounts = within(await screen.findByRole('region', { name: 'Акаунти читачів' }));
  expect(
    await accounts.findByRole('img', {
      name: 'Нові акаунти за днями: 02.11 — 0, 03.11 — 0, 04.11 — 0, 05.11 — 0, 06.11 — 2, 07.11 — 0, 08.11 — 0',
    }),
  ).toBeDefined();
  expect(
    accounts.getByRole('img', { name: 'Способи входу: Код з листа — 2, Apple — 1, Google — 0' }),
  ).toBeDefined();
  expect(accounts.getByText('Код з листа · 2')).toBeDefined();
  expect(accounts.getByText('Apple · 1')).toBeDefined();
  expect(accounts.getByText('Google · 0')).toBeDefined();
  const log = within(screen.getByRole('region', { name: 'Журнал дій' }));
  expect(
    await log.findByRole('img', { name: /^Дії за 14 днів: 26\.10 — 0, .*, 08\.11 — 1$/ }),
  ).toBeDefined();
  const tokens = within(screen.getByRole('region', { name: 'Токени Агентів' }));
  expect(tokens.getByText('запити за 7 днів')).toBeDefined();
  expect(
    await tokens.findByRole('img', {
      name: 'Запити claude-content за 7 днів: 02.11 — 0, 03.11 — 1, 04.11 — 0, 05.11 — 2, 06.11 — 1, 07.11 — 0, 08.11 — 1',
    }),
  ).toBeDefined();
});

test('the Action log names its author, with the same texts in both Themes', async () => {
  const user = userEvent.setup();
  render(<Admin />);
  const log = within(await screen.findByRole('region', { name: 'Журнал дій' }));

  expect(await log.findByText('команда switches off')).toBeDefined();
  expect(log.getByText('the Game loses scores')).toBeDefined();
  // Each cell sits on one line; its whole text stays in its title.
  expect(log.getByText('the Game loses scores').getAttribute('title')).toBe(
    'the Game loses scores',
  );
  const section = screen.getByRole('region', { name: 'Безпека' });
  const light = section.textContent;
  await user.click(screen.getByRole('button', { name: /^owner@example\.com\s*Власник$/ }));
  await user.click(screen.getByRole('button', { name: 'Темна' }));
  expect(document.documentElement.dataset['theme']).toBe('dark');
  expect(screen.getByRole('region', { name: 'Безпека' }).textContent).toBe(light);
  await user.click(screen.getByRole('button', { name: 'Світла' }));
});

test('a write keeps its confirmation open until it ends, and a refusal stays in it', async () => {
  let answer: (refused: Refusal) => void = () => undefined;
  const writes: unknown[] = [];
  server.use(
    override('issueAgentToken', async ({ request }) => {
      writes.push(await request.json());
      return new Promise<Refusal>((resolve) => {
        answer = resolve;
      });
    }),
  );
  const user = userEvent.setup();
  render(<Admin />);
  const tokens = within(await screen.findByRole('region', { name: 'Токени Агентів' }));

  await user.type(tokens.getByLabelText('Назва Агента'), 'claude-next');
  await user.click(tokens.getByRole('button', { name: 'Видати токен' }));
  await confirmWith('batches', 'Видати токен');

  const dialog = within(screen.getByRole('dialog'));
  await waitFor(() => {
    expect(writes).toHaveLength(1);
  });
  expect(dialog.getByRole('button', { name: 'Видати токен' })).toHaveProperty('disabled', true);
  answer(
    refusal(409, {
      defined: true,
      code: 'CONFLICT',
      status: 409,
      message: 'CONFLICT',
      data: { refusal: 'name-taken' },
    }),
  );

  expect(await dialog.findByText('Цю назву вже видано; оберіть іншу.')).toBeDefined();
  expect(screen.getByRole('dialog')).toBeDefined();
  expect(writes).toHaveLength(1);
});

test('a Безпека list that fails to load says so instead of reading empty', async () => {
  server.use(override('people', () => refusal(502, {})));
  render(<Admin />);
  const people = within(await screen.findByRole('region', { name: 'Люди і доступ' }));

  expect(await people.findByText('Не вдалося завантажити.')).toBeDefined();
});

/** A backend of 51 Accounts, newest first, listed by page and search as the backend does; the deletions asked of it and the list's queries. */
function accountsBackend() {
  const deleted: unknown[] = [];
  const queries: { page: string | null; search: string | null }[] = [];
  let accounts: AdminApiOutputs['listAccounts']['accounts'] = Array.from(
    { length: 51 },
    (_, i) => ({
      id: `account-${String(i)}`,
      email: i === 0 ? 'reader@example.com' : `reader-${String(i)}@example.com`,
      createdAt: '2026-10-01T09:00:00.000Z',
      signInMethods: i === 0 ? ['google', 'apple'] : [],
    }),
  );
  server.use(
    override('listAccounts', ({ request }) => {
      const params = new URL(request.url).searchParams;
      const page = Number(params.get('page') ?? '1');
      const search = (params.get('search') ?? '').trim().toLowerCase();
      queries.push({ page: params.get('page'), search: params.get('search') });
      const matching = accounts.filter(({ email }) => email.includes(search));
      return {
        accounts: matching.slice((page - 1) * 50, page * 50),
        total: matching.length,
        signupsPerDay: FIXTURES.listAccounts.signupsPerDay,
        signInMethodCounts: FIXTURES.listAccounts.signInMethodCounts,
      };
    }),
    override('deleteAccount', async ({ params, request }) => {
      deleted.push({ email: params['email'], ...Object(await request.json()) });
      accounts = accounts.filter(({ email }) => email !== params['email']);
      return { deleted: true };
    }),
  );
  return { deleted, queries };
}

test('a Власник sees every reader Account a page at a time, with its date and sign-in methods', async () => {
  accountsBackend();
  const user = userEvent.setup();
  render(<Admin />);
  const block = within(await screen.findByRole('region', { name: 'Акаунти читачів' }));

  const first = await block.findByRole('row', { name: /reader@example\.com/ });
  expect(within(first).getByText('Код з листа, Google, Apple')).toBeDefined();
  // 09:00 UTC is 12:00 in Kyiv.
  expect(within(first).getByText(/2026.*12:00/)).toBeDefined();
  expect(block.getAllByRole('row', { name: /@example\.com/ })).toHaveLength(50);
  expect(block.getByText('1–50 з 51')).toBeDefined();

  await user.click(block.getByRole('button', { name: 'Далі' }));
  expect(await block.findByText('51–51 з 51')).toBeDefined();
  expect(
    block.getAllByRole('row', { name: /@example\.com/ }).map((row) => row.textContent),
  ).toEqual([expect.stringContaining('reader-50@example.com')]);
});

test('a search by part of an email narrows the Accounts from the first page', async () => {
  const { queries } = accountsBackend();
  const user = userEvent.setup();
  render(<Admin />);
  const block = within(await screen.findByRole('region', { name: 'Акаунти читачів' }));
  await block.findByText('1–50 з 51');
  await user.click(block.getByRole('button', { name: 'Далі' }));
  await block.findByText('51–51 з 51');

  await user.type(block.getByLabelText('Пошта читача'), 'READER-5');
  await user.click(block.getByRole('button', { name: 'Знайти' }));

  expect(await block.findByText('1–2 з 2')).toBeDefined();
  expect(queries.at(-1)).toEqual({ page: null, search: 'READER-5' });
  expect(block.getByRole('row', { name: /reader-50@example\.com/ })).toBeDefined();

  await user.clear(block.getByLabelText('Пошта читача'));
  await user.type(block.getByLabelText('Пошта читача'), 'nobody');
  await user.click(block.getByRole('button', { name: 'Знайти' }));
  expect(await block.findByText('Не знайдено.')).toBeDefined();
});

test('a Власник deletes a listed Account with a reason', async () => {
  const { deleted } = accountsBackend();
  const user = userEvent.setup();
  render(<Admin />);
  const block = within(await screen.findByRole('region', { name: 'Акаунти читачів' }));
  const row = await block.findByRole('row', { name: /reader@example\.com/ });

  await user.click(within(row).getByRole('button', { name: 'Видалити акаунт' }));
  expect(within(await screen.findByRole('dialog')).getByText('небезпечна дія')).toBeDefined();
  await confirmWith('spam Account', 'Видалити акаунт');

  expect(await block.findByText('Акаунт reader@example.com видалено.')).toBeDefined();
  expect(deleted).toEqual([{ email: 'reader@example.com', reason: 'spam Account' }]);
  await waitFor(() => {
    expect(block.queryByRole('row', { name: /reader@example\.com/ })).toBeNull();
  });
});

test('deleting the one Account of the last page steps back to the page before', async () => {
  accountsBackend();
  const user = userEvent.setup();
  render(<Admin />);
  const block = within(await screen.findByRole('region', { name: 'Акаунти читачів' }));
  await block.findByText('1–50 з 51');
  await user.click(block.getByRole('button', { name: 'Далі' }));
  const row = await block.findByRole('row', { name: /reader-50@example\.com/ });

  await user.click(within(row).getByRole('button', { name: 'Видалити акаунт' }));
  await confirmWith('spam Account', 'Видалити акаунт');

  expect(await block.findByText('1–50 з 50')).toBeDefined();
  expect(block.getAllByRole('row', { name: /@example\.com/ })).toHaveLength(50);
});

test('Безпека draws the Sign-in codes sent by day and the refusals of each limit over the period', async () => {
  const periods: (string | null)[] = [];
  server.use(
    override('signInCounts', ({ request }) => {
      periods.push(new URL(request.url).searchParams.get('period'));
      return FIXTURES.signInCounts;
    }),
  );
  window.history.replaceState(null, '', '/admin/security?period=30d');
  render(<Admin />);

  const card = within(await screen.findByRole('region', { name: 'Входи й відмови' }));
  expect(
    await card.findByRole('img', {
      name: 'Надіслані коди входу: 02.11 — 0, 03.11 — 1, 04.11 — 0, 05.11 — 3, 06.11 — 0, 07.11 — 0, 08.11 — 2',
    }),
  ).toBeDefined();
  expect(card.getByText('Коди на одну пошту за годину')).toBeDefined();
  expect(card.getByRole('row', { name: 'Коди на одну пошту за годину 2' })).toBeDefined();
  expect(card.getByRole('row', { name: 'Запити коду з однієї IP‑адреси 1' })).toBeDefined();
  expect(card.getByRole('row', { name: 'Входи через Apple з однієї IP‑адреси 0' })).toBeDefined();
  expect(
    card.getByRole('row', { name: 'Ненайдені слова пошуку з однієї IP‑адреси 3' }),
  ).toBeDefined();
  expect(periods).toContain('30d');
});

test('Безпека says «Немає даних» while no Sign-in code was sent and nothing refused', async () => {
  const none = (days: readonly { date: string }[]) => days.map(({ date }) => ({ date, count: 0 }));
  server.use(
    override('signInCounts', () => ({
      codesSent: none(FIXTURES.signInCounts.codesSent),
      refusals: FIXTURES.signInCounts.refusals.map(({ limit, perDay }) => ({
        limit,
        perDay: none(perDay),
      })),
      counterRefusals: {
        searchNotFoundPerIp: none(FIXTURES.signInCounts.counterRefusals.searchNotFoundPerIp),
      },
    })),
  );
  render(<Admin />);

  const card = within(await screen.findByRole('region', { name: 'Входи й відмови' }));
  expect(await card.findByText('Немає даних')).toBeDefined();
  expect(card.queryByRole('img')).toBeNull();
});

/** A backend of 51 anonymous readers, newest last seen first, listed by page as the backend does. */
function anonymousReadersBackend() {
  const readers: AdminApiOutputs['anonymousReaders']['readers'] = Array.from(
    { length: 51 },
    (_, i) => ({
      installId: `${String(i).padStart(8, '0')}-2b4d-4e6f-8a1b-5c7d9e0f2a4b`,
      supportCode: supportCodeOf(`${String(i).padStart(8, '0')}-2b4d-4e6f-8a1b-5c7d9e0f2a4b`),
      editionIds: i === 0 ? ['pl', 'uk'] : ['uk'],
      firstSeenAt: '2026-10-12T07:30:00.000Z',
      lastSeenAt: '2026-11-08T18:45:00.000Z',
      visits: i === 0 ? 14 : 1,
      events: i === 0 ? 386 : 2,
      platform: i === 0 ? 'android' : i === 1 ? null : 'ios',
    }),
  );
  server.use(
    override('anonymousReaders', ({ request }) => {
      const page = Number(new URL(request.url).searchParams.get('page') ?? '1');
      return {
        readers: readers.slice((page - 1) * 50, page * 50),
        total: readers.length,
        fetchedAt: '2026-11-08T19:00:00.000Z',
      };
    }),
  );
}

test('a Власник sees the anonymous readers a page at a time, each by its shortened Install id', async () => {
  anonymousReadersBackend();
  const user = userEvent.setup();
  render(<Admin />);
  const block = within(await screen.findByRole('region', { name: 'Анонімні читачі' }));

  const first = await block.findByRole('row', { name: /Читач №00000000/ });
  expect(first.textContent).not.toContain('2b4d');
  expect(within(first).getByText('pl, uk')).toBeDefined();
  // 07:30 UTC is 10:30 in Kyiv, 18:45 UTC is 20:45.
  expect(within(first).getByText(/2026.*10:30/)).toBeDefined();
  expect(within(first).getByText(/2026.*20:45/)).toBeDefined();
  expect(within(first).getByText('14')).toBeDefined();
  expect(within(first).getByText('386')).toBeDefined();
  expect(within(first).getByText('Android')).toBeDefined();
  expect(within(block.getByRole('row', { name: /Читач №00000001/ })).getByText('—')).toBeDefined();
  expect(
    within(block.getByRole('row', { name: /Читач №00000002/ })).getByText('iOS'),
  ).toBeDefined();
  expect(block.getAllByRole('row', { name: /Читач №/ })).toHaveLength(50);
  expect(block.getByText('1–50 з 51')).toBeDefined();

  await user.click(block.getByRole('button', { name: 'Далі' }));
  expect(await block.findByText('51–51 з 51')).toBeDefined();
  expect(block.getAllByRole('row', { name: /Читач №/ }).map((row) => row.textContent)).toEqual([
    expect.stringContaining('Читач №00000050'),
  ]);
});

test('the anonymous readers say «Немає даних» while no reader shares statistics', async () => {
  server.use(
    override('anonymousReaders', () => ({
      readers: [],
      total: 0,
      fetchedAt: '2026-11-08T19:00:00.000Z',
    })),
  );
  render(<Admin />);

  const block = within(await screen.findByRole('region', { name: 'Анонімні читачі' }));
  expect(await block.findByText('Немає даних')).toBeDefined();
  expect(block.queryByRole('row', { name: /Читач №/ })).toBeNull();
});

test('the anonymous readers say PostHog is down while it cannot answer', async () => {
  server.use(override('anonymousReaders', () => refusal(503, { code: 'ANALYTICS_UNAVAILABLE' })));
  render(<Admin />);

  const block = within(await screen.findByRole('region', { name: 'Анонімні читачі' }));
  expect(await block.findByText('PostHog недоступний')).toBeDefined();
  expect(block.queryByText('Немає даних')).toBeNull();
});

test('each anonymous reader links to its own page and none to an Account', async () => {
  anonymousReadersBackend();
  render(<Admin />);

  const block = within(await screen.findByRole('region', { name: 'Анонімні читачі' }));
  await block.findByText('1–50 з 51');
  const links = block.getAllByRole('link');
  expect(links).toHaveLength(50);
  expect(links[0]?.getAttribute('href')).toBe(
    '/admin/security/readers/00000000-2b4d-4e6f-8a1b-5c7d9e0f2a4b',
  );
  expect(links.filter((link) => link.getAttribute('href')?.includes('/accounts'))).toEqual([]);
});

test('Безпека shows its period and «Мої сесії»; a reader’s or an Account’s page, which the period does not change, shows no period', async () => {
  backend();
  render(<Admin />);
  expect(await screen.findByRole('group', { name: 'Період' })).toBeDefined();
  expect(screen.getByRole('link', { name: 'Мої сесії' })).toBeDefined();
});

test.each([
  ['/admin/security/readers/3f9a1c7e-2b4d-4e6f-8a1b-5c7d9e0f2a4b', 'Анонімний читач'],
  ['/admin/security/accounts/acc-1', 'Акаунт читача'],
])('%s shows no period', async (path) => {
  backend();
  window.history.replaceState(null, '', path);
  render(<Admin />);
  expect(await screen.findByRole('link', { name: '← Безпека' })).toBeDefined();
  expect(screen.queryByRole('group', { name: 'Період' })).toBeNull();
});
