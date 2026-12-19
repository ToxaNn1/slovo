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
          { kind: 'word', id: 'w_a1' },
          { kind: 'word', id: 'w_c3' },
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
    body: { fields: { lemma: 'обручик', primaryDefinition: 'Невеликий обруч. Іграшка.' } },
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
          { kind: 'word', id: 'w_a1' },
          { kind: 'idiom', id: 'i_b2' },
          { kind: 'word', id: 'w_c3' },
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
