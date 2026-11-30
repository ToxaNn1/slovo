import {
  type FreestyleItem,
  GenerationRequestSchema,
  type IdeaGeneration,
  normReading,
  readingFreestyle,
} from '@slovo/contracts/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { fakeFreestyleApi } from '../freestyle/freestyle-api';
import { ReadingsPage } from './readings-page';

const kot = normReading({
  title: 'Кіт читає словник',
  story: 'Кіт гортає словник. Знаходить слово «кульбаба». Усміхається.',
  seconds: 12,
  caption: 'А ти знаєш, що таке кульбаба?',
  hashtags: ['slovo', 'кіт'],
  emoji: ['📖'],
});
const rupor = normReading({
  title: 'Рупор кличе',
  story: 'Рупор кричить слово.',
  seconds: 15,
  look: 'slovo',
});
const readings = [kot, rupor, normReading({ title: 'Тиша', story: 'Порожня кімната.' })];

const generation: IdeaGeneration = {
  kind: 'idea',
  id: '7d1c2c52-3f5e-4c3b-9a43-0f4a3b7a9c01',
  createdAt: '2026-11-29T10:00:00.000Z',
  request: GenerationRequestSchema.parse({ subject: { kind: 'idea', text: 'кіт і словник' } }),
  status: 'ready',
  error: null,
  readings,
  costUsd: 0.2,
};

function setup(api = fakeFreestyleApi()) {
  const opened: FreestyleItem[] = [];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReadingsPage
        api={api}
        generation={generation}
        sub="кіт і словник"
        onBack={() => undefined}
        onFreestyle={(item) => opened.push(item)}
      />
    </QueryClientProvider>,
  );
  return { api, opened, user: userEvent.setup() };
}

test('each of the three Readings shows its title, story, length, caption and hashtags', () => {
  setup();
  const cards = screen.getAllByRole('article');
  expect(cards).toHaveLength(3);
  const first = within(cards[0] ?? document.body);
  expect(first.getByRole('heading', { name: 'Кіт читає словник' })).toBeTruthy();
  expect(first.getByText(/Знаходить слово «кульбаба»/)).toBeTruthy();
  expect(first.getByText('12 с')).toBeTruthy();
  expect(first.getByText('А ти знаєш, що таке кульбаба? 📖')).toBeTruthy();
  expect(first.getByText('#slovo #кіт')).toBeTruthy();
  expect(within(cards[1] ?? document.body).getByText('Стиль SLOVO')).toBeTruthy();
  expect(first.queryByText('Стиль SLOVO')).toBeNull();
});

test('«Зробити це відео» makes the AI-відео of that Reading and opens it', async () => {
  const { api, opened, user } = setup();
  const second = within(screen.getAllByRole('article')[1] ?? document.body);
  await user.click(second.getByRole('button', { name: 'Зробити це відео' }));

  expect(api.requests).toEqual([readingFreestyle(rupor)]);
  await waitFor(() => {
    expect(opened).toHaveLength(1);
  });
  expect(opened[0]?.freestyle.request.look).toBe('slovo');
});

test('a refusal stays on the Readings with the server words', async () => {
  const { opened, user } = setup(
    fakeFreestyleApi({ answer: () => ({ kind: 'refused', message: 'На сьогодні все.' }) }),
  );
  const first = within(screen.getAllByRole('article')[0] ?? document.body);
  await user.click(first.getByRole('button', { name: 'Зробити це відео' }));
  expect((await screen.findByRole('alert')).textContent).toBe('На сьогодні все.');
  expect(opened).toEqual([]);
});
