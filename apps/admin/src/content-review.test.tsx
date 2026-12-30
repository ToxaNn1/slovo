import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test } from 'vitest';

import { FIXTURES, WORD_FIELDS } from './mock/fixtures';
import { override, refusal } from './mock/handlers';
import { server } from './mock/server';
import { Admin } from './router';

beforeEach(() => {
  window.history.replaceState(null, '', '/admin/content/review?edition=uk');
});

const word = (id: string, lemma: string, primaryDefinition: string) => ({
  id,
  fields: { ...WORD_FIELDS, id, lemma, primaryDefinition },
  recordVersion: 2,
});

/**
 * The backend's records not checked yet, in order: a check or a retire takes
 * one out; the bodies of every check and retire, in turn.
 */
function unchecked(
  ...records: { id: string; fields: Record<string, unknown>; recordVersion: number }[]
) {
  const left = [...records];
  const checks: unknown[] = [];
  const checkAlls: unknown[] = [];
  const retires: unknown[] = [];
  const edits: unknown[] = [];
  const take = (id: string | readonly string[] | undefined) => {
    const at = left.findIndex((record) => record.id === id);
    if (at >= 0) left.splice(at, 1);
  };
  server.use(
    override('content.unchecked', ({ request }) => {
      const next = left[Number(new URL(request.url).searchParams.get('skip') ?? 0)];
      return { total: left.length, ...(next ? { record: next } : {}) };
    }),
    override('content.record', ({ params }) => {
      const found = records.find((record) => record.id === params['id']);
      return {
        fields: found?.fields ?? {},
        recordVersion: found?.recordVersion ?? 1,
        retired: false,
      };
    }),
    override('content.check', async ({ request, params }) => {
      checks.push(await request.json());
      take(params['id']);
      return { id: String(params['id']), recordVersion: 2 };
    }),
    override('content.checkAll', async ({ request }) => {
      checkAlls.push(await request.json());
      const checked = left.splice(0).length;
      return { checked };
    }),
    override('content.retire', async ({ request, params }) => {
      retires.push(await request.json());
      take(params['id']);
      return FIXTURES.content.retire;
    }),
    override('content.edit', async ({ request, params }) => {
      edits.push(await request.json());
      return { ...FIXTURES.content.edit, id: String(params['id']), recordVersion: 3 };
    }),
  );
  return { checks, checkAlls, retires, edits };
}

const card = () => screen.findByRole('article', { name: 'Запис на перегляді' });

test('while the Editions are on the way, Перегляд shows its card as a placeholder', async () => {
  window.history.replaceState(null, '', '/admin/content/review');
  server.use(override('editions', () => new Promise<never>(() => undefined)));
  render(<Admin />);

  const review = within(await screen.findByRole('region', { name: 'Перегляд' }));
  const loading = await review.findByRole('status', { name: 'Завантаження' });
  expect(loading.querySelectorAll('.silk-skeleton').length).toBeGreaterThan(2);
});

test('shows the next unchecked record as a card to read, with no inputs, and «1 з 2»', async () => {
  unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
  );
  render(<Admin />);

  const shown = await card();
  expect(within(shown).getByText('обруч')).toBeTruthy();
  expect(within(shown).getByText('Зігнута кільцем смуга.')).toBeTruthy();
  expect(within(shown).queryByRole('textbox')).toBeNull();
  expect(screen.getByText('1 з 2')).toBeTruthy();
});

test('«Так» checks the record at its record version and shows the next, «2 з 2»', async () => {
  const { checks } = unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();

  await user.click(screen.getByRole('button', { name: /Так/ }));

  expect(await within(await card()).findByText('жупан')).toBeTruthy();
  expect(checks).toEqual([{ recordVersion: 2 }]);
  expect(screen.getByText('2 з 2')).toBeTruthy();
});

test('the key 1 checks, as «Так» does', async () => {
  const { checks } = unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();

  await user.keyboard('1');

  expect(await within(await card()).findByText('жупан')).toBeTruthy();
  expect(checks).toHaveLength(1);
});

test('«Ні» retires the record with the reason typed, or with none, and shows the next', async () => {
  const { retires, checks } = unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
    word('w_a3', 'кобза', 'Народний інструмент.'),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();

  await user.click(screen.getByRole('button', { name: /Ні/ }));
  await user.type(screen.getByLabelText('Причина (необовʼязково)'), 'Не рідкісне');
  await user.click(screen.getByRole('button', { name: 'Вивести з ужитку' }));
  expect(await within(await card()).findByText('жупан')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: /Ні/ }));
  await user.click(screen.getByRole('button', { name: 'Вивести з ужитку' }));
  expect(await within(await card()).findByText('кобза')).toBeTruthy();

  expect(retires).toHaveLength(2);
  expect(retires[0]).toMatchObject({ recordVersion: 2, reason: 'Не рідкісне' });
  expect(retires[1]).not.toHaveProperty('reason');
  expect(checks).toEqual([]);
});

test('«Редагувати» opens the record form; a save checks the record at its new version and shows the next', async () => {
  const { edits, checks } = unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();

  await user.click(screen.getByRole('button', { name: /Редагувати/ }));
  const lemma = await screen.findByLabelText('Лема');
  await user.clear(lemma);
  await user.type(lemma, 'обручик');
  await user.click(screen.getByRole('button', { name: 'Зберегти' }));

  expect(await within(await card()).findByText('жупан')).toBeTruthy();
  expect(edits).toEqual([expect.objectContaining({ recordVersion: 2 })]);
  expect(edits[0]).toMatchObject({ fields: { lemma: 'обручик' } });
  await waitFor(() => {
    expect(checks).toEqual([{ recordVersion: 3 }]);
  });
});

test('says so when every record of the kind is checked', async () => {
  unchecked();
  render(<Admin />);

  expect(await screen.findByText('Усе переглянуто')).toBeTruthy();
});

test('the card reads a choice by its label and the stress in the word', async () => {
  unchecked(word('w_a1', 'обруч', 'Зігнута кільцем смуга.'));
  render(<Admin />);

  const shown = await card();
  expect(within(shown).getByText('іменник')).toBeTruthy();
  expect(within(shown).getByText('чоловічий')).toBeTruthy();
  expect(within(shown).getByText('обру́ч')).toBeTruthy();
});

test('«Редагувати» puts the record form in the place of the card', async () => {
  unchecked(word('w_a1', 'обруч', 'Зігнута кільцем смуга.'));
  const user = userEvent.setup();
  render(<Admin />);
  await card();

  await user.click(screen.getByRole('button', { name: /Редагувати/ }));

  expect(await screen.findByLabelText('Лема')).toBeTruthy();
  expect(screen.queryByRole('article', { name: 'Запис на перегляді' })).toBeNull();
});

test('«Назад» shows the record just checked again, and «Далі» returns to the queue', async () => {
  unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();
  expect(screen.getByRole('button', { name: '← Назад' })).toHaveProperty('disabled', true);

  await user.click(screen.getByRole('button', { name: /Так/ }));
  expect(await within(await card()).findByText('жупан')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: '← Назад' }));
  expect(await within(await card()).findByText('обруч')).toBeTruthy();
  expect(await screen.findByText('Уже переглянуто: перевірено')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Так/ })).toBeNull();

  await user.keyboard('{ArrowRight}');
  expect(await within(await card()).findByText('жупан')).toBeTruthy();
  expect(screen.getByText('2 з 2')).toBeTruthy();
});

test('a record retired here comes back into use from «Назад»', async () => {
  unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
  );
  const restores: unknown[] = [];
  server.use(
    override('content.record', () => ({
      ...FIXTURES.content.record,
      fields: { ...FIXTURES.content.record.fields, retired: true },
      retired: restores.length === 0,
    })),
    override('content.edit', async ({ request, params }) => {
      restores.push({ id: params['id'], body: await request.json() });
      return FIXTURES.content.edit;
    }),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();

  await user.click(screen.getByRole('button', { name: /Ні/ }));
  await user.click(screen.getByRole('button', { name: 'Вивести з ужитку' }));
  expect(await within(await card()).findByText('жупан')).toBeTruthy();
  await user.keyboard('{ArrowLeft}');
  expect(await screen.findByText('Уже переглянуто: виведено з ужитку')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Повернути в ужиток' }));

  await waitFor(() => {
    expect(restores).toMatchObject([
      {
        id: 'w_a1',
        body: {
          batchId: FIXTURES.content.openBatch.batchId,
          recordVersion: FIXTURES.content.record.recordVersion,
          fields: { retired: false },
          reason: 'Повернуто з перегляду',
        },
      },
    ]);
  });
  expect(await screen.findByText('Уже переглянуто: повернуто в ужиток')).toBeTruthy();
});

test('a Curated Collection retires and comes back into use as any record', async () => {
  const collection = {
    id: 'cc_a1',
    fields: {
      id: 'cc_a1',
      name: 'Слова зими',
      description: 'Рідкісні слова холодної пори.',
      publishedOn: '2026-12-01',
      entryIds: ['w_a1'],
    },
    recordVersion: 2,
  };
  const { retires } = unchecked(collection);
  const kinds: unknown[] = [];
  const restores: unknown[] = [];
  server.use(
    override('content.retire', async ({ request, params }) => {
      kinds.push(params['kind']);
      retires.push(await request.json());
      return FIXTURES.content.retire;
    }),
    override('content.record', () => ({ ...collection, retired: restores.length === 0 })),
    override('content.edit', async ({ request, params }) => {
      restores.push(await request.json());
      kinds.push(params['kind']);
      return FIXTURES.content.edit;
    }),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await user.click(await screen.findByRole('tab', { name: 'Добірки' }));
  expect(await within(await card()).findByText('Слова зими')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: /Ні/ }));
  await user.click(screen.getByRole('button', { name: 'Вивести з ужитку' }));
  await waitFor(() => {
    expect(kinds).toEqual(['curatedCollection']);
  });
  expect(retires).toEqual([
    expect.objectContaining({ recordVersion: 2, batchId: FIXTURES.content.openBatch.batchId }),
  ]);
  await user.keyboard('{ArrowLeft}');
  expect(await screen.findByText('Уже переглянуто: виведено з ужитку')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Повернути в ужиток' }));

  await waitFor(() => {
    expect(kinds).toEqual(['curatedCollection', 'curatedCollection']);
  });
  expect(restores).toEqual([
    expect.objectContaining({
      recordVersion: 2,
      fields: { ...collection.fields, retired: false },
      reason: 'Повернуто з перегляду',
    }),
  ]);
  expect(await screen.findByText('Уже переглянуто: повернуто в ужиток')).toBeTruthy();
});

test('«Далі» (key 4) moves on to the next card with no answer: nothing checked or retired, «2 з 2»', async () => {
  const { checks, retires, edits } = unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();

  await user.click(screen.getByRole('button', { name: /Далі/ }));
  expect(await within(await card()).findByText('жупан')).toBeTruthy();
  expect(screen.getByText('2 з 2')).toBeTruthy();
  expect(screen.getByRole('button', { name: /Далі/ })).toHaveProperty('disabled', true);

  await user.keyboard('{ArrowLeft}');
  expect(await within(await card()).findByText('обруч')).toBeTruthy();
  await user.keyboard('4');
  expect(await within(await card()).findByText('жупан')).toBeTruthy();

  expect([checks, retires, edits]).toEqual([[], [], []]);
});

test('a record passed by is answered later from «Назад» with «Так», then the queue goes on', async () => {
  const { checks } = unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
    word('w_a3', 'кобза', 'Народний інструмент.'),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();
  await user.keyboard('4');
  expect(await within(await card()).findByText('жупан')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: '← Назад' }));
  expect(await within(await card()).findByText('обруч')).toBeTruthy();
  expect(screen.getByText('Не переглянуто')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: /Так/ }));

  expect(await within(await card()).findByText('жупан')).toBeTruthy();
  expect(checks).toEqual([{ recordVersion: 2 }]);
  expect(screen.getByText('2 з 3')).toBeTruthy();
});

test('the card names the Category and the Subcategory as the app does, by their display names', async () => {
  const { fields, ...rest } = word('w_a1', 'обруч', 'Зігнута кільцем смуга.');
  unchecked({ ...rest, fields: { ...fields, subcategoryId: 'pottery' } });
  server.use(
    override('editionCard', () => ({
      ...FIXTURES.editionCard,
      categories: [
        {
          id: 'old-crafts',
          displayName: 'Старі ремесла',
          description: 'Ремесла.',
          tone: 'loud',
          subcategories: [{ id: 'pottery', displayName: 'Гончарство' }],
        },
      ],
    })),
  );
  render(<Admin />);

  const shown = await card();
  expect(await within(shown).findByText('Старі ремесла')).toBeTruthy();
  expect(within(shown).queryByText('old-crafts')).toBeNull();
  expect(within(shown).getByText('Гончарство')).toBeTruthy();
});

test('«Позначити перевіреними всі (N)» checks them all at one confirmation with a reason', async () => {
  const { checkAlls } = unchecked(
    word('w_a1', 'обруч', 'Зігнута кільцем смуга.'),
    word('w_a2', 'жупан', 'Старовинний одяг.'),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();

  await user.click(screen.getByRole('button', { name: 'Позначити перевіреними всі (2)' }));
  const dialog = screen.getByRole('dialog');
  const confirm = within(dialog).getByRole('button', { name: 'Позначити перевіреними (2)' });
  expect(confirm).toHaveProperty('disabled', true);
  await user.type(within(dialog).getByRole('textbox'), 'Схвалено переписане');
  await user.click(confirm);

  expect(await screen.findByText('Усе переглянуто')).toBeTruthy();
  expect(checkAlls).toEqual([{ total: 2, reason: 'Схвалено переписане' }]);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('button', { name: /Позначити перевіреними всі/ })).toBeNull();
});

test('a changed count keeps the dialog open with the count now', async () => {
  unchecked(word('w_a1', 'обруч', 'Зігнута кільцем смуга.'));
  server.use(
    override('content.checkAll', () =>
      refusal(409, {
        defined: true,
        code: 'CHANGED',
        status: 409,
        message: 'changed',
        data: { total: 3 },
      }),
    ),
  );
  const user = userEvent.setup();
  render(<Admin />);
  await card();

  await user.click(screen.getByRole('button', { name: 'Позначити перевіреними всі (1)' }));
  const dialog = screen.getByRole('dialog');
  await user.type(within(dialog).getByRole('textbox'), 'Так');
  await user.click(within(dialog).getByRole('button', { name: 'Позначити перевіреними (1)' }));

  expect((await within(dialog).findByRole('alert')).textContent).toContain('неперевірених тепер 3');
});
