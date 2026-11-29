import { normScenario } from '@slovo/contracts/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';

import { type BrowserRenderer, NoRecorderError } from './browser-render';
import { fakeRenderApi } from './render-api';
import { RenderPanel } from './render-panel';

const GENERATION = '7d1c2c52-3f5e-4c3b-9a43-0f4a3b7a9c11';
const scenario = normScenario({ title: 'Кульбаба', scenes: [{ type: 'text', text: 'Кульбаба' }] });
const NOW = Date.parse('2026-11-29T10:00:00.000Z');

const withQuery = (node: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>
);

const browserRenderer = (seconds = 6): BrowserRenderer & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    render(_scenario, size, onProgress) {
      calls.push(size);
      onProgress(0.5);
      return Promise.resolve({ blob: new Blob(['video'], { type: 'video/mp4' }), seconds });
    },
  };
};

test('a server Render in 4:5 goes from the queue to a video to download and send to the group', async () => {
  const user = userEvent.setup();
  const api = fakeRenderApi({
    now: () => NOW,
    states: [
      { status: 'queued', position: 2, etaSeconds: 170 },
      { status: 'rendering', progress: 0.4, etaSeconds: 40 },
      { status: 'done', by: 'server', url: 'https://r2.test/kulbaba.mp4', seconds: 6 },
    ],
  });
  render(
    withQuery(
      <RenderPanel
        api={api}
        generationId={GENERATION}
        scenarioIndex={1}
        scenario={scenario}
        now={() => NOW}
        pollMs={5}
      />,
    ),
  );

  expect(screen.getByRole('radio', { name: '9:16' })).toHaveProperty('checked', true);
  await user.click(screen.getByRole('radio', { name: '4:5' }));
  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));

  expect(await screen.findByText('№2')).toBeTruthy();
  expect(screen.getByText('≈ 3 хв · перед тобою 1 відео')).toBeTruthy();
  api.advance();
  expect(await screen.findByText('залишилось < 1 хв')).toBeTruthy();
  api.advance();
  const download = await screen.findByRole('link', { name: 'Скачати' });
  expect(download.getAttribute('href')).toBe('https://r2.test/kulbaba.mp4');
  expect(api.requests).toEqual([
    { generationId: GENERATION, request: { scenario: 1, size: '4:5' } },
  ]);
  expect(screen.queryByText('Зроблено в браузері, простіша якість.')).toBeNull();

  await user.click(screen.getByRole('button', { name: 'Надіслати в Telegram-групу' }));
  expect(await screen.findByText('Надіслано в Telegram-групу')).toBeTruthy();
  expect(api.sentToGroup).toHaveLength(1);
});

test('a failed server Render switches to the browser, uploads its video and can go back to the server', async () => {
  const user = userEvent.setup();
  const api = fakeRenderApi({
    now: () => NOW,
    states: [{ status: 'failed', error: 'timeout' }],
  });
  const browser = browserRenderer();
  render(
    withQuery(
      <RenderPanel
        api={api}
        generationId={GENERATION}
        scenarioIndex={0}
        scenario={scenario}
        browserRenderer={browser}
        now={() => NOW}
        pollMs={5}
      />,
    ),
  );

  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  expect(await screen.findByText('Сервер не впорався. Зробимо це відео в браузері.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Зробити в браузері' }));

  expect(await screen.findByText('Зроблено в браузері, простіша якість.')).toBeTruthy();
  expect(browser.calls).toEqual(['9:16']);
  expect(api.uploads.map(({ video }) => video.seconds)).toEqual([6]);
  expect(screen.getByRole('link', { name: 'Скачати' }).getAttribute('href')).toBe(
    'https://r2.test/browser.mp4',
  );

  await user.click(screen.getByRole('button', { name: 'Перерендерити на сервері' }));
  expect(api.requests.map(({ request }) => request)).toEqual([
    { scenario: 0, size: '9:16' },
    { scenario: 0, size: '9:16' },
  ]);
});

test('a server Render still waiting after 5 minutes offers the browser', async () => {
  const user = userEvent.setup();
  let now = NOW;
  const api = fakeRenderApi({
    now: () => NOW,
    states: [{ status: 'queued', position: 1, etaSeconds: 30 }],
  });
  render(
    withQuery(
      <RenderPanel
        api={api}
        generationId={GENERATION}
        scenarioIndex={0}
        scenario={scenario}
        browserRenderer={browserRenderer()}
        now={() => now}
        pollMs={5}
      />,
    ),
  );

  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  expect(await screen.findByText('№1')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Зробити в браузері' })).toBeNull();

  now = NOW + 5 * 60 * 1000 + 1000;
  expect(
    await screen.findByText('Сервер затримується понад 5 хв. Можна зробити відео в браузері.'),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Зробити в браузері' })).toBeTruthy();
});

test('a browser that cannot record says so', async () => {
  const user = userEvent.setup();
  const api = fakeRenderApi({ states: [{ status: 'failed', error: 'down' }] });
  const cannot: BrowserRenderer = { render: () => Promise.reject(new NoRecorderError()) };
  render(
    withQuery(
      <RenderPanel
        api={api}
        generationId={GENERATION}
        scenarioIndex={0}
        scenario={scenario}
        browserRenderer={cannot}
        pollMs={5}
      />,
    ),
  );

  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  await user.click(await screen.findByRole('button', { name: 'Зробити в браузері' }));
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'Цей браузер не вміє записувати відео. Відкрийте студію в Safari або Chrome.',
  );
  expect(api.uploads).toEqual([]);
});
