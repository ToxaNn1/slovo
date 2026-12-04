import type { PostWordDraft, WordHit } from '@slovo/contracts/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { fakePostApi } from './post-api';
import { PostPage, type SlidePreview } from './post-page';

const draft = (wordId: string, word: string, rarity: number): PostWordDraft => ({
  wordId,
  rarity,
  word: {
    word,
    stress: 1,
    pos: 'іменник, жіночий рід',
    meaning: 'Співочий птах.',
    example: '«Узлісся стрічає посвистом вивільги.»',
    author: 'О. Донченко',
  },
});
const drafts = [draft('w_1', 'вивільга', 3), draft('w_2', 'гайворон', 2), draft('w_3', 'одуд', 4)];
const hits: WordHit[] = [
  { wordId: 'w_3', lemma: 'одуд', definition: 'Птах із чубом.', lastVideoAt: null },
];

/** A slide is its band or its title, so a test reads what the server would draw. */
const Slide: SlidePreview = ({ slide }) => (
  <p data-testid="slide">
    {slide.slide === 'cover' ? slide.title : slide.slide === 'word' ? slide.band : slide.slogan}
  </p>
);

function renderPage(api = fakePostApi({ drafts })) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PostPage api={api} words={() => Promise.resolve(hits)} Slide={Slide} />
    </QueryClientProvider>,
  );
  return api;
}

test('«Згенерувати підбірку» fills the cover and the Words, each band its Rarity and place', async () => {
  const user = userEvent.setup();
  renderPage(
    fakePostApi({
      drafts,
      pick: { kind: 'ok', value: { cover: 'Птахи, яких ти не знаєш.', words: drafts.slice(0, 2) } },
    }),
  );

  await user.type(screen.getByRole('textbox', { name: 'Тема' }), 'птахи');
  await user.click(
    within(screen.getByRole('group', { name: 'Скільки слів' })).getByRole('button', { name: '2' }),
  );
  await user.click(screen.getByRole('button', { name: 'Згенерувати підбірку' }));

  expect(await screen.findByRole('article', { name: 'вивільга' })).toBeDefined();
  expect(screen.getByRole('textbox', { name: 'Обкладинка' })).toHaveProperty(
    'value',
    'Птахи, яких ти не знаєш.',
  );
  expect(screen.getAllByTestId('slide').map((slide) => slide.textContent)).toEqual([
    'Птахи, яких ти не знаєш.',
    'РІДКІСТЬ 3 · 1 / 2',
    'РІДКІСТЬ 2 · 2 / 2',
    'Тримай слово.',
  ]);
});

test('a Word found in the base joins the carousel; a band edited by hand stays, the rest renumber', async () => {
  const user = userEvent.setup();
  const api = renderPage(
    fakePostApi({
      drafts,
      pick: { kind: 'ok', value: { cover: 'Птахи', words: drafts.slice(0, 2) } },
    }),
  );
  await user.type(screen.getByRole('textbox', { name: 'Тема' }), 'птахи');
  await user.click(screen.getByRole('button', { name: 'Згенерувати підбірку' }));
  const first = await screen.findByRole('article', { name: 'вивільга' });

  const band = within(first).getByRole('textbox', { name: 'Смуга' });
  await user.clear(band);
  await user.type(band, 'Мій птах');
  await user.type(screen.getByRole('textbox', { name: 'Додати слово' }), 'од');
  await user.click(await screen.findByRole('button', { name: /одуд/ }));
  await screen.findByRole('article', { name: 'одуд' });
  // The Stress moves by a tap on its letter.
  await user.click(within(first).getByRole('button', { name: 'г' }));

  await user.click(screen.getByRole('button', { name: 'Зробити пост' }));

  expect(await screen.findByRole('link', { name: 'Завантажити ZIP' })).toBeDefined();
  expect(api.made).toHaveLength(1);
  const [carousel] = api.made;
  expect(carousel?.words.map(({ word, band: text, stress }) => [word, text, stress])).toEqual([
    ['вивільга', 'Мій птах', 6],
    ['гайворон', 'РІДКІСТЬ 2 · 2 / 3', 1],
    ['одуд', 'РІДКІСТЬ 4 · 3 / 3', 1],
  ]);
  expect(carousel?.slogan).toBe('Тримай слово.');
  expect(carousel?.date).toBe('15.12.2026');
  expect(screen.getByRole('status').textContent).toContain('Надіслано в групу');
});

test('with no Word «Зробити пост» is off, and a failed pick shows the server’s words', async () => {
  const user = userEvent.setup();
  renderPage(fakePostApi({ drafts }));
  expect(screen.getByRole('button', { name: 'Зробити пост' })).toHaveProperty('disabled', true);

  await user.type(screen.getByRole('textbox', { name: 'Тема' }), 'птахи');
  await user.click(screen.getByRole('button', { name: 'Згенерувати підбірку' }));

  expect((await screen.findByRole('alert')).textContent).toContain('Claude не відповів.');
});
