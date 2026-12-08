import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { formatMoment } from './format';
import { ACCOUNT, FIXTURES } from './mock/fixtures';
import { override } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

const READER = FIXTURES.listAccounts.accounts[0];
const ID = READER?.id ?? '';
const EMAIL = READER?.email ?? '';

beforeEach(() => {
  window.history.replaceState(null, '', '/admin/security');
});

/** A backend whose list holds the fixture's reader until it is deleted; the deletions asked of it. */
function backend() {
  const deleted: unknown[] = [];
  let gone = false;
  server.use(
    override('listAccounts', () =>
      gone ? { ...FIXTURES.listAccounts, accounts: [], total: 0 } : FIXTURES.listAccounts,
    ),
    override('getAccount', () => (gone ? { account: null } : FIXTURES.getAccount)),
    override('deleteAccount', async ({ params, request }) => {
      deleted.push({ email: params['email'], ...Object(await request.json()) });
      gone = true;
      return { deleted: true };
    }),
  );
  return { deleted };
}

/** Opens the reader's Account from the Безпека list. */
async function openFromList({ editions = true } = {}) {
  const user = userEvent.setup();
  render(<Admin />);
  const block = within(await screen.findByRole('region', { name: 'Акаунти читачів' }));
  await user.click(await block.findByRole('link', { name: EMAIL }));
  const page = within(await screen.findByRole('region', { name: 'Акаунт читача' }));
  // An Edition reads by its name once its Edition card came.
  if (editions) await page.findByRole('region', { name: EDITION });
  return page;
}

/** The UA Edition's block, by the name its Edition card gives it. */
const EDITION = 'Видання Рідкісні слова';

test("a Власник opens a reader's Account from the list and reads its records per Edition, with no way to edit them", async () => {
  backend();
  const page = await openFromList();

  expect(window.location.pathname).toBe(`/admin/security/accounts/${ID}`);
  expect(page.getByRole('heading', { name: EMAIL })).toBeDefined();
  expect(page.getByText('Входи: Код з листа, Google')).toBeDefined();
  const edition = within(page.getByRole('region', { name: EDITION }));
  const facts = (name: string) => within(edition.getByRole('region', { name })).getByRole('list');
  expect(within(facts('Обране')).getByText('обруч')).toBeDefined();
  const collection = within(
    within(edition.getByRole('region', { name: 'Добірки' })).getByRole('region', {
      name: 'Для подорожі',
    }),
  );
  expect(collection.getByText('2 слова')).toBeDefined();
  expect(collection.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'обруч',
    'w_e5 (немає в базі)',
  ]);
  expect(within(facts('Приховані')).getByText('вир')).toBeDefined();
  expect(within(facts('Знаю')).getByText('обрій')).toBeDefined();
  expect(within(facts('Не знаю')).getByText('шпарка')).toBeDefined();
  const progress = within(facts('Прогрес'));
  expect(progress.getByText('Денна ціль: 25 слів')).toBeDefined();
  expect(progress.getByText('Заморозки використано: 1')).toBeDefined();
  expect(progress.getByText(/Перерва з 5 лист\. 2026 р\. · 3 дн\./)).toBeDefined();
  expect(
    await within(facts('Відзнаки')).findByText('Тиждень поспіль · 2 лист. 2026 р.'),
  ).toBeDefined();
  expect(within(facts('Налаштування')).getByText('Тема: Темна')).toBeDefined();
  expect(within(facts('Активність')).getByText('Переглянуті: 1 слово')).toBeDefined();
  expect(edition.queryByRole('region', { name: 'Інші записи' })).toBeNull();
  expect(page.queryAllByRole('textbox')).toEqual([]);
  expect(page.getAllByRole('button').map((button) => button.textContent)).toEqual([
    'Видалити акаунт',
  ]);
});

test('each Edition opens with tiles of the reader, the Level as a bar to the next', async () => {
  backend();
  const page = await openFromList();

  const edition = within(page.getByRole('region', { name: EDITION }));
  const tiles = within(edition.getByRole('region', { name: 'Підсумок' }));
  const tile = (name: string) => within(tiles.getByRole('group', { name }));
  expect(tiles.getAllByRole('group').map((each) => each.getAttribute('aria-label'))).toEqual([
    'Серія',
    'XP',
    'Активні дні',
    'Обране',
    'Добірки',
  ]);
  expect(tile('XP').getByText('20')).toBeDefined();
  // The level and its name wrap as whole words on a narrow tile, never cut.
  expect(await tile('XP').findByText('Рівень 0 ·')).toBeDefined();
  expect(tile('XP').getByText('Новачок').className).toContain('whitespace-nowrap');
  expect(tile('XP').getByText('Рівень 0 ·').parentElement?.className).not.toContain('truncate');
  expect(tile('XP').getByRole('meter', { name: 'До рівня 1' })).toBeDefined();
  expect(tile('Обране').getByText('1')).toBeDefined();
  expect(tile('Добірки').getByText('1')).toBeDefined();
  expect(tile('Серія').getByText(/^Найкраща: \d+ дн\.$/)).toBeDefined();
});

test('«Знаю / Не знаю» is a donut with the share known, the XP of each day a chart', async () => {
  backend();
  const page = await openFromList();

  const edition = within(page.getByRole('region', { name: EDITION }));
  const knowledge = within(edition.getByRole('figure', { name: 'Знаю / Не знаю' }));
  expect(knowledge.getByText('50 %')).toBeDefined();
  expect(knowledge.getByText('Знаю')).toBeDefined();
  expect(knowledge.getByText('Не знаю')).toBeDefined();
  const days = within(edition.getByRole('figure', { name: 'XP за днями' }));
  // The readout for screen readers: one line a day of the 30, the last the latest with XP.
  expect(days.getAllByRole('listitem')).toHaveLength(30);
});

test('a long list of Words shows its first 20 as chips and the rest on «Показати всі»', async () => {
  backend();
  const user = userEvent.setup();
  withRecords(
    Array.from({ length: 25 }, (_, index) => ({
      key: `knowledge.w_${String(index)}`,
      value: { mark: 'known', step: null, reviewDay: null, learned: false },
    })),
  );
  const page = await openFromList();

  const known = within(
    within(page.getByRole('region', { name: EDITION })).getByRole('region', { name: 'Знаю' }),
  );
  expect(known.getAllByRole('listitem')).toHaveLength(20);
  await user.click(known.getByRole('button', { name: 'Показати всі (25)' }));
  expect(known.getAllByRole('listitem')).toHaveLength(25);
  expect(known.queryByRole('button')).toBeNull();
});

test('the card «Сесії» lists every Session with when it began and was last used', async () => {
  backend();
  const page = await openFromList();

  const sessions = within(page.getByRole('region', { name: 'Сесії' }));
  expect(sessions.getByText('Усього: 2')).toBeDefined();
  expect(sessions.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
    ACCOUNT.sessions.map(
      ({ startedAt, lastUsedAt }) =>
        `Почалася ${formatMoment(startedAt)} · востаннє ${formatMoment(lastUsedAt)}`,
    ),
  );
});

test('an Account with no Session says so', async () => {
  backend();
  server.use(override('getAccount', () => ({ account: { ...ACCOUNT, sessions: [] } })));
  const page = await openFromList();

  const sessions = within(page.getByRole('region', { name: 'Сесії' }));
  expect(sessions.getByText('Немає активних сесій')).toBeDefined();
  expect(sessions.queryAllByRole('listitem')).toEqual([]);
});

test('an Account with no Sync records says so', async () => {
  backend();
  server.use(override('getAccount', () => ({ account: { ...ACCOUNT, editions: [] } })));
  const page = await openFromList({ editions: false });

  expect(page.getByText('Немає даних синхронізації.')).toBeDefined();
  expect(page.queryByRole('region', { name: /Видання/ })).toBeNull();
});

test('a Власник deletes the Account from its page with a reason, and it leaves the list', async () => {
  const { deleted } = backend();
  const user = userEvent.setup();
  const page = await openFromList();

  await user.click(page.getByRole('button', { name: 'Видалити акаунт' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText('небезпечна дія')).toBeDefined();
  const confirm = dialog.getByRole('button', { name: 'Видалити акаунт' });
  expect(confirm).toHaveProperty('disabled', true);
  await user.type(dialog.getByLabelText('Причина'), 'test Account');
  await user.click(confirm);

  const block = within(await screen.findByRole('region', { name: 'Акаунти читачів' }));
  expect(deleted).toEqual([{ email: EMAIL, reason: 'test Account' }]);
  expect(window.location.pathname).toBe('/admin/security');
  await waitFor(() => {
    expect(block.queryByRole('row', { name: new RegExp(EMAIL) })).toBeNull();
  });
});

test('an Account no longer there says so', async () => {
  backend();
  server.use(override('getAccount', () => ({ account: null })));
  window.history.replaceState(null, '', `/admin/security/accounts/${ID}`);
  render(<Admin />);

  expect(await screen.findByText('Цього акаунта немає: його видалено.')).toBeDefined();
});

/** An XP log record of the Account under its id. */
/** A Sync record's value, as the contract types it. */
type RecordValue = (typeof ACCOUNT)['editions'][number]['records'][number]['value'];

const xpRecord = (id: string, value: RecordValue) => ({
  key: `xp.${id}`,
  value,
  changedAt: 1,
});

test('the Account page folds the XP log as the Core does: only the records after the latest reset marker by instant, in any order', async () => {
  backend();
  const at = (day: string) => ({ date: `2026-11-${day}`, at: `2026-11-${day}T10:00:00.000Z` });
  const records = [
    // The latest reset marker by instant comes first in the server's order.
    xpRecord('r2', { kind: 'reset', ...at('05') }),
    xpRecord('x1', { kind: 'xp', ...at('01'), source: 'quick-question', amount: 9 }),
    xpRecord('r1', { kind: 'reset', ...at('02') }),
    xpRecord('g1', { kind: 'word-goal', ...at('03'), goal: 25 }),
    xpRecord('f1', { kind: 'freeze', ...at('03') }),
    xpRecord('b1', { kind: 'break', ...at('03'), days: 2 }),
    xpRecord('bd1', { kind: 'badge', ...at('03'), badge: 'streak-7' }),
    xpRecord('x2', { kind: 'xp', ...at('06'), source: 'quick-question', amount: 4 }),
    xpRecord('x3', { kind: 'xp', ...at('04'), source: 'quick-question', amount: 6 }),
    xpRecord('f2', { kind: 'freeze', ...at('07') }),
    xpRecord('dg', { kind: 'daily-goal', ...at('06'), goal: 50 }),
    xpRecord('gm', { kind: 'goal-met', ...at('06') }),
    xpRecord('bo', { kind: 'badge-opened', ...at('06'), badge: 'streak-7' }),
    xpRecord('wa', { kind: 'wrong-answer', ...at('06'), mode: 'quiz' }),
  ];
  server.use(
    override('getAccount', () => ({
      account: {
        ...ACCOUNT,
        editions: [{ editionId: 'uk', records, entries: [] }],
      },
    })),
  );
  const page = await openFromList();

  const edition = within(page.getByRole('region', { name: EDITION }));
  const progress = within(edition.getByRole('region', { name: 'Прогрес' }));
  // The Level waits for the Edition card; the Streak ended long before today.
  await waitFor(() => {
    expect(progress.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      // A reset leaves the Daily Goal set before it, as the Core folds it.
      'Денна ціль: 25 слів',
      'Денну ціль виконано: 1 дн.',
      'Заморозки залишилось: 1',
      'Заморозки використано: 1',
    ]);
  });
  expect(edition.queryByRole('region', { name: 'Інші записи' })).toBeNull();
});

/** The Account's records in the UA Edition, every other part of the fixture kept. */
function withRecords(records: readonly { key: string; value: RecordValue }[]) {
  server.use(
    override('getAccount', () => ({
      account: {
        ...ACCOUNT,
        editions: [
          {
            editionId: 'uk',
            records: records.map((record, index) => ({ ...record, changedAt: index + 1 })),
            entries: [],
          },
        ],
      },
    })),
  );
}

/** The lines of a block of the UA Edition on the Account page. */
const linesOf = (page: Awaited<ReturnType<typeof openFromList>>, name: string) =>
  within(within(page.getByRole('region', { name: EDITION })).getByRole('region', { name }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

/** The bars of a chart of the UA Edition on the Account page, each «name: count». */
const barsOf = (page: Awaited<ReturnType<typeof openFromList>>, name: string) =>
  within(within(page.getByRole('region', { name: EDITION })).getByRole('figure', { name }))
    .getAllByRole('listitem')
    .map((item) => {
      const [label, count] = item.querySelectorAll(':scope > span > span');
      return `${String(label?.textContent)}: ${String(count?.textContent)}`;
    });

test('the Games read as bars per Game Mode, the Moods as each Mood chosen by its name and count', async () => {
  backend();
  const at = (id: string, mode: string, right: boolean) =>
    xpRecord(id, {
      ...(right
        ? { kind: 'xp', source: 'game-round', amount: 2, mode }
        : { kind: 'wrong-answer', mode }),
      date: '2026-11-03',
      at: `2026-11-03T10:0${id.slice(-1)}:00.000Z`,
    });
  withRecords([
    at('a1', 'guess-word', true),
    at('a2', 'guess-word', true),
    at('a3', 'guess-word', false),
    at('a4', 'pairs', false),
    { key: 'mood.2026-11-03', value: { date: '2026-11-03', choice: 'calm' } },
    { key: 'mood.2026-11-04', value: { date: '2026-11-04', choice: 'skipped' } },
    { key: 'mood.2026-11-05', value: { date: '2026-11-05', choice: 'joyful' } },
    { key: 'mood.2026-11-06', value: { date: '2026-11-06', choice: 'joyful' } },
    { key: 'mood.2026-11-07', value: { date: '2026-11-07', choice: 'unpicked' } },
  ]);
  const page = await openFromList();

  expect(barsOf(page, 'Ігри')).toEqual(['Гра «Вгадай слово»: 2', 'Гра «Пари»: 0']);
  await waitFor(() => {
    expect(barsOf(page, 'Настрої')).toEqual([
      'Радісно: 2',
      'Спокійно: 1',
      'Пропущено: 1',
      'Без вибору: 1',
    ]);
  });
  expect(page.queryByText('лише чи обрано, не який')).toBeNull();
});

test('the Account page names every setting and its value in Ukrainian, and one it does not know as it is kept', async () => {
  backend();
  withRecords([
    { key: 'settings.theme', value: 'system' },
    { key: 'settings.textSize', value: 'larger' },
    { key: 'settings.fontSize', value: 'L' },
    { key: 'settings.hideStreak', value: true },
    { key: 'settings.selfCheck', value: false },
    { key: 'settings.seasonalDecor', value: true },
    { key: 'settings.narratorVoice', value: 'taras' },
    { key: 'settings.rarityRange', value: { from: 1, to: 3 } },
    { key: 'settings.readerName', value: 'Оля' },
    { key: 'settings.theme2', value: 'dark' },
    { key: 'settings.selfCheck', value: 'yes' },
    { key: 'settings.fontSize', value: 'XXL' },
  ]);
  const page = await openFromList();

  await waitFor(() => {
    expect(linesOf(page, 'Налаштування')).toContain('Голос диктора: Тарас');
  });
  expect(linesOf(page, 'Налаштування')).toEqual([
    'Тема: Як у системі',
    'Шрифт і розмір: Більший',
    'Старий розмір шрифту: L',
    'Без лічильників: увімкнено',
    'Перевір себе: вимкнено',
    'Сезонний декор: увімкнено',
    'Голос диктора: Тарас',
    'Рідкість: від 1 до 3',
    'Імʼя: Оля',
    'theme2: "dark"',
    'selfCheck: "yes"',
    'fontSize: "XXL"',
  ]);
});

test('the Account page names the synced kinds it knows, the Best results after the latest reset marker, and counts only the rest under «Інші записи»', async () => {
  backend();
  const day = (date: string) => ({ date, at: `${date}T10:00:00.000Z` });
  withRecords([
    { key: 'history.w_a1', value: { seenAt: '2026-11-01T10:00:00.000Z', wordOfTheDay: false } },
    { key: 'history.w_b2', value: { seenAt: '2026-11-02T10:00:00.000Z', wordOfTheDay: true } },
    { key: 'activeDays.2026-10-02', value: true },
    { key: 'activeDays.2026-10-05', value: true },
    { key: 'activeDays.2026-10-03', value: true },
    { key: 'confirmed.w_a1', value: '2026-11-03T10:00:00.000Z' },
    { key: 'correctionsWorkedThrough.c_a1', value: true },
    { key: 'curatedCollections.opened.cc_a1', value: true },
    { key: 'xp.r1', value: { kind: 'reset', ...day('2026-11-04') } },
    { key: 'game.bestRight.stress', value: 9 },
    { key: 'game.bestRight.guess-word~r1', value: 12 },
    { key: 'game.bestRight.no-such-mode~r1', value: 3 },
    { key: 'game.best.guess-word~r1', value: 15 },
    { key: 'mix.categories.nature', value: true },
    { key: 'mix.categories.city', value: false },
  ]);
  const page = await openFromList();

  expect(linesOf(page, 'Активність')).toEqual([
    'Переглянуті: 2 слова',
    'Активні дні до 1.0: 3, останній 5 жовт. 2026 р.',
    'Підтверджені: 1 слово',
    'Розібрані виправлення: 1',
    'Відкриті добірки редакції: 1',
  ]);
  expect(barsOf(page, 'Найкраще в грі')).toEqual(['Гра «Вгадай слово»: 12', 'no-such-mode: 3']);
  // The Best results kept before, which counted Rounds passed, are not read.
  expect(linesOf(page, 'Інші записи')).toEqual(['Ігри: 1']);
  // The fixture's Edition card names no Category, so each reads by its id.
  expect(linesOf(page, 'Мікс')).toEqual([
    'Категорія «nature»: у Міксі',
    'Категорія «city»: не в Міксі',
  ]);
});

test('the Account page reads the XP days the Core folds old records into, beside the records kept, each record once', async () => {
  backend();
  const hours = (count: number) => count * 3_600_000;
  withRecords([
    {
      key: 'xpDay.2026-10-01-4-abc',
      value: {
        date: '2026-10-01',
        rows: {
          // Before the reset marker of the day: it no longer counts.
          x0: { at: '2026-10-01T00:30:00.000Z', source: 'quick-question', amount: 50 },
          r1: { kind: 'reset', t: hours(1) },
          x1: { t: hours(10), source: 'quick-question', amount: 9 },
          f1: { kind: 'freeze', t: hours(11) },
          b1: { kind: 'badge', t: hours(12), badge: 'streak-7' },
          // No record of the log: left out, as the Core leaves it out.
          junk: { kind: 'no-such-kind', t: hours(13) },
        },
      },
    },
    {
      key: 'xpDay.2026-11-06-1-def',
      value: {
        date: '2026-11-06',
        rows: { x2: { t: hours(10), source: 'quick-question', amount: 4 } },
      },
    },
    // The records folded leave tombstones; one is kept beside its XP day too.
    { key: 'xp.x1', value: null },
    { key: 'xp.f1', value: null },
    {
      key: 'xp.x2',
      value: {
        kind: 'xp',
        date: '2026-11-06',
        at: '2026-11-06T10:00:00.000Z',
        source: 'quick-question',
        amount: 4,
      },
    },
    { key: 'game.bestRight.guess-word~r1', value: 12 },
  ]);
  const page = await openFromList();

  await waitFor(() => {
    expect(linesOf(page, 'Прогрес')).toEqual([
      'Заморозки залишилось: 2',
      'Заморозки використано: 1',
    ]);
  });
  expect(linesOf(page, 'Відзнаки')).toEqual(['Тиждень поспіль · 1 жовт. 2026 р.']);
  // The reset marker folded into an XP day is the latest, so the Best result after it counts.
  expect(barsOf(page, 'Найкраще в грі')).toEqual(['Гра «Вгадай слово»: 12']);
  expect(
    within(page.getByRole('region', { name: EDITION })).queryByRole('region', {
      name: 'Інші записи',
    }),
  ).toBeNull();
});
