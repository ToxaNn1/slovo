import { GenerationRequestSchema, normReading, type Scenario } from '@slovo/contracts/studio';
import { createMemoryHistory } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { StudioUpdatedError } from './answer';
import { fakeStudioApi } from './api';
import { fakeFreestyleApi } from './features/freestyle/freestyle-api';
import { fakeGenerationApi } from './features/generation/generation-api';
import { sampleScenario } from './features/generation/sample-scenario';
import { fakeHistoryApi } from './features/history/history-api';
import { fakeMusicApi } from './features/music/music-api';
import type { Preview } from './features/scenarios/scenarios-page';
import { Studio } from './studio';

const preview: Preview = ({ scenario }) => <p>Прев’ю: {scenario.title}</p>;

const words = [
  {
    wordId: 'w1',
    lemma: 'бундючний',
    definition: 'Пихатий, зарозумілий.',
    lastVideoAt: '2026-10-02T09:00:00.000Z',
  },
  { wordId: 'w2', lemma: 'бурштин', definition: 'Скам’яніла смола.', lastVideoAt: null },
];

function studio(
  generation = fakeGenerationApi({ words, write: sampleScenario }),
  freestyle = fakeFreestyleApi(),
) {
  const api = fakeStudioApi({ password: 'рупор', signedIn: true, generation, freestyle });
  render(
    <Studio
      api={api}
      preview={preview}
      cutFrames={(video) => Promise.resolve([video, video, video])}
    />,
  );
  return { user: userEvent.setup(), generation, freestyle };
}

describe('sign-in', () => {
  test('the owner signs in to the studio with the password', async () => {
    const user = userEvent.setup();
    render(<Studio api={fakeStudioApi({ password: 'рупор' })} preview={preview} />);

    expect(await screen.findByRole('heading', { name: 'Студія Рупора' })).toBeTruthy();
    await user.type(await screen.findByLabelText('Пароль'), 'не той');
    await user.click(screen.getByRole('button', { name: 'Увійти' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Неправильний пароль. Спробуй ще раз.',
    );
    expect(screen.queryByRole('navigation')).toBeNull();

    await user.clear(screen.getByLabelText('Пароль'));
    await user.type(screen.getByLabelText('Пароль'), 'рупор');
    await user.click(screen.getByRole('button', { name: 'Увійти' }));
    expect(await screen.findByRole('button', { name: 'Обери слово з бази' })).toBeTruthy();
    expect(await screen.findByText('$0,00')).toBeTruthy();
  });

  test('a browser that holds a session opens the studio without the password', async () => {
    studio();
    expect(await screen.findByRole('button', { name: 'Обери слово з бази' })).toBeTruthy();
    expect(screen.queryByLabelText('Пароль')).toBeNull();
  });
});

describe('after a deploy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('an answer the tab cannot read asks for a reload, and the paid spend still shows', async () => {
    const generation = fakeGenerationApi({ words, write: sampleScenario });
    // The server made and charged the Generation; this tab's schema refuses its answer.
    const outdated = {
      ...generation,
      generate: async (request: Parameters<typeof generation.generate>[0]) => {
        await generation.generate(request);
        throw new StudioUpdatedError('POST /api/generations', 'a field this bundle lacks');
      },
    };
    const reload = vi.fn();
    // A desktop window: the sidebar's spend stays on screen through the call.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(
      <Studio
        api={fakeStudioApi({ password: 'рупор', signedIn: true, generation: outdated })}
        preview={preview}
        reload={reload}
      />,
    );
    const user = userEvent.setup();
    expect(await screen.findByText('$0,00')).toBeTruthy();
    await user.type(await screen.findByRole('combobox', { name: 'Пошук у базі SLOVO' }), 'бу');
    await user.click(await screen.findByRole('option', { name: /бундючний/ }));
    await user.click(screen.getByRole('button', { name: 'Згенерувати сценарії' }));

    const dialog = await screen.findByRole('alertdialog', {
      name: 'Студію оновлено — перезавантаж сторінку',
    });
    expect(await screen.findByText('$0,12')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Перезавантажити' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  test('a read the tab cannot parse asks for a reload too', async () => {
    const generation = fakeGenerationApi({ words, write: sampleScenario });
    const api = fakeStudioApi({
      password: 'рупор',
      signedIn: true,
      generation: {
        ...generation,
        spend: () => Promise.reject(new StudioUpdatedError('GET /api/spend', 'a new field')),
      },
    });
    render(<Studio api={api} preview={preview} reload={() => undefined} />);
    expect(
      await screen.findByRole('alertdialog', { name: 'Студію оновлено — перезавантаж сторінку' }),
    ).toBeTruthy();
  });
});

describe('new Generation', () => {
  test('a Word of the database shows whether it already had a video', async () => {
    const { user, generation } = studio();
    const submit = await screen.findByRole('button', { name: 'Обери слово з бази' });
    expect(submit).toHaveProperty('disabled', true);

    await user.type(screen.getByRole('combobox', { name: 'Пошук у базі SLOVO' }), 'бу');
    const hit = await screen.findByRole('option', { name: /бундючний/ });
    expect(hit.textContent).toContain('вже було у відео');
    expect(screen.getByRole('option', { name: /бурштин/ }).textContent).not.toContain(
      'вже було у відео',
    );

    await user.click(hit);
    await user.click(within(screen.getByRole('group', { name: 'Тон' })).getByText('Іронічно'));
    await user.click(within(screen.getByRole('group', { name: 'Рупор' })).getByText('Без Рупора'));
    await user.click(screen.getByRole('button', { name: 'Згенерувати сценарії' }));

    expect(await screen.findAllByRole('article')).toHaveLength(3);
    expect(generation.requests[0]).toMatchObject({
      subject: { kind: 'word', wordId: 'w1', lemma: 'бундючний' },
      tone: 'ironic',
      mascot: 'none',
    });
  });

  test('the search opens on focus with Words that had no video yet', async () => {
    const { user } = studio();
    const search = await screen.findByRole('combobox', { name: 'Пошук у базі SLOVO' });
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.click(search);
    const list = await screen.findByRole('listbox');
    expect(await within(list).findByRole('option', { name: /бурштин/ })).toBeTruthy();
    expect(within(list).queryByRole('option', { name: /бундючний/ })).toBeNull();
    expect(within(list).queryByRole('option', { name: /вільну ідею/ })).toBeNull();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.keyboard('{ArrowDown}');
    expect(await screen.findByRole('listbox')).toBeTruthy();
    await user.click(screen.getByRole('heading', { name: 'Створити' }));
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  test('«Змінити» puts the focus back in the search, with its suggestions open', async () => {
    const { user } = studio();
    await user.click(await screen.findByRole('combobox', { name: 'Пошук у базі SLOVO' }));
    await user.click(await screen.findByRole('option', { name: /бурштин/ }));
    expect(screen.queryByRole('combobox', { name: 'Пошук у базі SLOVO' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Змінити' }));
    const search = screen.getByRole('combobox', { name: 'Пошук у базі SLOVO' });
    expect(document.activeElement).toBe(search);
    const list = await screen.findByRole('listbox', { name: 'Ще не було у відео' });
    expect(await within(list).findByRole('option', { name: /бурштин/ })).toBeTruthy();

    await user.keyboard('ка');
    expect(search).toHaveProperty('value', 'ка');
  });

  test('arrows and Enter pick a hit; the typed text goes as a free idea, always last', async () => {
    const { user } = studio();
    const search = await screen.findByRole('combobox', { name: 'Пошук у базі SLOVO' });
    await user.type(search, 'бу');
    const options = async () => within(await screen.findByRole('listbox')).findAllByRole('option');
    await within(await screen.findByRole('listbox')).findByRole('option', { name: /бурштин/ });
    expect((await options()).map((option) => option.textContent)).toEqual([
      expect.stringContaining('бундючний'),
      expect.stringContaining('бурштин'),
      expect.stringContaining('Зробити як вільну ідею «бу»'),
    ]);

    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}');
    expect((await options())[0]).toHaveProperty('ariaSelected', 'true');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(await screen.findByText('Скам’яніла смола.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Змінити' }));

    await user.type(screen.getByRole('combobox', { name: 'Пошук у базі SLOVO' }), 'кава');
    const idea = await screen.findByRole('option', { name: /вільну ідею/ });
    expect((await options()).at(-1)).toBe(idea);
    await user.keyboard('{ArrowUp}{Enter}');
    expect(screen.getByLabelText('Слово чи ідея')).toHaveProperty('value', 'кава');
  });

  test('a free idea goes with an image, a video cut into frames and a link', async () => {
    const { user, generation } = studio();
    await user.click(await screen.findByRole('button', { name: 'Ідея' }));
    await user.type(screen.getByLabelText('Слово чи ідея'), 'чому кава гірка');

    await user.upload(
      screen.getByLabelText('Фото'),
      new File(['img'], 'кадр.png', { type: 'image/png' }),
    );
    await screen.findByText('кадр.png');
    expect(screen.queryByText(/у ролик воно не потрапить/)).toBeNull();
    await user.upload(
      screen.getByLabelText('Відео'),
      new File(['vid'], 'кліп.mp4', { type: 'video/mp4' }),
    );
    expect(await screen.findByText('кадрів: 3')).toBeTruthy();
    expect(
      screen.getByText(/Відео тут — лише приклад для Claude, у ролик воно не потрапить/),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: '„Логотип“' }).getAttribute('href')).toBe('/overlay');
    await user.click(screen.getByRole('button', { name: '+ Посилання' }));
    await user.type(screen.getByLabelText('Посилання'), 'не посилання');
    await user.click(screen.getByRole('button', { name: 'Додати' }));
    expect((await screen.findByRole('alert')).textContent).toContain('http');
    await user.clear(screen.getByLabelText('Посилання'));
    await user.type(screen.getByLabelText('Посилання'), 'https://example.com/a');
    await user.click(screen.getByRole('button', { name: 'Додати' }));
    expect(screen.getByText('3 з 6')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Згенерувати сценарії' }));
    await screen.findAllByRole('article');
    expect(generation.uploads.map((upload) => upload.kind)).toEqual(['image', 'video']);
    expect(generation.requests[0]?.subject).toEqual({ kind: 'idea', text: 'чому кава гірка' });
    expect(generation.requests[0]?.references.map((reference) => reference.kind)).toEqual([
      'image',
      'video',
      'link',
    ]);
  });

  test('a cap shows the server’s words and no Scenarios', async () => {
    const refuse = 'Бюджет місяця вичерпано: нові генерації стануть доступні наступного місяця.';
    const { user } = studio(fakeGenerationApi({ words, write: sampleScenario, refuse }));
    await user.click(await screen.findByRole('button', { name: 'Ідея' }));
    await user.type(screen.getByLabelText('Слово чи ідея'), 'ідея');
    await user.click(screen.getByRole('button', { name: 'Згенерувати сценарії' }));

    expect((await screen.findByRole('alert')).textContent).toContain(refuse);
    expect(screen.queryByRole('article')).toBeNull();
  });
});

describe('Scenarios and the editor', () => {
  async function generated() {
    const context = studio();
    await context.user.type(
      await screen.findByRole('combobox', { name: 'Пошук у базі SLOVO' }),
      'бурш',
    );
    await context.user.click(await screen.findByRole('option', { name: /бурштин/ }));
    await context.user.click(screen.getByRole('button', { name: 'Згенерувати сценарії' }));
    await screen.findAllByRole('article');
    return context;
  }

  async function edit(user: ReturnType<typeof studio>['user'], n: number) {
    await user.click(
      within(screen.getByRole('article', { name: `Сценарій ${String(n)}` })).getByRole('button'),
    );
    await user.click(screen.getByRole('button', { name: `Редагувати ${String(n)}-й` }));
  }

  test('the 3 Scenarios come to pick from, and the editor plays the picked one', async () => {
    const { user } = await generated();
    const cards = screen.getAllByRole('article');
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      'Сценарій 1',
      'Сценарій 2',
      'Сценарій 3',
    ]);
    expect(screen.getByRole('button', { name: 'Редагувати 1-й' })).toBeTruthy();
    await edit(user, 2);
    expect(screen.getByText('Прев’ю: Варіант 2: бурштин')).toBeTruthy();
  });

  test('the owner edits scenes, their order, seconds, emotion, sounds and the caption', async () => {
    const { user } = await generated();
    await edit(user, 1);
    const save = screen.getByRole('button', { name: 'Збережено' });
    expect(save).toHaveProperty('disabled', true);

    await user.clear(screen.getByLabelText('Текст сцени 1'));
    await user.type(screen.getByLabelText('Текст сцени 1'), 'КАВА!');
    await user.click(screen.getByRole('button', { name: 'Сцену 1 нижче' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Текст сцени 2').value).toBe('КАВА!');
    await user.selectOptions(screen.getByLabelText('Секунди сцени 2'), '6');
    await user.selectOptions(screen.getByLabelText('Емоція Рупора у сцені 2'), 'surprised');
    await user.type(screen.getByLabelText('Звуки сцени 2'), 'whoosh, pop');
    await user.tab();
    await user.clear(screen.getByLabelText('Підпис до відео'));
    await user.type(screen.getByLabelText('Підпис до відео'), 'Гірко?');
    await user.clear(screen.getByLabelText('Хештеги'));
    await user.type(screen.getByLabelText('Хештеги'), 'кава рупор');
    await user.tab();
    expect(screen.getByText('Збережи зміни, щоб Claude зробив відео з нової версії.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Зберегти' }));
    expect(await screen.findByRole('button', { name: 'Збережено' })).toBeTruthy();
    expect(screen.queryByText('Збережи зміни, щоб Claude зробив відео з нової версії.')).toBeNull();
    expect(screen.getByText('Сценарій 1 · 13 с')).toBeTruthy();
  });

  test('«Зробити відео» draws the Scenario as an AI-відео and opens it there', async () => {
    const { user, freestyle } = await generated();
    await edit(user, 2);
    await user.click(screen.getByRole('button', { name: 'Зробити відео' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'AI-відео' })).toBeTruthy();
    expect(freestyle.scenarioVideos).toEqual([
      { generationId: expect.any(String) as string, scenario: 1 },
    ]);
    expect(screen.getByTitle('Попередній перегляд')).toBeTruthy();
  });

  test('«Попросити Claude» rewrites the Scenario by the owner’s words', async () => {
    const { user, generation } = await generated();
    await user.click(
      within(screen.getByRole('article', { name: 'Сценарій 3' })).getByRole('button'),
    );
    await user.click(screen.getByRole('button', { name: 'Попросити Claude' }));
    const send = screen.getByRole('button', { name: 'Надіслати' });
    expect(send).toHaveProperty('disabled', true);
    await user.type(screen.getByLabelText('Що змінити'), 'Смішніше');
    await user.click(send);

    expect(await screen.findByText('Смішніше')).toBeTruthy();
    expect(await screen.findByText('оновлено')).toBeTruthy();
    expect(generation.rewrites).toEqual([
      { generationId: expect.any(String) as string, scenario: 2, instruction: 'Смішніше' },
    ]);
  });
});

test('an idea gives three Readings; «Зробити це відео» opens its AI-відео with the caption', async () => {
  const { user } = studio();
  await user.click(await screen.findByRole('button', { name: 'Ідея' }));
  await user.type(screen.getByLabelText('Слово чи ідея'), 'кава');
  await user.click(screen.getByRole('button', { name: 'Згенерувати сценарії' }));

  expect(await screen.findByRole('heading', { level: 1, name: 'Прочитання' })).toBeTruthy();
  const cards = screen.getAllByRole('article');
  expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual([
    'Прочитання 1: кава',
    'Прочитання 2: кава',
    'Прочитання 3: кава',
  ]);
  await user.click(
    within(cards[1] ?? document.body).getByRole('button', { name: 'Зробити це відео' }),
  );

  expect(await screen.findByRole('heading', { level: 1, name: 'AI-відео' })).toBeTruthy();
  expect(screen.getByText('кава — а ти помічав таке? ✨')).toBeTruthy();
  expect(screen.getByTitle('Попередній перегляд')).toBeTruthy();
});

test('a tile of an idea Generation in the history opens its Readings', async () => {
  const user = userEvent.setup();
  const idea = {
    generation: {
      kind: 'idea' as const,
      id: '7d1c2c52-3f5e-4c3b-9a43-0f4a3b7a9c07',
      createdAt: '2026-11-29T10:00:00.000Z',
      request: GenerationRequestSchema.parse({ subject: { kind: 'idea', text: 'кава зранку' } }),
      status: 'ready' as const,
      error: null,
      readings: [normReading({ title: 'Перша чашка', story: 'Пара над чашкою.' })],
      costUsd: 0.2,
    },
    renders: [],
    ratings: [],
  };
  const library = { ...fakeHistoryApi({ items: [idea] }), ...fakeMusicApi() };
  render(
    <Studio
      api={fakeStudioApi({ password: 'рупор', signedIn: true, library })}
      preview={preview}
    />,
  );
  const tabs = await screen.findByRole('navigation', { name: 'Розділи' });
  await user.click(within(tabs).getByRole('link', { name: 'Історія' }));
  await user.click(await screen.findByRole('button', { name: 'Перша чашка' }));

  expect(await screen.findByRole('heading', { level: 1, name: 'Прочитання' })).toBeTruthy();
  expect(screen.getByText('Пара над чашкою.')).toBeTruthy();
});

test('the tab bar opens the history and the music library', async () => {
  const { user } = studio();
  const tabs = await screen.findByRole('navigation', { name: 'Розділи' });
  await user.click(within(tabs).getByRole('link', { name: 'Музика' }));
  expect(await screen.findByRole('heading', { name: 'Музика' })).toBeTruthy();
  await user.click(within(tabs).getByRole('link', { name: 'Історія' }));
  expect(await screen.findByRole('heading', { name: 'Історія' })).toBeTruthy();
});

test('«Створити» opens «Наш логотип на відео»', async () => {
  const { user } = studio();
  const tabs = await screen.findByRole('navigation', { name: 'Розділи' });
  await user.click(within(tabs).getByRole('link', { name: 'Створити' }));
  const modes = screen.getByRole('group', { name: 'Що створити' });
  await user.click(within(modes).getByRole('link', { name: 'Логотип' }));
  expect(await screen.findByText('Наш логотип на відео')).toBeTruthy();
  expect(screen.getByLabelText('Завантажити відео')).toBeTruthy();
});

test('«Створити» opens «AI-відео», and its frame is the sandboxed Player', async () => {
  const { user } = studio();
  const tabs = await screen.findByRole('navigation', { name: 'Розділи' });
  await user.click(within(tabs).getByRole('link', { name: 'Створити' }));
  const modes = screen.getByRole('group', { name: 'Що створити' });
  await user.click(within(modes).getByRole('link', { name: 'AI-відео' }));
  await user.type(await screen.findByLabelText('Що на відео'), 'Людина йде вулицею');
  await user.click(screen.getByRole('button', { name: 'Намалювати відео' }));
  const frame = await screen.findByTitle('Попередній перегляд');
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
});

test('«Як писати промпт» next to the prompt leads to the guide, which renders', async () => {
  const { user } = studio();
  await user.click(await screen.findByRole('link', { name: 'Створити' }));
  const modes = screen.getByRole('group', { name: 'Що створити' });
  await user.click(within(modes).getByRole('link', { name: 'AI-відео' }));
  await screen.findByLabelText('Що на відео');
  const link = screen.getByRole('link', { name: 'Як писати промпт' });
  const href = link.getAttribute('href');
  expect(href).toBe('/freestyle/guide');
  cleanup();

  render(
    <Studio
      api={fakeStudioApi({
        password: 'рупор',
        signedIn: true,
        generation: fakeGenerationApi({ write: sampleScenario }),
      })}
      history={createMemoryHistory({ initialEntries: [href ?? ''] })}
    />,
  );
  const guide = await screen.findByRole('heading', { level: 1, name: 'Як писати промпт' });
  const page = guide.closest('main') ?? document.body;
  for (const part of ['Що працює найкраще', 'Що виходить слабше', 'Налаштування', 'Приклади']) {
    expect(within(page).getByRole('heading', { level: 2, name: part })).toBeTruthy();
  }
  expect(within(page).getByText(/«кебета»/)).toBeTruthy();
  expect(page.textContent).not.toMatch(/Claude|\bAI\b|ШІ/);
});

test('the sample Scenario keeps to the contract', () => {
  const scenario: Scenario = sampleScenario(
    {
      subject: { kind: 'idea', text: 'кава' },
      tone: 'auto',
      length: 'medium',
      format: 'auto',
      mascot: 'auto',
      notes: '',
      references: [],
    },
    0,
  );
  expect(scenario.scenes.length).toBeGreaterThan(0);
});

describe('form drafts', () => {
  const reopen = (path: string) => {
    const history = createMemoryHistory({ initialEntries: [path] });
    render(
      <Studio
        api={fakeStudioApi({
          password: 'рупор',
          signedIn: true,
          generation: fakeGenerationApi({ words, write: sampleScenario }),
        })}
        preview={preview}
        history={history}
      />,
    );
    return history;
  };
  const prompt = () => screen.findByLabelText<HTMLTextAreaElement>('Що на відео');

  test('a reload keeps the typed prompt; the URL carries only the draft id', async () => {
    const user = userEvent.setup();
    const first = reopen('/freestyle');
    await user.type(await prompt(), 'Людина йде вулицею');
    const draft = new URLSearchParams(first.location.search).get('draft');
    expect(draft).toMatch(/^[a-z0-9]{5}$/);
    expect(decodeURIComponent(first.location.search)).not.toContain('Людина');
    cleanup();

    reopen(`/freestyle?draft=${draft ?? ''}`);
    expect((await prompt()).value).toBe('Людина йде вулицею');
    cleanup();

    // A tab opened without the id restores the page's latest draft and shows its id.
    const fresh = reopen('/freestyle');
    expect((await prompt()).value).toBe('Людина йде вулицею');
    await waitFor(() => {
      expect(new URLSearchParams(fresh.location.search).get('draft')).toBe(draft);
    });
  });

  test('«Очистити» empties the new Generation’s form', async () => {
    const user = userEvent.setup();
    reopen('/');
    await user.click(await screen.findByRole('button', { name: 'Ідея' }));
    await user.type(screen.getByLabelText('Слово чи ідея'), 'кава');
    await user.click(screen.getByRole('button', { name: 'Очистити' }));
    await user.click(screen.getByRole('button', { name: 'Ідея' }));
    expect(screen.getByLabelText<HTMLTextAreaElement>('Слово чи ідея').value).toBe('');
  });
});
