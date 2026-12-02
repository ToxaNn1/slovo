import {
  type FreestyleItem,
  GenerationRequestSchema,
  type HistoryItem,
  type Render,
  type IdeaGeneration,
  normReading,
  normScenario,
} from '@slovo/contracts/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { fakeFreestyleApi } from '../freestyle/freestyle-api';
import { fakeHistoryApi } from './history-api';
import { HistoryPage } from './history-page';

const item = (n: number, lemma: string): HistoryItem => {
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
    renders: [],
    ratings: [null, { verdict: 'good', reason: 'смішно' }, null],
  };
};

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

const doneRender = (
  generationId: string,
  scenario: number,
  size: Render['size'],
  url: string,
  createdAt: string,
): Render => ({
  id: crypto.randomUUID(),
  generationId,
  scenario,
  size,
  createdAt,
  state: { status: 'done', by: 'server', url, seconds: 12, group: 'sent' },
});

const setup = (
  items: HistoryItem[],
  pageSize?: number,
  onOpenIdea?: (generation: IdeaGeneration) => void,
  freestyle = fakeFreestyleApi(),
) => {
  const api = {
    ...fakeHistoryApi({ items, ...(pageSize === undefined ? {} : { pageSize }) }),
    scenarioVideo: freestyle.scenarioVideo.bind(freestyle),
    listFreestyles: freestyle.listFreestyles.bind(freestyle),
  };
  const videos: FreestyleItem[] = [];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HistoryPage
        api={api}
        onFreestyle={(video) => videos.push(video)}
        {...(onOpenIdea === undefined ? {} : { onOpenIdea })}
      />
    </QueryClientProvider>,
  );
  return { ...api, scenarioVideos: freestyle.scenarioVideos, videos };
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

test('an opened Scenario makes its free-style video and takes a rating', async () => {
  const user = userEvent.setup();
  const first = item(1, 'кульбаба');
  const api = setup([first]);

  await user.click(await screen.findByRole('button', { name: 'кульбаба: Загадка' }));
  expect(screen.getByRole('heading', { level: 1, name: 'кульбаба: Загадка' })).toBeTruthy();
  expect(screen.getByText('Загадка про кульбаба')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  await waitFor(() => {
    expect(api.videos).toHaveLength(1);
  });
  expect(api.scenarioVideos).toEqual([{ generationId: first.generation.id, scenario: 0 }]);
  expect(api.videos[0]?.freestyle.status).toBe('ready');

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

test('a Scenario with done Renders shows its newest video on the tile and every one when opened', async () => {
  const user = userEvent.setup();
  const first = item(1, 'кульбаба');
  const id = first.generation.id;
  first.renders = [
    doneRender(id, 0, '9:16', 'https://r2.test/old.mp4', '2026-11-27T10:00:00.000Z'),
    doneRender(id, 0, '1:1', 'https://r2.test/new.mp4', '2026-11-27T11:00:00.000Z'),
    {
      ...doneRender(id, 1, '9:16', 'https://r2.test/x.mp4', '2026-11-27T11:00:00.000Z'),
      state: { status: 'queued', position: 1, etaSeconds: 30 },
    },
  ];
  setup([first]);

  const tile = await screen.findByRole('button', { name: 'кульбаба: Загадка' });
  const preview = tile.querySelector('video');
  expect(preview?.getAttribute('src')).toContain('https://r2.test/new.mp4');
  expect(preview?.muted).toBe(true);
  expect(preview?.loop).toBe(true);
  expect(preview?.getAttribute('preload')).toBe('metadata');
  expect(
    screen.getByRole('button', { name: 'кульбаба: Наголос' }).querySelector('video'),
  ).toBeNull();

  await user.click(tile);
  const videos = within(screen.getByRole('list', { name: 'Готові відео' })).getAllByLabelText(
    /^Відео/,
  );
  expect(videos.map((video) => video.getAttribute('src'))).toEqual([
    'https://r2.test/new.mp4',
    'https://r2.test/old.mp4',
  ]);
  expect(videos.every((video) => video.hasAttribute('controls'))).toBe(true);
  expect(screen.getByText('1:1')).toBeTruthy();
  expect(
    screen.getAllByRole('link', { name: /Завантажити/ }).map((a) => a.getAttribute('href')),
  ).toEqual(['https://r2.test/new.mp4', 'https://r2.test/old.mp4']);
});

test('the free-style AI videos are in the history with their video and prompt; a tap opens one', async () => {
  const user = userEvent.setup();
  const freestyle = fakeFreestyleApi();
  const made = await freestyle.createFreestyle({
    prompt: 'Кіт гортає словник',
    seconds: 10,
    size: '9:16',
    screenshots: [],
    endCard: true,
    look: 'slovo',
    post: null,
  });
  if (made.kind !== 'ready') throw new Error('the fake made no video');
  await freestyle.requestFreestyleRender(made.item.freestyle.id, '9:16');
  await freestyle.createFreestyle({
    prompt: 'Пес і наголос',
    seconds: 10,
    size: '9:16',
    screenshots: [],
    endCard: true,
    look: 'slovo',
    post: null,
  });
  const api = setup([item(1, 'кульбаба')], undefined, undefined, freestyle);

  const list = await screen.findByRole('list', { name: 'AI-відео' });
  const cat = within(list).getByRole('button', { name: 'Кіт гортає словник' });
  expect(cat.querySelector('video')?.getAttribute('src')).toContain(
    'https://r2.test/freestyle.mp4',
  );
  expect(within(list).getByText('Кіт гортає словник')).toBeTruthy();
  expect(
    within(list).getByRole('button', { name: 'Пес і наголос' }).querySelector('video'),
  ).toBeNull();

  await user.type(screen.getByLabelText('Пошук за словом'), 'пес');
  await waitFor(() => {
    expect(screen.queryByRole('button', { name: 'Кіт гортає словник' })).toBeNull();
  });
  await user.click(screen.getByRole('button', { name: 'Пес і наголос' }));
  expect(api.videos.map((video) => video.freestyle.request.prompt)).toEqual(['Пес і наголос']);
});
