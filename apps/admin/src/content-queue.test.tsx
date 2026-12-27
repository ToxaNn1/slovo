import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { FIXTURES, QUEUE_BATCH as BATCH, QUEUE_REPORT as REPORT } from './mock/fixtures';
import { override, type Refusal, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

const QUEUE = FIXTURES.contentQueue;

beforeEach(() => {
  window.history.replaceState(null, '', '/admin/content/queue');
});

/** The writes the backend received: their path and body. */
function writes() {
  const received: { path: string; body: unknown }[] = [];
  const receive = async (request: Request) => {
    received.push({ path: new URL(request.url).pathname, body: await request.json() });
  };
  server.use(
    override('contentQueue.resolveFlag', async ({ request }) => {
      await receive(request);
      return QUEUE.resolveFlag;
    }),
    override('contentQueue.resolveReport', async ({ request }) => {
      await receive(request);
      return QUEUE.resolveReport;
    }),
  );
  return received;
}

/** The dialog on top: a confirmation opened over the batch window. */
async function topDialog() {
  const dialogs = await screen.findAllByRole('dialog');
  const top = dialogs[dialogs.length - 1];
  if (top === undefined) throw new Error('No dialog is open');
  return within(top);
}

async function confirmWith(reason: string, button: string) {
  const user = userEvent.setup();
  const dialog = await topDialog();
  await user.type(dialog.getByLabelText('Причина'), reason);
  await user.click(dialog.getByRole('button', { name: button }));
}

test('an accepted flag is written with its reason', async () => {
  const received = writes();
  const user = userEvent.setup();
  render(<Admin />);

  const flags = within(await screen.findByRole('region', { name: 'Прапорці' }));
  expect(await flags.findByText(/Цитату не знайдено/)).toBeDefined();
  await user.click(flags.getByRole('button', { name: 'Прийняти' }));
  await confirmWith('quote fixed', 'Прийняти');

  await screen.findByRole('region', { name: 'Прапорці' });
  expect(received).toEqual([
    {
      path: '/v1/admin/content-queue/flags/7',
      body: { decision: 'accept', reason: 'quote fixed' },
    },
  ]);
});

test('a Mistake Report reads its type and versions; «Вирішено» resolves it', async () => {
  const received = writes();
  const user = userEvent.setup();
  render(<Admin />);
  const reports = within(await screen.findByRole('region', { name: 'Помилки в записах' }));

  const report = within(await reports.findByRole('listitem'));
  expect(report.getByText(/наголос/)).toBeDefined();
  expect(report.getByText(/версія застосунку 0\.8\.0/)).toBeDefined();
  expect(report.getByText(/версія контенту 2/)).toBeDefined();
  expect(report.getByText(REPORT.comment)).toBeDefined();
  await user.click(report.getByRole('button', { name: 'Вирішено' }));
  await confirmWith('fixed in v3', 'Вирішено');

  await screen.findByRole('region', { name: 'Помилки в записах' });
  expect(received).toEqual([
    {
      path: `/v1/admin/content-queue/reports/${REPORT.id}/resolve`,
      body: { reason: 'fixed in v3' },
    },
  ]);
});

test('a Mistake Report opens the whole Entry it names and links the email of a signed-in reader', async () => {
  const user = userEvent.setup();
  render(<Admin />);
  const reports = within(await screen.findByRole('region', { name: 'Помилки в записах' }));
  const report = within(await reports.findByRole('listitem'));

  const email = report.getByRole('link', { name: 'reader@example.com' });
  expect(email.getAttribute('href')).toBe('mailto:reader@example.com');
  expect(report.queryByText('Лінія, де небо ніби сходиться з землею.')).toBeNull();
  await user.click(report.getByRole('button', { name: 'Показати запис w_b2' }));

  const entry = within(report.getByRole('article', { name: 'Запис w_b2' }));
  expect(entry.getByText('Лема')).toBeDefined();
  expect(entry.getByText('Лінія, де небо ніби сходиться з землею.')).toBeDefined();
});

test('a report on the options of a Round names its Game Mode, every option, the right one and the chosen one', async () => {
  server.use(
    override('contentQueue.reports', () => ({
      reports: [
        {
          ...REPORT,
          type: 'options' as const,
          comment: 'Два варіанти правильні.',
          round: {
            mode: 'guess-word',
            options: [
              { key: 'w_kvasha', text: 'кваша' },
              { key: 'own-1', text: 'кисіль' },
              { key: 'own-2', text: 'узвар' },
            ],
            right: 'w_kvasha',
            chosen: 'own-1',
          },
        },
      ],
    })),
  );
  render(<Admin />);
  const reports = within(await screen.findByRole('region', { name: 'Помилки в записах' }));
  const round = within(await reports.findByRole('list', { name: 'Варіанти раунду' }));

  expect(reports.getByText(/варіанти гри/)).toBeDefined();
  expect(reports.getByText('Гра «Вгадай слово»')).toBeDefined();
  expect(round.getAllByRole('listitem').map((option) => option.textContent)).toEqual([
    'кваша (правильний)',
    'кисіль (обрано)',
    'узвар',
  ]);
});

test('an anonymous report names no reader; one whose Entry is gone says so', async () => {
  server.use(
    override('contentQueue.reports', () => ({
      reports: [{ ...REPORT, entry: null, accountEmail: null }],
    })),
  );
  const user = userEvent.setup();
  render(<Admin />);
  const reports = within(await screen.findByRole('region', { name: 'Помилки в записах' }));
  const report = within(await reports.findByRole('listitem'));

  expect(report.getByText(/анонімно/)).toBeDefined();
  expect(report.queryByRole('link')).toBeNull();
  await user.click(report.getByRole('button', { name: 'Показати запис w_b2' }));
  expect(report.getByText('Запису з таким id у виданні немає.')).toBeDefined();
});

test('an empty queue reads «Усе перевірено»', async () => {
  server.use(
    override('contentQueue.batches', () => ({ batches: [] })),
    override('contentQueue.flags', () => ({ flags: [] })),
    override('contentQueue.reports', () => ({ reports: [] })),
  );
  render(<Admin />);

  expect(await screen.findByText('Усе перевірено')).toBeDefined();
  expect(screen.queryByRole('region', { name: 'Пачки Агентів' })).toBeNull();
});

test('the Контент link counts the open batches of the Edition filter', async () => {
  const asked: string[] = [];
  server.use(
    override('contentQueue.batches', ({ request }) => {
      asked.push(new URL(request.url).search);
      return QUEUE.batches;
    }),
  );
  window.history.replaceState(null, '', '/admin/?edition=uk');
  render(<Admin />);
  const nav = within(await screen.findByRole('navigation', { name: 'Розділи' }));

  expect(await nav.findByRole('link', { name: /^Контент\s*1$/ })).toBeDefined();
  expect(asked.some((search) => search.includes('uk'))).toBe(true);
});

test('a queue write keeps its confirmation open until it ends, and a refusal stays in it', async () => {
  let answer: (refused: Refusal) => void = () => undefined;
  const received: unknown[] = [];
  server.use(
    override('contentQueue.resolveFlag', async ({ request }) => {
      received.push(await request.json());
      return new Promise<Refusal>((resolve) => {
        answer = resolve;
      });
    }),
  );
  const user = userEvent.setup();
  render(<Admin />);
  const flags = within(await screen.findByRole('region', { name: 'Прапорці' }));

  await user.click(await flags.findByRole('button', { name: 'Прийняти' }));
  await confirmWith('quote fixed', 'Прийняти');

  const dialog = await topDialog();
  await waitFor(() => {
    expect(received).toHaveLength(1);
  });
  expect(dialog.getByRole('button', { name: 'Прийняти' })).toHaveProperty('disabled', true);
  answer(refusal(500, { code: 'INTERNAL_SERVER_ERROR', status: 500 }));

  expect(await dialog.findByRole('alert')).toBeDefined();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
});

test('a queue that fails to load says so', async () => {
  server.use(
    override('contentQueue.batches', () => refusal(502, {})),
    override('contentQueue.flags', () => refusal(502, {})),
    override('contentQueue.reports', () => refusal(502, {})),
  );
  render(<Admin />);

  expect(await screen.findByText('Не вдалося завантажити чергу.')).toBeDefined();
});

/** The writes of a held Batch the backend received: their method, path and body. */
function heldWrites() {
  const received: { method: string; path: string; body: unknown }[] = [];
  const receive = async (request: Request) => {
    received.push({
      method: request.method,
      path: new URL(request.url).pathname,
      body: await request.json(),
    });
  };
  server.use(
    override('contentQueue.publishBatch', async ({ request }) => {
      await receive(request);
      return QUEUE.publishBatch;
    }),
    override('contentQueue.rejectBatch', async ({ request }) => {
      await receive(request);
      return QUEUE.rejectBatch;
    }),
    override('contentQueue.editDraft', async ({ request }) => {
      await receive(request);
      return QUEUE.editDraft;
    }),
    override('content.openBatch', async ({ request }) => {
      await receive(request);
      return FIXTURES.content.openBatch;
    }),
  );
  return received;
}

/** The card of the fixture's held Batch. */
async function heldCard() {
  return within(await screen.findByRole('article', { name: `Пачка агент · ${BATCH.author}` }));
}

/** Opens the window of the fixture's held Batch from its card. */
async function openHeld() {
  const user = userEvent.setup();
  render(<Admin />);
  await user.click((await heldCard()).getByRole('button', { name: 'Переглянути слова' }));
  const window = within(await screen.findByRole('dialog'));
  await window.findByRole('list', { name: /^Записи пачки/ });
  return { user, window };
}

test('a held Batch is its own card: its Агент, «готова», description, date and new and changed records', async () => {
  render(<Admin />);
  const card = await heldCard();

  expect(card.getByText(`агент · ${BATCH.author}`)).toBeDefined();
  expect(card.getByText('готова')).toBeDefined();
  expect(card.queryByText('понад поріг')).toBeNull();
  expect(card.getByText(BATCH.description)).toBeDefined();
  expect(card.getByText('нові 3')).toBeDefined();
  expect(card.getByText('зміни 2')).toBeDefined();
  expect(card.getByRole('button', { name: 'Відхилити' })).toBeDefined();
  expect(screen.queryByRole('region', { name: 'Пачки Агентів' })).toBeNull();
});

test('a held Batch over the alert limit reads «понад поріг»', async () => {
  server.use(
    override('contentQueue.batches', () => ({ batches: [{ ...BATCH, overLimit: true }] })),
  );
  render(<Admin />);
  const card = await heldCard();

  expect(card.getByText('понад поріг')).toBeDefined();
  expect(card.queryByText('готова')).toBeNull();
});

test('«Відхилити» on a card returns the whole Batch to the Агент after «Відхилити пачку?»', async () => {
  const received = heldWrites();
  const user = userEvent.setup();
  render(<Admin />);
  await user.click((await heldCard()).getByRole('button', { name: 'Відхилити' }));

  expect((await topDialog()).getByText('Відхилити пачку?')).toBeDefined();
  await confirmWith('off topic', 'Відхилити');

  await waitFor(() => {
    expect(received).toEqual([
      {
        method: 'POST',
        path: `/v1/admin/content-queue/batches/${BATCH.id}/reject`,
        body: { reason: 'off topic' },
      },
    ]);
  });
});

test('the Batch window lists every Draft ticked, with its short line and what it does', async () => {
  const { user, window } = await openHeld();

  expect(window.getByRole('heading', { level: 2 }).textContent).toBe(`агент · ${BATCH.author}`);
  expect(window.getByText(new RegExp(BATCH.description))).toBeDefined();
  const list = within(window.getByRole('list', { name: /^Записи пачки/ }));
  expect(list.getAllByRole('button').map((row) => row.textContent)).toEqual([
    'обручикНевеликий обруч.нове',
    'бити байдикиЛедарювати.зміна',
    'кшталтФорма, вигляд.знято',
  ]);
  expect(list.getAllByRole('checkbox', { checked: true })).toHaveLength(3);
  expect(window.getByText('Вибрано 3 з 3')).toBeDefined();
  expect(window.getByText('Показано 3 з 3 записів пачки')).toBeDefined();

  await user.click(window.getByRole('button', { name: 'Зняти всі' }));
  expect(window.getByText('Вибрано 0 з 3')).toBeDefined();
  expect(window.getByRole('button', { name: 'Опублікувати вибрані · 0' })).toHaveProperty(
    'disabled',
    true,
  );
  await user.click(window.getByRole('button', { name: 'Вибрати всі' }));
  expect(window.getByText('Вибрано 3 з 3')).toBeDefined();

  await user.click(window.getByRole('tab', { name: 'Зміни1' }));
  expect(window.getByText('Показано 1 з 3 записів пачки')).toBeDefined();
});

test('a Draft reads first: its stressed letter, grammar and, for a changed field, the old value struck out beside the new', async () => {
  const { user, window } = await openHeld();

  const heading = window.getByRole('heading', { level: 3 });
  expect(heading.textContent).toBe('обручик');
  expect(heading.querySelector('u')?.textContent).toBe('у');
  expect(window.getByText('Наголос: обру́чик')).toBeDefined();
  expect(window.getByText('іменник · чоловічий')).toBeDefined();
  expect(window.getByText('Невеликий обруч.', { selector: 'dd' })).toBeDefined();
  expect(window.queryByLabelText('Лема')).toBeNull();

  await user.click(window.getByRole('button', { name: /^бити байдики/ }));
  expect(window.getByText('Байдикувати.').tagName).toBe('DEL');
  expect(window.getByText('Ледарювати.', { selector: 'ins' })).toBeDefined();
});

test('«Не публікувати цей запис» unticks a Draft; «Опублікувати вибрані» publishes the ticked ones and returns the rest', async () => {
  const received = heldWrites();
  const { user, window } = await openHeld();

  await user.click(window.getByRole('button', { name: /^бити байдики/ }));
  await user.click(window.getByRole('button', { name: 'Не публікувати цей запис' }));
  expect(window.getByText('Вибрано 2 з 3')).toBeDefined();
  expect(window.getByRole('button', { name: 'Включити в публікацію' })).toBeDefined();
  await user.click(window.getByRole('button', { name: 'Опублікувати вибрані · 2' }));

  const dialog = await topDialog();
  expect(dialog.getByText('Опублікувати 2 записи?')).toBeDefined();
  expect(
    dialog.getByText(
      'Вибрані записи зʼявляться в застосунку одразу. Невибрані повернуться Агенту.',
    ),
  ).toBeDefined();
  await confirmWith('checked the wave', 'Опублікувати');

  expect(await screen.findByText(/^Опубліковано 1 запис/)).toBeDefined();
  expect(screen.getByText(/Пропущено: бити байдики/)).toBeDefined();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(received).toEqual([
    {
      method: 'POST',
      path: `/v1/admin/content-queue/batches/${BATCH.id}/publish`,
      body: {
        records: [
          { kind: 'word', id: 'w_a1', revision: 'draft-1' },
          { kind: 'word', id: 'w_c3', revision: 'draft-3' },
        ],
        reason: 'checked the wave',
      },
    },
  ]);
});

test('«Відхилити все» returns every Draft after a dangerous confirmation', async () => {
  const received = heldWrites();
  const { user, window } = await openHeld();

  await user.click(window.getByRole('button', { name: 'Відхилити все' }));
  await confirmWith('redo the wave', 'Відхилити все');

  await waitFor(() => {
    expect(received.map((write) => write.path)).toEqual([
      `/v1/admin/content-queue/batches/${BATCH.id}/reject`,
    ]);
  });
});

test('«Редагувати» opens the Draft in the record form; a save changes the Draft and publishes nothing', async () => {
  const received = heldWrites();
  const { user, window } = await openHeld();

  await user.click(window.getByRole('button', { name: 'Редагувати' }));
  const lemma = await window.findByLabelText('Лема');
  expect(lemma).toHaveProperty('value', 'обручик');
  await user.click(window.getByRole('button', { name: 'Скасувати' }));
  expect(window.queryByLabelText('Лема')).toBeNull();

  await user.click(window.getByRole('button', { name: 'Редагувати' }));
  await user.type(await window.findByLabelText('Основне тлумачення'), ' Іграшка.');
  await user.click(window.getByRole('button', { name: 'Зберегти' }));

  expect(await window.findByText('Чернетку збережено')).toBeDefined();
  expect(received).toHaveLength(1);
  expect(received[0]).toMatchObject({
    method: 'PUT',
    path: `/v1/admin/content-queue/batches/${BATCH.id}/drafts/word/w_a1`,
    body: {
      fields: { lemma: 'обручик', primaryDefinition: 'Невеликий обруч. Іграшка.' },
      revision: 'draft-1',
    },
  });
});

/** Two held Batches, as the queue lists them. */
const TWO_HELD = ['a', 'b'].map((letter, index) => ({
  ...BATCH,
  id: `00000000-0000-4000-8000-00000000001${String(index + 1)}`,
  description: `wave ${letter}`,
}));

test('ticked held Batches are published whole at one confirmation', async () => {
  server.use(override('contentQueue.batches', () => ({ batches: TWO_HELD })));
  const received = heldWrites();
  const user = userEvent.setup();
  render(<Admin />);
  const bar = within(await screen.findByRole('group', { name: 'Дії з вибраними пачками' }));
  expect(bar.getByRole('button', { name: 'Опублікувати вибрані · 0' })).toHaveProperty(
    'disabled',
    true,
  );

  await user.click(bar.getByRole('checkbox', { name: 'Вибрати всі' }));
  await user.click(bar.getByRole('button', { name: 'Опублікувати вибрані · 2' }));
  expect((await topDialog()).getByText('Опублікувати 2 пачки?')).toBeDefined();
  await confirmWith('checked the wave', 'Опублікувати');

  expect(
    await screen.findByText('Опубліковано 2 пачки: 2 записи. Пропущено 2 записи.'),
  ).toBeDefined();
  expect(received).toEqual(
    TWO_HELD.map((batch) => ({
      method: 'POST',
      path: `/v1/admin/content-queue/batches/${batch.id}/publish`,
      body: {
        records: [
          { kind: 'word', id: 'w_a1', revision: 'draft-1' },
          { kind: 'idiom', id: 'i_b2', revision: 'draft-2' },
          { kind: 'word', id: 'w_c3', revision: 'draft-3' },
        ],
        reason: 'checked the wave',
      },
    })),
  );
});

test('a ticked held Batch is rejected whole; the unticked one stays', async () => {
  server.use(override('contentQueue.batches', () => ({ batches: TWO_HELD })));
  const received = heldWrites();
  const user = userEvent.setup();
  render(<Admin />);
  await user.click(await screen.findByRole('checkbox', { name: 'Вибрати пачку wave b' }));
  const bar = within(screen.getByRole('group', { name: 'Дії з вибраними пачками' }));
  await user.click(bar.getByRole('button', { name: 'Відхилити вибрані · 1' }));
  await confirmWith('redo', 'Відхилити');

  expect(await screen.findByText('Відхилено 1 пачку: 3 записи повернуто Агенту.')).toBeDefined();
  expect(received.map((write) => write.path)).toEqual([
    `/v1/admin/content-queue/batches/${TWO_HELD[1]?.id ?? ''}/reject`,
  ]);
});

type Records = typeof QUEUE.batchRecords;
type Draft = Records['records'][number];

/** The fixture's Drafts with the first one written again by the Агент. */
const REWRITTEN = {
  revision: 'batch-2',
  records: QUEUE.batchRecords.records.map((record) =>
    record.id === 'w_a1'
      ? {
          ...record,
          revision: 'draft-1b',
          fields: { ...record.fields, primaryDefinition: 'Нове тлумачення.' },
        }
      : record,
  ),
} satisfies Records;

/** The refusal of a write over a Draft that changed since it was read. */
const changedRefusal = () =>
  refusal(409, {
    defined: true,
    code: 'CHANGED',
    status: 409,
    message: 'A Draft changed since it was read: read the Batch again',
    data: { records: [{ kind: 'word', id: 'w_a1' }] },
  });

test('a ticked Batch that changed since is left out by name, the others are published', async () => {
  server.use(
    override('contentQueue.batches', () => ({ batches: TWO_HELD })),
    override('contentQueue.batchRecords', ({ request }) =>
      request.url.includes(TWO_HELD[0]?.id ?? '') ? REWRITTEN : QUEUE.batchRecords,
    ),
  );
  const received = heldWrites();
  const user = userEvent.setup();
  render(<Admin />);
  const bar = within(await screen.findByRole('group', { name: 'Дії з вибраними пачками' }));
  await user.click(bar.getByRole('checkbox', { name: 'Вибрати всі' }));
  await user.click(bar.getByRole('button', { name: 'Опублікувати вибрані · 2' }));
  await confirmWith('checked the wave', 'Опублікувати');

  const alert = await (await topDialog()).findByRole('alert');
  expect(alert.textContent).toContain('Опубліковано 1 пачку з 2.');
  expect(alert.textContent).toContain('«wave a»');
  expect(alert.textContent).not.toContain('«wave b»');
  expect(received.map((write) => write.path)).toEqual([
    `/v1/admin/content-queue/batches/${TWO_HELD[1]?.id ?? ''}/publish`,
  ]);
  expect(bar.getByText('Вибрано 0 з 2')).toBeDefined();
});

test('a Batch read in its window and then ticked is published as the window showed it', async () => {
  // The card is older than the window: the Агент wrote between them.
  server.use(
    override('contentQueue.batches', () => ({ batches: TWO_HELD })),
    override('contentQueue.batchRecords', () => REWRITTEN),
  );
  const received = heldWrites();
  const user = userEvent.setup();
  render(<Admin />);
  const [read] = await screen.findAllByRole('button', { name: 'Переглянути слова' });
  if (read === undefined) throw new Error('No card');
  await user.click(read);
  await (await topDialog()).findByText('Нове тлумачення.', { selector: 'dd' });
  await user.click((await topDialog()).getByRole('button', { name: 'Закрити' }));

  await user.click(screen.getByRole('checkbox', { name: 'Вибрати пачку wave a' }));
  await user.click(screen.getByRole('button', { name: 'Опублікувати вибрані · 1' }));
  await confirmWith('checked the wave', 'Опублікувати');

  expect(await screen.findByText(/^Опубліковано 1 пачку/)).toBeDefined();
  expect(received).toHaveLength(1);
  expect(received[0]?.body).toMatchObject({
    records: [{ id: 'w_a1', revision: 'draft-1b' }, { id: 'i_b2' }, { id: 'w_c3' }],
  });
});

test('a publish over a changed Draft writes nothing, names it and shows it anew', async () => {
  let drafts: Records = QUEUE.batchRecords;
  server.use(
    override('contentQueue.batchRecords', () => drafts),
    override('contentQueue.publishBatch', () => {
      drafts = REWRITTEN;
      return changedRefusal();
    }),
  );
  const { user, window } = await openHeld();
  await user.click(window.getByRole('button', { name: 'Опублікувати вибрані · 3' }));
  await confirmWith('checked the wave', 'Опублікувати');

  const alert = await (await topDialog()).findByRole('alert');
  expect(alert.textContent).toContain('Нічого не опубліковано');
  expect(alert.textContent).toContain('обручик');
  await user.click((await topDialog()).getByRole('button', { name: 'Скасувати' }));

  expect(window.getByRole('status').textContent).toContain('обручик');
  expect(window.getByRole('status').textContent).not.toContain('кшталт');
  expect(window.getByText('Нове тлумачення.', { selector: 'dd' })).toBeDefined();
});

test("the owner's own edit is not named as a change; another Draft written meanwhile is", async () => {
  let drafts: Records = QUEUE.batchRecords;
  const received = heldWrites();
  server.use(
    override('contentQueue.batchRecords', () => drafts),
    override('contentQueue.editDraft', () => {
      drafts = {
        revision: 'batch-3',
        records: QUEUE.batchRecords.records.map((record) => ({
          ...record,
          revision:
            record.id === 'w_a1'
              ? QUEUE.editDraft.revision
              : record.id === 'w_c3'
                ? 'draft-3b'
                : record.revision,
        })),
      };
      return QUEUE.editDraft;
    }),
  );
  const { user, window } = await openHeld();
  await user.click(window.getByRole('button', { name: 'Редагувати' }));
  await window.findByLabelText('Лема');
  await user.click(window.getByRole('button', { name: 'Зберегти' }));

  const notice = await window.findByText(/^Змінилися, відколи ви відкрили пачку/);
  expect(notice.textContent).toContain('кшталт');
  expect(notice.textContent).not.toContain('обручик');
  await user.click(window.getByRole('button', { name: 'Опублікувати вибрані · 3' }));
  await confirmWith('checked the wave', 'Опублікувати');
  await screen.findByText(/^Опубліковано 1 запис/);
  expect(received[0]?.body).toMatchObject({
    records: [
      { id: 'w_a1', revision: QUEUE.editDraft.revision },
      { id: 'i_b2', revision: 'draft-2' },
      { id: 'w_c3', revision: 'draft-3b' },
    ],
  });
});

test('an edit over a changed Draft says so and keeps the typed text', async () => {
  let drafts: Records = QUEUE.batchRecords;
  server.use(
    override('contentQueue.batchRecords', () => drafts),
    override('contentQueue.editDraft', () => {
      drafts = REWRITTEN;
      return changedRefusal();
    }),
  );
  const { user, window } = await openHeld();
  await user.click(window.getByRole('button', { name: 'Редагувати' }));
  await user.type(await window.findByLabelText('Основне тлумачення'), ' Іграшка.');
  await user.click(window.getByRole('button', { name: 'Зберегти' }));

  expect((await window.findByRole('alert')).textContent).toContain('Чернетка змінилася');
  await window.findByText(/^Змінилися, відколи ви відкрили пачку/);
  expect(window.getByLabelText('Основне тлумачення')).toHaveProperty(
    'value',
    'Невеликий обруч. Іграшка.',
  );
  await user.click(window.getByRole('button', { name: 'Скасувати' }));
  expect(window.getByText('Нове тлумачення.', { selector: 'dd' })).toBeDefined();
});

/** The rows of the open Draft: each label with the live value struck out and the Draft's. */
async function rowsOf(changes: Pick<Draft, 'fields' | 'before'>) {
  const [draft] = QUEUE.batchRecords.records;
  if (draft === undefined) throw new Error('No Draft in the fixture');
  server.use(
    override('contentQueue.batchRecords', () => ({
      revision: BATCH.revision,
      records: [{ ...draft, change: 'changed' as const, ...changes }],
    })),
  );
  const { window } = await openHeld();
  return new Map(
    window.getAllByRole('term').map((term) => {
      const value = term.nextElementSibling;
      const marked = [value?.querySelector('del'), value?.querySelector('ins')];
      return [
        term.textContent,
        marked.some((mark) => mark !== null)
          ? marked.map((mark) => mark?.textContent)
          : value?.textContent,
      ] as const;
    }),
  );
}

const WORD = { lemma: 'замок', stress: [1], partOfSpeech: 'noun', primaryDefinition: 'Споруда.' };

test('a changed lemma, stress or grammar is listed beside the live one', async () => {
  const rows = await rowsOf({
    fields: { ...WORD, stress: [3], partOfSpeech: 'verb' },
    before: WORD,
  });

  expect(rows.get('Наголос')).toEqual(['за́мок', 'замо́к']);
  expect(rows.get('Частина мови')).toEqual(['іменник', 'дієслово']);
  expect(rows.has('Лема')).toBe(false);
});

test('a field the editor does not write is listed, at the top or inside another', async () => {
  const rows = await rowsOf({
    fields: {
      ...WORD,
      id: 'w_a1',
      retired: false,
      exceptions: 'Крім назв.',
      cefr: { level: 'B2' },
      examples: [{ text: 'Старий замок.', note: 'з листа' }],
    },
    before: { ...WORD, replacedBy: 'w_9' },
  });

  expect(rows.get('Винятки')).toEqual([undefined, 'Крім назв.']);
  expect(rows.get('Замінено на')).toEqual(['w_9', undefined]);
  expect(rows.get('cefr')).toEqual([undefined, '{"level":"B2"}']);
  expect(rows.get('Приклади')).toEqual([undefined, expect.stringContaining('note: з листа')]);
  expect(rows.has('id')).toBe(false);
  expect(rows.has('Знято з ужитку')).toBe(false);
});

test('two different values that read the same are shown as they are kept', async () => {
  const rows = await rowsOf({
    fields: { ...WORD, sources: [], synonyms: ['твердиня\nфортеця'] },
    before: { ...WORD, synonyms: ['твердиня', 'фортеця'] },
  });

  expect(rows.get('Синоніми')).toEqual(['["твердиня","фортеця"]', '["твердиня\\nфортеця"]']);
  expect(rows.has('Джерела')).toBe(false);
});
