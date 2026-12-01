import { FeatureSwitchesSchema, type Rule } from '@slovo/contracts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';

import { formatMoment } from './format';
import { FIXTURES } from './mock/fixtures';
import { override, refusal } from './mock/handlers';
import { pick } from './mock/pick';
import { server } from './mock/server';
import { Admin } from './router';
import { GROUPED_FEATURES, SWITCH_GROUPS } from './switches/switch-groups';
import { SWITCH_TEXTS } from './switches/switch-texts';

/** The admin API's refusal as the backend answers it. */
const refused = (status: number, code: string, data?: object) =>
  refusal(status, { defined: true, code, status, message: code, ...(data ? { data } : {}) });

const EDITIONS = [
  { id: 'uk', displayName: 'Рідкісні слова' },
  { id: 'pl', displayName: 'Rzadkie słowa' },
  { id: 'de', displayName: 'Seltene Wörter' },
];

/** Every feature on, `mistakeReports` unavailable everywhere, `game` off and `idioms` unavailable in `de`. */
function statesOf(editionId: string) {
  return FeatureSwitchesSchema.parse({
    ...Object.fromEntries(FeatureSwitchesSchema.keyof().options.map((feature) => [feature, 'on'])),
    mistakeReports: 'unavailable',
    game: editionId === 'de' ? 'off' : 'on',
    idioms: editionId === 'de' ? 'unavailable' : 'on',
  });
}

/** A backend over three Editions whose Rules a write replaces; the bodies of the writes, in order. */
function threeEditions(ukRules: Rule[] = []) {
  const rules = new Map<string, Rule[]>(EDITIONS.map(({ id }) => [id, id === 'uk' ? ukRules : []]));
  const writes: unknown[] = [];
  const answer = (editionId: string) => ({
    states: statesOf(editionId),
    rules: rules.get(editionId) ?? [],
    minimums: {},
  });
  server.use(
    override('editions', () => ({ editions: EDITIONS })),
    override('switches', ({ params }) => answer(String(params['editionId']))),
    override('kill', async ({ params, request }) => {
      const body = await request.json();
      writes.push(body);
      const feature = String(params['feature']);
      for (const [editionId, kept] of rules) {
        rules.set(editionId, [
          { id: 'kill', editionId, feature, order: 0, verdict: 'off', targets: {} },
          ...kept.filter((rule) => rule.feature !== feature),
        ]);
      }
      return { editionIds: EDITIONS.map(({ id }) => id) };
    }),
  );
  return { writes };
}

/** The row of the feature in the matrix. */
async function rowOf(feature: string) {
  const header = await screen.findByRole('rowheader', { name: new RegExp(` ${feature}$`) });
  const row = header.closest('tr');
  if (row === null) throw new Error(`no row of ${feature}`);
  return within(row);
}

test('every row of the matrix names its feature in Ukrainian, with one line and the id, group by group', async () => {
  threeEditions();
  window.history.replaceState(null, '', '/admin/switches');
  render(<Admin />);

  await rowOf('game');
  const headers = screen.getAllByRole('rowheader');
  const features = GROUPED_FEATURES.flatMap((group) => group.features);
  expect([...features].sort()).toEqual([...FeatureSwitchesSchema.keyof().options].sort());
  expect(headers.length).toBe(features.length);
  for (const { group, features: inGroup } of GROUPED_FEATURES) {
    expect(
      screen.getByRole('columnheader', {
        name: `${SWITCH_GROUPS[group]} · ${String(inGroup.length)}`,
      }),
    ).toBeTruthy();
  }
  features.forEach((feature, index) => {
    const { name, line } = SWITCH_TEXTS[feature];
    const [shownName, shownLine, shownId] = Array.from(headers[index]?.children ?? []);
    expect([shownName?.textContent, shownLine?.textContent, shownId?.textContent]).toEqual([
      name,
      line,
      feature,
    ]);
    expect(shownId?.className).toContain('text-subtle');
  });
});

test('the matrix counts a feature on in some Editions, and shows the exact state of one', async () => {
  threeEditions();
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/admin/switches');
  render(<Admin />);

  expect((await rowOf('game')).getByText('увімкнено (2 з 3)')).toBeDefined();
  // On in every Edition that has it, though one Edition does not.
  expect((await rowOf('idioms')).getAllByText('увімкнено').length).toBeGreaterThan(0);
  expect((await rowOf('idioms')).queryByText(/з 3/)).toBeNull();
  expect((await rowOf('mistakeReports')).queryAllByRole('switch')).toEqual([]);
  expect((await rowOf('mistakeReports')).getAllByText('недоступно').length).toBeGreaterThan(0);

  await pick(user, screen.getByRole('combobox', { name: 'Edition' }), 'Seltene Wörter');

  const game = await rowOf('game');
  expect(game.queryByText(/з 3/)).toBeNull();
  expect(game.getByText('вимкнено')).toBeDefined();
  expect(
    game.getByRole('switch', { name: 'game у Seltene Wörter' }).getAttribute('aria-checked'),
  ).toBe('false');
});

test('a switch change asks for a reason, and a refused Rule names the switch it depends on', async () => {
  threeEditions();
  const sent: unknown[] = [];
  server.use(
    override('setRules', async ({ request }) => {
      sent.push(await request.json());
      return refused(400, 'BAD_REQUEST', { refusal: 'dependency-off', feature: 'xpLog' });
    }),
  );
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/admin/switches?edition=uk');
  render(<Admin />);

  await user.click(
    (await rowOf('badges')).getByRole('switch', { name: 'badges у Рідкісні слова' }),
  );
  const dialog = within(await screen.findByRole('dialog'));
  const confirm = dialog.getByRole('button', { name: 'Підтвердити' });
  expect(confirm).toHaveProperty('disabled', true);
  await user.type(dialog.getByRole('textbox', { name: 'Причина' }), '   ');
  expect(confirm).toHaveProperty('disabled', true);
  await user.type(dialog.getByRole('textbox', { name: 'Причина' }), 'badges go dark');
  expect(confirm).toHaveProperty('disabled', false);

  await user.click(confirm);
  expect(await dialog.findByText(/«xpLog»/)).toBeDefined();
  expect(sent).toMatchObject([
    { rules: [{ verdict: 'off', targets: {} }], reason: 'badges go dark' },
  ]);
});

test('the matrix reads the Rules as the backend does: a share of 100 is every reader, and a feature is off while one it depends on is', async () => {
  threeEditions([
    {
      id: 'r1',
      editionId: 'uk',
      feature: 'xpLog',
      order: 0,
      verdict: 'off',
      targets: { share: 100 },
    },
  ]);
  window.history.replaceState(null, '', '/admin/switches?edition=uk');
  render(<Admin />);

  const xpLog = await rowOf('xpLog');
  expect(
    xpLog.getByRole('switch', { name: 'xpLog у Рідкісні слова' }).getAttribute('aria-checked'),
  ).toBe('false');
  expect(xpLog.queryByText(/правил/)).toBeNull();
  // `progressShareCards` depends on `xpLog`: no device has it on now.
  const dependent = await rowOf('progressShareCards');
  expect(
    dependent
      .getByRole('switch', { name: 'progressShareCards у Рідкісні слова' })
      .getAttribute('aria-checked'),
  ).toBe('false');
  expect(dependent.getByText('вимкнено')).toBeDefined();
});

test('a row with targeted Rules counts them in their own slot before the switch, so the switches stand in one column', async () => {
  threeEditions([
    {
      id: 'r1',
      editionId: 'uk',
      feature: 'xpLog',
      order: 0,
      verdict: 'off',
      targets: { share: 50 },
    },
  ]);
  window.history.replaceState(null, '', '/admin/switches?edition=uk');
  render(<Admin />);

  const xpLog = await rowOf('xpLog');
  const count = xpLog.getByText('1 правило');
  const toggle = xpLog.getByRole('switch', { name: 'xpLog у Рідкісні слова' });
  expect(count.nextElementSibling).toBe(toggle);

  // A row without Rules keeps the same slot, empty, in front of its switch.
  const game = await rowOf('game');
  const slot = game.getByRole('switch', { name: 'game у Рідкісні слова' }).previousElementSibling;
  expect(slot?.textContent).toBe('');
  expect(slot?.className).toBe(count.className);
});

test('a switch change replaces the Rule for every reader in its place, so no shadowed Rule starts to decide', async () => {
  threeEditions([
    { id: 'r1', editionId: 'uk', feature: 'badges', order: 0, verdict: 'off', targets: {} },
    {
      id: 'r2',
      editionId: 'uk',
      feature: 'badges',
      order: 1,
      verdict: 'off',
      targets: { channel: 'beta' },
    },
  ]);
  const sent: unknown[] = [];
  server.use(
    override('setRules', async ({ request }) => {
      sent.push(await request.json());
      return FIXTURES.setRules;
    }),
  );
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/admin/switches?edition=uk');
  render(<Admin />);

  await user.click(
    (await rowOf('badges')).getByRole('switch', { name: 'badges у Рідкісні слова' }),
  );
  const dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByRole('textbox', { name: 'Причина' }), 'badges back');
  await user.click(dialog.getByRole('button', { name: 'Підтвердити' }));

  await vi.waitFor(() => {
    expect(sent).toMatchObject([
      {
        rules: [{ targets: {} }, { verdict: 'off', targets: { channel: 'beta' } }],
      },
    ]);
  });
});

test('a switch change back to the Edition state leaves no Rule for every reader, keeping a later Rule of the same verdict', async () => {
  threeEditions([
    { id: 'r1', editionId: 'uk', feature: 'badges', order: 0, verdict: 'off', targets: {} },
    {
      id: 'r2',
      editionId: 'uk',
      feature: 'badges',
      order: 1,
      verdict: 'on',
      targets: { channel: 'beta' },
    },
  ]);
  const sent: unknown[] = [];
  server.use(
    override('setRules', async ({ request }) => {
      sent.push(await request.json());
      return FIXTURES.setRules;
    }),
  );
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/admin/switches?edition=uk');
  render(<Admin />);

  await user.click(
    (await rowOf('badges')).getByRole('switch', { name: 'badges у Рідкісні слова' }),
  );
  const dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByRole('textbox', { name: 'Причина' }), 'badges back');
  await user.click(dialog.getByRole('button', { name: 'Підтвердити' }));

  await vi.waitFor(() => {
    expect(sent).toEqual([
      {
        rules: [{ id: 'r2', verdict: 'on', targets: { channel: 'beta' } }],
        reason: 'badges back',
      },
    ]);
  });
});

test("a Rule's schedule shows in Kyiv time, as the rest of the admin", async () => {
  threeEditions([
    {
      id: 'r1',
      editionId: 'uk',
      feature: 'game',
      order: 0,
      verdict: 'off',
      targets: {
        schedule: { from: '2030-01-01T10:00:00.000Z', until: '2030-01-02T10:00:00.000Z' },
      },
    },
  ]);
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/admin/switches?edition=uk');
  render(<Admin />);

  await user.click((await rowOf('game')).getByRole('button', { name: 'Правила' }));
  const editor = within(
    await screen.findByRole('region', { name: 'Правила game у Рідкісні слова' }),
  );
  expect(
    editor.getByText(
      `з ${formatMoment('2030-01-01T10:00:00.000Z')} до ${formatMoment('2030-01-02T10:00:00.000Z')}`,
    ),
  ).toBeDefined();
  expect(editor.queryByText(/T10:00/)).toBeNull();
});

/** Opens a tab of Свічі. */
async function openTab(user: ReturnType<typeof userEvent.setup>, name: string) {
  const tabs = within(await screen.findByRole('navigation', { name: 'Свічі' }));
  await user.click(tabs.getByRole('link', { name }));
}

/** Turns the feature off with the Аварійний вимикач tab, giving the reason. */
async function kill(user: ReturnType<typeof userEvent.setup>, feature: string, reason: string) {
  await openTab(user, 'Аварійний вимикач');
  await user.click(
    await screen.findByRole('button', { name: new RegExp(`^${feature}(?![\\w-])`) }),
  );
  const panel = within(screen.getByRole('region', { name: 'Аварійний вимикач' }));
  expect(panel.getByText(`Вимкнеться «${feature}» · усі Editions`)).toBeDefined();
  await user.click(panel.getByRole('button', { name: 'Вимкнути зараз' }));
  const dialog = within(await screen.findByRole('dialog'));
  const confirm = dialog.getByRole('button', { name: 'Вимкнути зараз' });
  expect(confirm).toHaveProperty('disabled', true);
  await user.type(dialog.getByRole('textbox', { name: 'Причина' }), reason);
  await user.click(confirm);
  await vi.waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

test('the Kill switch asks for a reason and the matrix shows the feature off after it', async () => {
  const { writes } = threeEditions();
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/admin/switches');
  render(<Admin />);
  expect((await rowOf('tips')).getAllByText('увімкнено')).not.toHaveLength(0);

  await kill(user, 'tips', 'tips crash the app');
  await openTab(user, 'Feature Switch');

  expect(await (await rowOf('tips')).findAllByText('вимкнено')).not.toHaveLength(0);
  expect(writes).toEqual([{ reason: 'tips crash the app' }]);
});

test('the Rule editor saves over a Kill switch written since it opened, never undoing it', async () => {
  threeEditions();
  const sent: unknown[] = [];
  server.use(
    override('setRules', async ({ request }) => {
      sent.push(await request.json());
      return FIXTURES.setRules;
    }),
  );
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/admin/switches?edition=uk');
  render(<Admin />);

  await user.click((await rowOf('game')).getByRole('button', { name: 'Правила' }));
  const editor = 'Правила game у Рідкісні слова';
  expect(await screen.findByRole('region', { name: editor })).toBeDefined();

  await openTab(user, 'Аварійний вимикач');
  await user.click(screen.getByRole('button', { name: 'Усі Editions' }));
  await kill(user, 'game', 'game crashes');
  await user.click(screen.getByRole('button', { name: 'Рідкісні слова' }));
  await openTab(user, 'Правило');
  expect(screen.getByRole('combobox', { name: 'Світч' }).textContent).toBe(SWITCH_TEXTS.game.name);

  await user.click(
    within(await screen.findByRole('region', { name: editor })).getByRole('button', {
      name: 'Зберегти правила',
    }),
  );
  const dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByRole('textbox', { name: 'Причина' }), 'reorder');
  await user.click(dialog.getByRole('button', { name: 'Підтвердити' }));

  await vi.waitFor(() => {
    expect(sent).toMatchObject([{ rules: [{ verdict: 'off', targets: {} }], reason: 'reorder' }]);
  });
});

test('while the Editions fail to load, the Kill switch stays off and the screen says so', async () => {
  server.use(override('editions', () => refusal(502, {})));
  window.history.replaceState(null, '', '/admin/switches/kill');
  render(<Admin />);

  expect(await screen.findByText('Не вдалося завантажити свічі.')).toBeDefined();
  expect(screen.getByRole('button', { name: 'Вимкнути зараз' })).toHaveProperty('disabled', true);
});

test('the Rule editor offers the Update channel, saves it and shows it in plain words', async () => {
  threeEditions();
  const sent: unknown[] = [];
  server.use(
    override('setRules', async ({ request }) => {
      sent.push(await request.json());
      return FIXTURES.setRules;
    }),
  );
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/admin/switches?edition=uk');
  render(<Admin />);

  await user.click((await rowOf('game')).getByRole('button', { name: 'Правила' }));
  const editor = within(
    await screen.findByRole('region', { name: 'Правила game у Рідкісні слова' }),
  );
  const channel = editor.getByRole('combobox', { name: 'Канал' });
  expect(
    within(channel)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['усі', 'бета', 'основний']);
  await user.selectOptions(channel, 'бета');
  await user.click(editor.getByRole('button', { name: 'Додати правило' }));

  expect(editor.getByText('канал бета')).toBeDefined();
  await user.click(editor.getByRole('button', { name: 'Зберегти правила' }));
  const dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByRole('textbox', { name: 'Причина' }), 'testers first');
  await user.click(dialog.getByRole('button', { name: 'Підтвердити' }));

  await vi.waitFor(() => {
    expect(sent).toMatchObject([
      { rules: [{ verdict: 'on', targets: { channel: 'beta' } }], reason: 'testers first' },
    ]);
  });
});
