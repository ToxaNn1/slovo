import type { MusicTrack } from '@slovo/contracts/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';

import { fakeMusicApi } from './music-api';
import { MusicLibrary, MusicPicker } from './music-page';

const GENERATION = '7d1c2c52-3f5e-4c3b-9a43-0f4a3b7a9c11';
const track: MusicTrack = {
  id: '0b0f4b8e-5d55-4a51-8f43-2b3c1d9e7a10',
  name: 'Ранок.mp3',
  mime: 'audio/mpeg',
  bytes: 3_200_000,
  seconds: 95,
};

const withQuery = (node: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>
);
const file = (name: string, type: string, bytes: number) =>
  new File([new Uint8Array(bytes)], name, { type });

test('the library takes an m4a, lists it with its length and refuses a big or a wrong file', async () => {
  const user = userEvent.setup({ applyAccept: false });
  const api = fakeMusicApi({ tracks: [track] });
  render(withQuery(<MusicLibrary api={api} measure={() => Promise.resolve(61)} />));

  const list = await screen.findByRole('list', { name: 'Бібліотека музики' });
  expect(within(list).getByText('Ранок.mp3')).toBeTruthy();
  expect(within(list).getByText('1:35 · 3,1 МБ')).toBeTruthy();

  const input = screen.getByLabelText('Завантажити музику');
  await user.upload(input, file('big.mp3', 'audio/mpeg', 20 * 1024 * 1024 + 1));
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'Файл завеликий: до 20 МБ.',
  );
  await user.upload(input, file('notes.txt', 'text/plain', 10));
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'Такий файл не підходить: mp3, m4a, wav або mp4.',
  );

  await user.upload(input, file('Вечір.m4a', '', 1000));
  expect(await within(list).findByText('Вечір.m4a')).toBeTruthy();
  expect(within(list).getByText('1:01 · 0,0 МБ')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('a Scenario takes a track trimmed from–to with its volume, or goes without music', async () => {
  const user = userEvent.setup();
  const api = fakeMusicApi({ tracks: [track] });
  render(
    withQuery(<MusicPicker api={api} generationId={GENERATION} scenarioIndex={2} value={null} />),
  );

  await screen.findByRole('option', { name: 'Ранок.mp3' });
  await user.selectOptions(screen.getByLabelText('Трек'), 'Ранок.mp3');
  await user.clear(screen.getByLabelText('Від, с'));
  await user.type(screen.getByLabelText('Від, с'), '30');
  await user.clear(screen.getByLabelText('До, с'));
  await user.type(screen.getByLabelText('До, с'), '20');
  expect(screen.getByRole('alert')).toHaveProperty(
    'textContent',
    '«До» має бути пізніше за «Від».',
  );
  expect(screen.getByRole('button', { name: 'Зберегти музику' })).toHaveProperty('disabled', true);

  await user.clear(screen.getByLabelText('До, с'));
  await user.type(screen.getByLabelText('До, с'), '120');
  expect(screen.getByRole('alert')).toHaveProperty('textContent', 'Трек довгий лише 95 с.');

  await user.clear(screen.getByLabelText('До, с'));
  await user.type(screen.getByLabelText('До, с'), '50');
  expect(screen.getByRole('slider', { name: 'Гучність' })).toHaveProperty('value', '60');
  await user.click(screen.getByRole('button', { name: 'Зберегти музику' }));
  expect(await screen.findByText('Музику збережено.')).toBeTruthy();

  await user.selectOptions(screen.getByLabelText('Трек'), 'Без музики');
  await user.click(screen.getByRole('button', { name: 'Зберегти музику' }));
  expect(api.choices).toEqual([
    {
      generationId: GENERATION,
      scenario: 2,
      music: { trackId: track.id, from: 30, to: 50, volume: 0.6 },
    },
    { generationId: GENERATION, scenario: 2, music: null },
  ]);
});
