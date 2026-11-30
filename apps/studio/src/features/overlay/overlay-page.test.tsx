import { DEFAULT_OVERLAY } from '@slovo/contracts/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';

import { fakeOverlayApi } from './overlay-api';
import {
  OverlayPage,
  type OverlayPreview,
  type OverlayRecorder,
  type VideoOpener,
} from './overlay-page';

const withQuery = (node: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>
);
const file = (name: string, type: string, bytes: number) =>
  new File([new Uint8Array(bytes)], name, { type });

const open: VideoOpener = () =>
  Promise.resolve({ url: 'blob:кіт', seconds: 12.5, width: 720, height: 1280 });

/** Shows what the Player would be given, so tests can read it. */
const preview: OverlayPreview = (props) => <pre data-testid="preview">{JSON.stringify(props)}</pre>;
const previewProps = () => JSON.parse(screen.getByTestId('preview').textContent) as unknown;

const recorder = (calls: unknown[] = []): OverlayRecorder => ({
  render(input, onProgress) {
    calls.push(input);
    onProgress(1);
    return Promise.resolve(new Blob(['mp4'], { type: 'video/mp4' }));
  },
});

test('a video goes up only when it is an mp4 or a mov up to 95 MB and 3 minutes', async () => {
  const user = userEvent.setup({ applyAccept: false });
  const api = fakeOverlayApi();
  let seconds = 200;
  const opener: VideoOpener = () =>
    Promise.resolve({ url: 'blob:x', seconds, width: 720, height: 1280 });
  render(
    withQuery(<OverlayPage api={api} openVideo={opener} preview={preview} recorder={recorder()} />),
  );

  const input = screen.getByLabelText('Завантажити відео');
  await user.upload(input, file('notes.txt', 'text/plain', 10));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Такий файл не підходить: mp4 або mov.',
  );
  await user.upload(input, file('big.mp4', 'video/mp4', 200 * 1024 * 1024 + 1));
  expect((await screen.findByRole('alert')).textContent).toBe('Файл завеликий: до 95 МБ.');
  await user.upload(input, file('long.mov', '', 1000));
  expect((await screen.findByRole('alert')).textContent).toBe('Відео задовге: до 3 хв.');
  expect(api.sources).toEqual([]);

  seconds = 12.5;
  await user.upload(input, file('кіт.mov', '', 1000));
  await screen.findByTestId('preview');
  expect(api.sources).toMatchObject([
    { name: 'кіт.mov', mime: 'video/quicktime', seconds: 12.5, width: 720, height: 1280 },
  ]);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('the controls shape the preview, and «Зробити відео» renders it on the server', async () => {
  const user = userEvent.setup();
  const api = fakeOverlayApi({
    states: [
      { status: 'queued', position: 2, etaSeconds: 90 },
      {
        status: 'done',
        by: 'server',
        url: 'https://r2.test/overlay.mp4',
        seconds: 15.5,
        group: 'sent',
      },
    ],
  });
  render(
    withQuery(
      <OverlayPage
        api={api}
        openVideo={open}
        preview={preview}
        recorder={recorder()}
        pollMs={20}
      />,
    ),
  );
  expect(screen.queryByText('Налаштуй логотип нижче й натисни «Зробити відео».')).toBeNull();
  await user.upload(screen.getByLabelText('Завантажити відео'), file('кіт.mp4', 'video/mp4', 1000));
  await screen.findByTestId('preview');
  expect(screen.getByText('Налаштуй логотип нижче й натисни «Зробити відео».')).toBeTruthy();
  expect(previewProps()).toEqual({
    sourceUrl: 'blob:кіт',
    source: { seconds: 12.5, width: 720, height: 1280 },
    overlay: DEFAULT_OVERLAY,
    size: '9:16',
  });

  await user.click(screen.getByRole('radio', { name: '1:1' }));
  await user.click(screen.getByRole('radio', { name: 'Вписати' }));
  await user.click(screen.getByRole('radio', { name: 'Знизу ліворуч' }));
  await user.click(screen.getByRole('checkbox', { name: 'Наліпка з Рупором' }));
  await user.selectOptions(screen.getByLabelText('Настрій Рупора'), 'Радіє');
  await user.click(screen.getByRole('checkbox', { name: 'Напис' }));
  expect(screen.getByRole('button', { name: 'Зробити відео' })).toHaveProperty('disabled', true);
  await user.type(screen.getByLabelText('Текст напису'), 'Ось це слово!');
  await user.click(screen.getByRole('checkbox', { name: 'Фінальна картка' }));
  await user.type(screen.getByLabelText('Посилання'), 'slovo.test/app');

  const overlay = {
    fit: 'fit',
    logo: { place: { kind: 'corner', corner: 'bottom-left' }, size: 0.18, opacity: 0.9 },
    sticker: { mood: 'happy', place: { kind: 'corner', corner: 'bottom-right' } },
    text: { text: 'Ось це слово!', at: 'top' },
    endCard: { seconds: 3, link: 'slovo.test/app' },
  };
  expect(previewProps()).toMatchObject({ overlay, size: '1:1' });

  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  expect(await screen.findByText('У черзі: місце 2 · ще ≈ 2 хв')).toBeTruthy();
  expect(screen.queryByText('Налаштуй логотип нижче й натисни «Зробити відео».')).toBeNull();
  expect(api.requests).toEqual([{ sourceId: api.sources[0]?.id, overlay, size: '1:1' }]);
  api.advance();
  const video = await screen.findByLabelText('Готове відео');
  expect(video.getAttribute('src')).toBe('https://r2.test/overlay.mp4');
  expect(screen.getByRole('link', { name: 'Завантажити' }).getAttribute('href')).toBe(
    'https://r2.test/overlay.mp4',
  );
  expect(screen.getByRole('status').textContent).toBe('Надіслано в Telegram-групу');
  expect(screen.queryByRole('button', { name: /Надіслати/ })).toBeNull();
});

const doneWith = (group: 'pending' | 'sent' | 'failed' | 'off') =>
  ({
    status: 'done',
    by: 'server',
    url: 'https://r2.test/overlay.mp4',
    seconds: 12,
    group,
  }) as const;

async function renderDone(api: ReturnType<typeof fakeOverlayApi>) {
  const user = userEvent.setup();
  render(
    withQuery(
      <OverlayPage api={api} openVideo={open} preview={preview} recorder={recorder()} pollMs={5} />,
    ),
  );
  await user.upload(screen.getByLabelText('Завантажити відео'), file('кіт.mp4', 'video/mp4', 1000));
  await screen.findByTestId('preview');
  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  await screen.findByLabelText('Готове відео');
  return user;
}

test('a failed group post offers «Надіслати ще раз», then shows it sent', async () => {
  const api = fakeOverlayApi({ states: [doneWith('failed')] });
  const user = await renderDone(api);
  const release = api.holdGroupNext();
  expect(screen.queryByRole('status')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
  expect(await screen.findByRole('button', { name: 'Надсилаємо…' })).toHaveProperty(
    'disabled',
    true,
  );
  release();
  expect((await screen.findByRole('status')).textContent).toBe('Надіслано в Telegram-групу');
  expect(screen.queryByRole('button', { name: /Надіслати|Надсилаємо/ })).toBeNull();
  expect(api.sentToGroup).toHaveLength(1);
});

test('a group post that fails again says so and keeps the button', async () => {
  const api = fakeOverlayApi({ states: [doneWith('failed')] });
  const user = await renderDone(api);
  api.failGroupNext();
  await user.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Не вдалося надіслати в групу. Спробуйте ще раз.',
  );
  expect(screen.getByRole('button', { name: 'Надіслати ще раз' })).toHaveProperty(
    'disabled',
    false,
  );
});

test('a group post on its way is followed until it is sent', async () => {
  const api = fakeOverlayApi({ states: [doneWith('pending'), doneWith('sent')] });
  await renderDone(api);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByRole('button', { name: /Надіслати/ })).toBeNull();
  api.advance();
  expect((await screen.findByRole('status')).textContent).toBe('Надіслано в Telegram-групу');
});

test('with no group set, a done overlay shows nothing of the group', async () => {
  await renderDone(fakeOverlayApi({ states: [doneWith('off')] }));
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByRole('button', { name: /Надіслати/ })).toBeNull();
});

test('a free point places the logo by its sliders', async () => {
  const user = userEvent.setup();
  render(
    withQuery(
      <OverlayPage
        api={fakeOverlayApi()}
        openVideo={open}
        preview={preview}
        recorder={recorder()}
      />,
    ),
  );
  await user.upload(screen.getByLabelText('Завантажити відео'), file('кіт.mp4', 'video/mp4', 1000));
  await screen.findByTestId('preview');
  await user.click(screen.getByRole('radio', { name: 'Вільно' }));
  expect(previewProps()).toMatchObject({
    overlay: { logo: { place: { kind: 'free', x: 0.5, y: 0.5 } } },
  });
  expect(screen.getByRole('slider', { name: 'Логотип по горизонталі' })).toBeTruthy();
  expect(screen.getByRole('slider', { name: 'Логотип по вертикалі' })).toBeTruthy();
});

test('a failed server Render is made in the browser and uploaded', async () => {
  const user = userEvent.setup();
  const calls: unknown[] = [];
  const api = fakeOverlayApi({ states: [{ status: 'failed', error: 'boom' }] });
  render(
    withQuery(
      <OverlayPage api={api} openVideo={open} preview={preview} recorder={recorder(calls)} />,
    ),
  );
  await user.upload(screen.getByLabelText('Завантажити відео'), file('кіт.mp4', 'video/mp4', 1000));
  await screen.findByTestId('preview');
  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  expect(await screen.findByText('Сервер не впорався. Зробимо це відео в браузері.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Зробити в браузері' }));
  expect(await screen.findByText('Зроблено в браузері')).toBeTruthy();
  expect(calls).toEqual([
    {
      sourceUrl: 'blob:кіт',
      source: { seconds: 12.5, width: 720, height: 1280 },
      overlay: DEFAULT_OVERLAY,
      size: '9:16',
    },
  ]);
  expect(api.uploads).toHaveLength(1);
});

test('a server Render late past 5 minutes offers the browser', async () => {
  const user = userEvent.setup();
  let clock = Date.parse('2026-11-29T10:00:00.000Z');
  const api = fakeOverlayApi({
    states: [{ status: 'rendering', progress: 0.4, etaSeconds: 30 }],
    now: () => clock,
  });
  render(
    withQuery(
      <OverlayPage
        api={api}
        openVideo={open}
        preview={preview}
        recorder={recorder()}
        now={() => clock}
        pollMs={20}
      />,
    ),
  );
  await user.upload(screen.getByLabelText('Завантажити відео'), file('кіт.mp4', 'video/mp4', 1000));
  await screen.findByTestId('preview');
  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  expect(await screen.findByText('Рендеримо: 40 % · ще < 1 хв')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Зробити в браузері' })).toBeNull();
  clock += 6 * 60 * 1000;
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Зробити в браузері' })).toBeTruthy();
  });
});
