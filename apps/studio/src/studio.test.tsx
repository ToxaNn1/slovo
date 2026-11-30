import type { Scenario } from '@slovo/contracts/studio';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';

import { fakeStudioApi } from './api';
import { fakeGenerationApi } from './features/generation/generation-api';
import { sampleScenario } from './features/generation/sample-scenario';
import type { BrowserRenderer } from './features/render/browser-render';
import type { Preview } from './features/scenarios/scenarios-page';
import { Studio } from './studio';

const preview: Preview = ({ scenario }) => <p>Прев’ю: {scenario.title}</p>;
const browserRenderer: BrowserRenderer = {
  render: () => Promise.reject(new Error('no recorder in tests')),
};

const words = [
  {
    wordId: 'w1',
    lemma: 'бундючний',
    definition: 'Пихатий, зарозумілий.',
    lastVideoAt: '2026-10-02T09:00:00.000Z',
  },
  { wordId: 'w2', lemma: 'бурштин', definition: 'Скам’яніла смола.', lastVideoAt: null },
];

function studio(generation = fakeGenerationApi({ words, write: sampleScenario })) {
  const api = fakeStudioApi({ password: 'рупор', signedIn: true, generation });
  render(
    <Studio
      api={api}
      preview={preview}
      browserRenderer={browserRenderer}
      cutFrames={(video) => Promise.resolve([video, video, video])}
    />,
  );
  return { user: userEvent.setup(), generation };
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

describe('new Generation', () => {
  test('a Word of the database shows whether it already had a video', async () => {
    const { user, generation } = studio();
    const submit = await screen.findByRole('button', { name: 'Обери слово з бази' });
    expect(submit).toHaveProperty('disabled', true);

    await user.type(screen.getByLabelText('Пошук у базі SLOVO'), 'бу');
    const hit = await screen.findByRole('button', { name: /бундючний/ });
    expect(hit.textContent).toContain('вже було у відео');
    expect(screen.getByRole('button', { name: /бурштин/ }).textContent).not.toContain(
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
    await context.user.click(await screen.findByRole('button', { name: 'Ідея' }));
    await context.user.type(screen.getByLabelText('Слово чи ідея'), 'кава');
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
    expect(screen.getByText('Прев’ю: Варіант 2: кава')).toBeTruthy();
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
    expect(screen.getByText('Збережи зміни, щоб рендерити нову версію.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Зберегти' }));
    expect(await screen.findByRole('button', { name: 'Збережено' })).toBeTruthy();
    expect(screen.queryByText('Збережи зміни, щоб рендерити нову версію.')).toBeNull();
    expect(screen.getByText('Сценарій 1 · 13 с')).toBeTruthy();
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
