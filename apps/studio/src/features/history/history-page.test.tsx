import {
  GenerationRequestSchema,
  type HistoryItem,
  type IdeaGeneration,
  normReading,
  normScenario,
  type Render,
} from '@slovo/contracts/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { fakeMusicApi } from '../music/music-api';
import { fakeRenderApi } from '../render/render-api';
import { fakeHistoryApi } from './history-api';
import { HistoryPage } from './history-page';

const item = (n: number, lemma: string, renders: Render[] = []): HistoryItem => {
  const id = `7d1c2c52-3f5e-4c3b-9a43-0f4a3b7a9c${String(n).padStart(2, '0')}`;
  return {
    generation: {
      kind: 'word',
      id,
      createdAt: `2026-11-${String(28 - n).padStart(2, '0')}T10:00:00.000Z`,
      request: GenerationRequestSchema.parse({ subject: { kind: 'word', wordId: lemma, lemma } }),
      status: 'ready',
      error: null,
      scenarios: ['Загадка', 'Наголос', 'Слово тижня'].map((title) =>
        normScenario({
          title: `${lemma}: ${title}`,
          scenes: [{ type: 'text', text: lemma, sub: `${title} про ${lemma}` }],
        }),
      ),
      costUsd: 0.12,
    },
    renders,
    ratings: [null, { verdict: 'good', reason: 'смішно' }, null],
  };
};

const serverRender = (generationId: string): Render => ({
  id: '3a2b1c4d-5e6f-4a1b-8c2d-9e0f1a2b3c4d',
  generationId,
  scenario: 0,
  size: '9:16',
  createdAt: '2026-11-27T10:05:00.000Z',
  state: {
    status: 'done',
    by: 'browser',
    url: 'https://r2.test/old.mp4',
    seconds: 7,
    group: 'sent',
  },
});

const idea = (): HistoryItem => ({
  generation: {
    kind: 'idea',
    id: '7d1c2c52-3f5e-4c3b-9a43-0f4a3b7a9c99',
    createdAt: '2026-11-29T10:00:00.000Z',
    request: GenerationRequestSchema.parse({ subject: { kind: 'idea', text: 'кіт і словник' } }),
    status: 'ready',
    error: null,
    readings: ['Кіт читає', 'Кіт спить'].map((title) => normReading({ title, seconds: 12 })),
    costUsd: 0.2,
  },
  renders: [],
  ratings: [],
});

const setup = (
  items: HistoryItem[],
  pageSize?: number,
  onOpenIdea?: (generation: IdeaGeneration) => void,
) => {
  const first = items[0];
  const renders = first === undefined ? [] : first.renders;
  const api = {
    ...fakeHistoryApi({ items, ...(pageSize === undefined ? {} : { pageSize }) }),
    ...fakeRenderApi({ renders }),
    ...fakeMusicApi(),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HistoryPage api={api} pollMs={5} {...(onOpenIdea === undefined ? {} : { onOpenIdea })} />
    </QueryClientProvider>,
  );
  return api;
};

test('the shared history lists Generations newest first, searches by word and loads older pages', async () => {
  const user = userEvent.setup();
  const api = setup([item(1, 'кульбаба'), item(2, 'ґринджоли'), item(3, 'кульгавий')], 2);

  const list = await screen.findByRole('list', { name: 'Історія' });
  expect(
    within(list)
      .getAllByRole('heading')
      .map((h) => h.textContent),
  ).toEqual(['кульбаба', 'ґринджоли']);
  await user.click(screen.getByRole('button', { name: 'Показати старіші' }));
  expect(await within(list).findByRole('heading', { name: 'кульгавий' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Показати старіші' })).toBeNull();

  await user.type(screen.getByLabelText('Пошук за словом'), 'кульб');
  await waitFor(() => {
    expect(screen.queryByRole('heading', { name: 'ґринджоли' })).toBeNull();
  });
  expect(screen.getByRole('heading', { name: 'кульбаба' })).toBeTruthy();
  expect(api.queries.at(-1)).toEqual({ q: 'кульб', cursor: null });
});

test('an opened Scenario shows its video, re-renders in another size and takes a rating', async () => {
  const user = userEvent.setup();
  const first = item(1, 'кульбаба');
  const withVideo = { ...first, renders: [serverRender(first.generation.id)] };
  const api = setup([withVideo]);

  await user.click(await screen.findByRole('button', { name: 'кульбаба: Загадка' }));
  expect(screen.getByRole('heading', { level: 1, name: 'кульбаба: Загадка' })).toBeTruthy();
  expect(screen.getByText('Загадка про кульбаба')).toBeTruthy();
  expect(screen.getByText('Зроблено в браузері, простіша якість.')).toBeTruthy();

  await user.click(screen.getByRole('radio', { name: '1:1' }));
  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  expect(api.requests).toEqual([
    { generationId: first.generation.id, request: { scenario: 0, size: '1:1' } },
  ]);

  await user.click(screen.getByRole('button', { name: 'Невдале' }));
  await user.type(screen.getByLabelText('Чому?'), 'задовго');
  await user.click(screen.getByRole('button', { name: 'Зберегти оцінку' }));
  expect(await screen.findByText('Оцінку збережено.')).toBeTruthy();
  expect(api.ratings).toEqual([
    {
      generationId: first.generation.id,
      scenario: 0,
      rating: { verdict: 'bad', reason: 'задовго' },
    },
  ]);

  await user.click(screen.getByRole('button', { name: 'Назад' }));
  await user.click(await screen.findByRole('button', { name: 'кульбаба: Наголос' }));
  expect(screen.getByRole('button', { name: 'Вдале' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByLabelText('Чому?')).toHaveProperty('value', 'смішно');
});

test('a tile of an idea Generation opens its Readings; a Word one opens its Scenario', async () => {
  const user = userEvent.setup();
  const opened: IdeaGeneration[] = [];
  const ideaItem = idea();
  setup([ideaItem, item(1, 'кульбаба')], undefined, (generation) => opened.push(generation));

  expect(await screen.findByRole('heading', { name: 'кіт і словник' })).toBeTruthy();
  expect(screen.getAllByText('12 с')).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'Кіт спить' }));
  expect(opened).toEqual([ideaItem.generation]);

  await user.click(screen.getByRole('button', { name: 'кульбаба: Загадка' }));
  expect(screen.getByRole('heading', { level: 1, name: 'кульбаба: Загадка' })).toBeTruthy();
});
