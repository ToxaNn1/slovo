import {
  type FreestyleRender,
  type RenderState,
  STUDIO_WRITE_HEADER,
} from '@slovo/contracts/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';

import { NoRecorderError } from './canvas-recording';
import { fakeRenders } from './fake-renders';
import { postToGroup, type RecordInBrowser, RenderStatus, useRender } from './render-life';

const START = Date.parse('2026-11-29T10:00:00.000Z');

const doneWith = (group: 'pending' | 'sent' | 'failed' | 'off') =>
  ({ status: 'done', by: 'server', url: 'https://r2.test/v.mp4', seconds: 10, group }) as const;

/** The life of one Render on a bare page: «Зробити відео» asks the fake for it. */
function setup({
  states,
  now = () => START,
  record = () => Promise.resolve(new Blob(['mp4'], { type: 'video/mp4' })),
  refuse = false,
}: {
  states: RenderState[];
  now?: () => number;
  record?: RecordInBrowser<FreestyleRender>;
  refuse?: boolean;
}) {
  const renders = fakeRenders<FreestyleRender>({
    states,
    name: 'free-style render',
    browserMade: () => ({ url: 'https://r2.test/browser.mp4', seconds: 10 }),
  });
  function Page() {
    const life = useRender({
      key: 'test-render',
      read: renders.read,
      upload: renders.upload,
      sendToGroup: renders.sendToGroup,
      now,
      pollMs: 10,
    });
    return (
      <>
        <p>{life.requested ? 'requested' : 'not requested'}</p>
        <button
          type="button"
          disabled={life.busy}
          onClick={() => {
            life.request(() =>
              refuse
                ? Promise.reject(new Error('POST: 500'))
                : Promise.resolve(
                    renders.add((state) => ({
                      id: crypto.randomUUID(),
                      freestyleId: 'f1',
                      size: '9:16',
                      createdAt: new Date(now()).toISOString(),
                      state,
                    })),
                  ),
            );
          }}
        >
          Зробити відео
        </button>
        <button type="button" onClick={life.forget}>
          Інше відео
        </button>
        <RenderStatus life={life} record={record} />
      </>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
  return { renders, user: userEvent.setup() };
}

const make = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Зробити відео' }));

test('a Render walks queued → rendering → done; «Зробити відео» waits while it runs', async () => {
  const { renders, user } = setup({
    states: [
      { status: 'queued', position: 2, etaSeconds: 100 },
      { status: 'rendering', progress: 0.4, etaSeconds: 30 },
      doneWith('sent'),
    ],
  });
  expect(screen.getByText('not requested')).toBeTruthy();
  await make(user);
  expect(await screen.findByText('У черзі: місце 2 · ще ≈ 2 хв')).toBeTruthy();
  expect(screen.getByText('requested')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Зробити відео' })).toHaveProperty('disabled', true);
  renders.advance();
  expect(await screen.findByText('Рендеримо: 40 % · ще < 1 хв')).toBeTruthy();
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');
  renders.advance();
  const video = await screen.findByLabelText('Готове відео');
  expect(video.getAttribute('src')).toBe('https://r2.test/v.mp4');
  expect(screen.getByRole('link', { name: 'Завантажити' }).getAttribute('href')).toBe(
    'https://r2.test/v.mp4',
  );
  expect(screen.getByRole('status').textContent).toBe('Надіслано в Telegram-групу');
  expect(screen.queryByText('Зроблено в браузері')).toBeNull();
  expect(screen.getByRole('button', { name: 'Зробити відео' })).toHaveProperty('disabled', false);
});

test('a failed Render is made in the browser from that Render and uploaded', async () => {
  const recorded: string[] = [];
  const { renders, user } = setup({
    states: [{ status: 'failed', error: 'chromium died' }],
    record: (made, onProgress) => {
      recorded.push(made.id);
      onProgress(1);
      return Promise.resolve(new Blob(['mp4'], { type: 'video/mp4' }));
    },
  });
  await make(user);
  expect(await screen.findByText('Сервер не впорався. Зробимо це відео в браузері.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Зробити в браузері' }));
  expect(await screen.findByText('Зроблено в браузері')).toBeTruthy();
  expect(screen.getByLabelText('Готове відео').getAttribute('src')).toBe(
    'https://r2.test/browser.mp4',
  );
  expect(renders.uploads.map(({ renderId }) => renderId)).toEqual(recorded);
  expect(recorded).toHaveLength(1);
});

test('the browser shows its progress while it records', async () => {
  let finish: (blob: Blob) => void = () => undefined;
  const { user } = setup({
    states: [{ status: 'failed', error: 'boom' }],
    record: (_made, onProgress) =>
      new Promise((resolve) => {
        onProgress(0.25);
        finish = resolve;
      }),
  });
  await make(user);
  await user.click(await screen.findByRole('button', { name: 'Зробити в браузері' }));
  expect(await screen.findByText('Записуємо в браузері: 25 %')).toBeTruthy();
  expect(screen.getByText('Не закривай сторінку, поки йде запис.')).toBeTruthy();
  finish(new Blob(['mp4']));
  expect(await screen.findByText('Зроблено в браузері')).toBeTruthy();
});

test('a browser that cannot record says which browsers can; another failure gives its reason', async () => {
  let error: Error = new NoRecorderError();
  const { renders, user } = setup({
    states: [{ status: 'failed', error: 'boom' }],
    record: () => Promise.reject(error),
  });
  await make(user);
  await user.click(await screen.findByRole('button', { name: 'Зробити в браузері' }));
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Цей браузер не вміє записувати відео. Відкрий студію в Safari або Chrome.',
  );
  error = new Error('out of memory');
  await user.click(screen.getByRole('button', { name: 'Зробити в браузері' }));
  await waitFor(() => {
    expect(screen.getByRole('alert').textContent).toBe(
      'Не вдалося зробити відео в браузері: out of memory',
    );
  });
  expect(renders.uploads).toHaveLength(0);
});

test('a Render late past 5 minutes offers the browser beside its progress', async () => {
  let clock = START;
  const { user } = setup({
    states: [{ status: 'rendering', progress: 0.4, etaSeconds: 30 }],
    now: () => clock,
  });
  await make(user);
  expect(await screen.findByText('Рендеримо: 40 % · ще < 1 хв')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Зробити в браузері' })).toBeNull();
  clock += 6 * 60 * 1000;
  expect(
    await screen.findByText('Сервер затримується понад 5 хв. Можна зробити відео в браузері.'),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Зробити в браузері' })).toBeTruthy();
  expect(screen.getByText('Рендеримо: 40 % · ще < 1 хв')).toBeTruthy();
});

test('a Render still queued past 5 minutes since the request is late too', async () => {
  let clock = START;
  const { user } = setup({
    states: [{ status: 'queued', position: 3, etaSeconds: 600 }],
    now: () => clock,
  });
  await make(user);
  expect(screen.queryByRole('button', { name: 'Зробити в браузері' })).toBeNull();
  clock += 6 * 60 * 1000;
  expect(
    await screen.findByText('Сервер затримується понад 5 хв. Можна зробити відео в браузері.'),
  ).toBeTruthy();
});

test('a forgotten Render leaves the page as before the request', async () => {
  const { user } = setup({ states: [doneWith('sent')] });
  await make(user);
  await screen.findByLabelText('Готове відео');
  await user.click(screen.getByRole('button', { name: 'Інше відео' }));
  expect(screen.queryByLabelText('Готове відео')).toBeNull();
  expect(screen.getByText('not requested')).toBeTruthy();
});

test('a request the server refuses says so', async () => {
  const { user } = setup({ states: [doneWith('sent')], refuse: true });
  await make(user);
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Не вдалося поставити відео в чергу. Спробуй ще раз.',
  );
  expect(screen.queryByLabelText('Готове відео')).toBeNull();
});

test('a failed group post offers «Надіслати ще раз», then shows it sent', async () => {
  const { renders, user } = setup({ states: [doneWith('failed')] });
  await make(user);
  await screen.findByLabelText('Готове відео');
  const release = renders.holdGroupNext();
  expect(screen.queryByRole('status')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
  expect(await screen.findByRole('button', { name: 'Надсилаємо…' })).toHaveProperty(
    'disabled',
    true,
  );
  release();
  expect((await screen.findByRole('status')).textContent).toBe('Надіслано в Telegram-групу');
  expect(screen.queryByRole('button', { name: /Надіслати|Надсилаємо/ })).toBeNull();
  expect(renders.sentToGroup).toHaveLength(1);
});

test('a group post that fails again says so and keeps the button', async () => {
  const { renders, user } = setup({ states: [doneWith('failed')] });
  await make(user);
  await screen.findByLabelText('Готове відео');
  renders.failGroupNext();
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
  const { renders, user } = setup({ states: [doneWith('pending'), doneWith('sent')] });
  await make(user);
  await screen.findByLabelText('Готове відео');
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByRole('button', { name: /Надіслати/ })).toBeNull();
  renders.advance();
  expect((await screen.findByRole('status')).textContent).toBe('Надіслано в Telegram-групу');
});

test('with no group set, a done Render shows nothing of the group', async () => {
  const { user } = setup({ states: [doneWith('off')] });
  await make(user);
  await screen.findByLabelText('Готове відео');
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByRole('button', { name: /Надіслати/ })).toBeNull();
});

test('«Надіслати ще раз» posts the Render to the group as a write, and a failed post is an error', async () => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher =
    (status: number): typeof fetch =>
    (input, init) => {
      calls.push({ url: typeof input === 'string' ? input : '', init });
      return Promise.resolve(Response.json(status === 200 ? { group: 'sent' } : {}, { status }));
    };
  const renderId = '9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f';
  await postToGroup(fetcher(200), renderId);
  const [call] = calls;
  expect(call?.url).toBe(`/api/renders/${renderId}/group`);
  expect(call?.init?.method).toBe('POST');
  expect(new Headers(call?.init?.headers).get(STUDIO_WRITE_HEADER)).toBe('1');
  await expect(postToGroup(fetcher(502), renderId)).rejects.toThrow('502');
});
