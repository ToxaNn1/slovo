import type { FreestyleItem, FreestyleVideo } from '@slovo/contracts/studio';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';

import { fakeGenerationApi } from '../generation/generation-api';
import { sampleScenario } from '../generation/sample-scenario';
import { fakeFreestyleApi } from './freestyle-api';
import { FreestylePage, type FreestyleRecorder } from './freestyle-page';
import type { FreestylePreview } from './freestyle-preview';

const withQuery = (node: ReactNode) => (
  <QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>
);

/** Shows what the frame would be given, and lets a test break the module. */
const preview: FreestylePreview = ({ video, onError }) => (
  <div>
    <pre data-testid="preview">{JSON.stringify(video)}</pre>
    <button
      type="button"
      onClick={() => {
        onError('x is not defined');
      }}
    >
      зламати
    </button>
  </div>
);
const shown = () => JSON.parse(screen.getByTestId('preview').textContent) as FreestyleVideo;

const recorder = (calls: FreestyleVideo[] = []): FreestyleRecorder => ({
  render(video, onProgress) {
    calls.push(video);
    onProgress(1);
    return Promise.resolve(new Blob(['mp4'], { type: 'video/mp4' }));
  },
});

function setup(
  freestyle = fakeFreestyleApi(),
  calls: FreestyleVideo[] = [],
  initial?: FreestyleItem,
) {
  const generation = fakeGenerationApi({ write: sampleScenario });
  const api = { ...generation, ...freestyle };
  render(
    withQuery(
      <FreestylePage
        api={api}
        preview={preview}
        recorder={recorder(calls)}
        pollMs={10}
        {...(initial === undefined ? {} : { initial })}
      />,
    ),
  );
  return { api: freestyle, user: userEvent.setup() };
}

async function write(user: ReturnType<typeof userEvent.setup>, prompt = 'Людина йде вулицею') {
  await user.type(screen.getByLabelText('Що на відео'), prompt);
  await user.click(screen.getByRole('button', { name: 'Намалювати відео' }));
}

test('the form sends the prompt with its options, and the frame shows the module', async () => {
  const { api, user } = setup();
  expect(screen.getByText(/≈ \$0,5–1,5/)).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Намалювати відео' }).disabled).toBe(
    true,
  );

  fireEvent.change(screen.getByLabelText('Довжина'), { target: { value: '30' } });
  expect(screen.getByText('30 с')).toBeTruthy();
  await user.click(screen.getByLabelText('1:1'));
  await user.upload(
    screen.getByLabelText('Додати скриншот'),
    new File([new Uint8Array(10)], 'екран.png', { type: 'image/png' }),
  );
  await screen.findByText('екран.png');
  await user.click(screen.getByLabelText('Логотип SLOVO в кінці'));
  await write(user);

  await screen.findByTestId('preview');
  expect(api.requests).toHaveLength(1);
  expect(api.requests[0]).toMatchObject({
    prompt: 'Людина йде вулицею',
    seconds: 30,
    size: '1:1',
    endCard: false,
    look: 'clean',
    post: null,
  });
  expect(api.requests[0]?.screenshots).toHaveLength(1);
  expect(shown()).toMatchObject({ size: '1:1', seconds: 30, endCard: false });
  expect(shown().screenshots).toHaveLength(1);
  expect(screen.getByText('Це відео коштувало $0,2 · версія 1')).toBeTruthy();
});

test('a refusal keeps the form with the server words', async () => {
  const { user } = setup(
    fakeFreestyleApi({ answer: () => ({ kind: 'refused', message: 'На сьогодні все.' }) }),
  );
  await write(user);
  expect((await screen.findByRole('alert')).textContent).toBe('На сьогодні все.');
  expect(screen.getByLabelText<HTMLTextAreaElement>('Що на відео').value).toBe(
    'Людина йде вулицею',
  );
  expect(screen.queryByTestId('preview')).toBeNull();
});

test('a module the frame cannot draw is repaired once, then the owner is told', async () => {
  const { api, user } = setup();
  await write(user);
  await screen.findByTestId('preview');

  await user.click(screen.getByRole('button', { name: 'зламати' }));
  await waitFor(() => {
    expect(api.repairs).toEqual([{ version: 1, error: 'x is not defined' }]);
  });
  await screen.findByText('Claude виправив відео автоматично.');

  await user.click(screen.getByRole('button', { name: 'зламати' }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/у «Попросити Claude»/);
  expect(api.repairs).toHaveLength(2);
  await user.click(screen.getByRole('button', { name: 'зламати' }));
  expect(api.repairs).toHaveLength(2);
});

test('«Попросити Claude» rewrites the module by the note, and a rating is sent', async () => {
  const { api, user } = setup();
  await write(user);
  await screen.findByTestId('preview');
  const ask = screen.getByRole<HTMLButtonElement>('button', { name: 'Попросити Claude' });
  expect(ask.disabled).toBe(true);
  await user.type(screen.getByLabelText('Що змінити'), 'Синє небо');
  await user.click(ask);
  await waitFor(() => {
    expect(shown().module).toMatch(/Синє небо/);
  });
  expect(api.notes).toEqual(['Синє небо']);
  expect(screen.getByLabelText<HTMLTextAreaElement>('Що змінити').value).toBe('');

  await user.click(screen.getByRole('button', { name: 'Вдале' }));
  await screen.findByText('Оцінено: вдале. Такі відео стають прикладами для Claude.');
});

test('«Зробити відео» renders on the server, polls, and shows the video', async () => {
  const api = fakeFreestyleApi({
    states: [
      { status: 'queued', position: 1, etaSeconds: 40 },
      {
        status: 'done',
        by: 'server',
        url: 'https://r2.test/freestyle.mp4',
        seconds: 10,
        group: 'sent',
      },
    ],
  });
  const { user } = setup(api);
  await write(user);
  await screen.findByTestId('preview');
  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  await screen.findByText(/У черзі: місце 1/);
  api.advance();
  const video = await screen.findByLabelText('Готове відео');
  expect(video.getAttribute('src')).toBe('https://r2.test/freestyle.mp4');
  expect(screen.getByRole('status').textContent).toBe('Надіслано в Telegram-групу');
  expect(screen.queryByRole('button', { name: /Надіслати/ })).toBeNull();
});

const doneWith = (group: 'pending' | 'sent' | 'failed' | 'off') =>
  ({
    status: 'done',
    by: 'server',
    url: 'https://r2.test/freestyle.mp4',
    seconds: 10,
    group,
  }) as const;

async function renderDone(freestyle: ReturnType<typeof fakeFreestyleApi>) {
  const { user } = setup(freestyle);
  await write(user);
  await screen.findByTestId('preview');
  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  await screen.findByLabelText('Готове відео');
  return user;
}

test('a failed group post offers «Надіслати ще раз», then shows it sent', async () => {
  const api = fakeFreestyleApi({ states: [doneWith('failed')] });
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
  const api = fakeFreestyleApi({ states: [doneWith('failed')] });
  const user = await renderDone(api);
  api.failGroupNext();
  await user.click(screen.getByRole('button', { name: 'Надіслати ще раз' }));
  expect((await screen.findAllByRole('alert')).map((alert) => alert.textContent)).toContain(
    'Не вдалося надіслати в групу. Спробуйте ще раз.',
  );
  expect(screen.getByRole('button', { name: 'Надіслати ще раз' })).toHaveProperty(
    'disabled',
    false,
  );
});

test('a group post on its way is followed until it is sent', async () => {
  const api = fakeFreestyleApi({ states: [doneWith('pending'), doneWith('sent')] });
  await renderDone(api);
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByRole('button', { name: /Надіслати/ })).toBeNull();
  api.advance();
  expect((await screen.findByRole('status')).textContent).toBe('Надіслано в Telegram-групу');
});

test('with no group set, a done free-style video shows nothing of the group', async () => {
  await renderDone(fakeFreestyleApi({ states: [doneWith('off')] }));
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.queryByRole('button', { name: /Надіслати/ })).toBeNull();
});

test('a failed server render is made in the browser in the render size and uploaded', async () => {
  const api = fakeFreestyleApi({ states: [{ status: 'failed', error: 'chromium died' }] });
  const calls: FreestyleVideo[] = [];
  const { user } = setup(api, calls);
  await write(user);
  await screen.findByTestId('preview');
  await user.click(screen.getByLabelText('16:9'));
  expect(shown().size).toBe('16:9');
  await user.click(screen.getByRole('button', { name: 'Зробити відео' }));
  await user.click(await screen.findByRole('button', { name: 'Зробити в браузері' }));
  await screen.findByText('Зроблено в браузері');
  expect(calls).toMatchObject([{ size: '16:9', seconds: 10 }]);
  expect(api.uploads).toHaveLength(1);
});

test('«Стиль SLOVO» asks for our look; it is off by default', async () => {
  const { api, user } = setup();
  const look = screen.getByLabelText<HTMLInputElement>('Стиль SLOVO');
  expect(look.checked).toBe(false);
  await user.click(look);
  await write(user);
  await screen.findByTestId('preview');
  expect(api.requests[0]).toMatchObject({ look: 'slovo' });
  expect(shown()).toMatchObject({ look: 'slovo' });
});

test('an initial item opens in the editor with its caption and hashtags', async () => {
  const freestyle = fakeFreestyleApi();
  const created = await freestyle.createFreestyle({
    prompt: 'Кіт читає словник',
    seconds: 13,
    size: '9:16',
    screenshots: [],
    endCard: false,
    look: 'clean',
    post: { caption: 'А ти читав словник?', hashtags: ['#slovo', '#кіт'], emoji: ['📖'] },
  });
  if (created.kind !== 'ready') throw new Error('the fake did not answer');
  setup(freestyle, [], created.item);

  expect(await screen.findByTestId('preview')).toBeTruthy();
  expect(screen.queryByLabelText('Що на відео')).toBeNull();
  expect(screen.getByText('А ти читав словник? 📖')).toBeTruthy();
  expect(screen.getByText('#slovo #кіт')).toBeTruthy();
});

test('the new page lists the videos made, newest first, and reopens one', async () => {
  const { user } = setup(
    fakeFreestyleApi({
      answer: (() => {
        let calls = 0;
        return () => {
          calls += 1;
          return calls === 2
            ? { kind: 'failed', message: 'Claude не відповів.' }
            : { kind: 'module' };
        };
      })(),
    }),
  );
  expect(screen.queryByRole('list', { name: 'Мої AI-відео' })).toBeNull();

  await write(user, 'Гуси йдуть до ставка, а Рупор їх рахує');
  await screen.findByTestId('preview');
  await user.click(screen.getByRole('button', { name: 'Назад' }));
  await write(user, 'Дощ над містом');
  // A failed video keeps the form open; the list takes it in at once.
  await screen.findByRole('alert');

  const list = await screen.findByRole('list', { name: 'Мої AI-відео' });
  const rows = within(list).getAllByRole('button');
  expect(rows).toHaveLength(2);
  expect(rows[0]?.textContent).toContain('Дощ над містом');
  expect(rows[0]?.textContent).toContain('Не вдалося');
  expect(rows[1]?.textContent).toContain('Гуси йдуть до ставка');
  expect(rows[1]?.textContent).toContain('Готове');
  expect(rows[1]?.textContent).toContain('$0,2');

  await user.click(within(list).getByRole('button', { name: /Гуси йдуть до ставка/ }));
  expect(shown().module).toContain('function Video');
  expect(screen.getByText('Гуси йдуть до ставка, а Рупор їх рахує')).toBeTruthy();
});
