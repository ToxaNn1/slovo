import { expect, test } from 'vitest';

import { httpGenerationApi } from './generation-api';

const request = {
  subject: { kind: 'idea', text: 'кава' },
  tone: 'auto',
  length: 'medium',
  format: 'auto',
  mascot: 'auto',
  notes: '',
  references: [],
} as const;

const answer = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

test('a cap’s refusal comes back in the server’s words', async () => {
  const api = httpGenerationApi(answer(429, { code: 'DAILY_LIMIT', message: 'Ліміт дня.' }));
  expect(await api.generate({ ...request, references: [] })).toEqual({
    kind: 'refused',
    message: 'Ліміт дня.',
  });
});

test('the model’s failure comes back as failed', async () => {
  const api = httpGenerationApi(answer(502, { code: 'MODEL_FAILED', message: 'Не відповів.' }));
  expect(await api.rewrite('id', 0, { instruction: 'x' })).toEqual({
    kind: 'failed',
    message: 'Не відповів.',
  });
});

test('any other error throws', async () => {
  const api = httpGenerationApi(answer(500, {}));
  await expect(api.generate({ ...request, references: [] })).rejects.toThrow('500');
});

test('a video reference goes up as its numbered frames, an image as its file', async () => {
  const bodies: FormData[] = [];
  const api = httpGenerationApi((_input, init) => {
    if (init?.body instanceof FormData) bodies.push(init.body);
    return Promise.resolve(new Response('{}', { status: 400 }));
  });
  const frames = [new Blob(['a']), new Blob(['b'])];
  await expect(api.uploadReference({ kind: 'video', name: 'кіт.mp4', frames })).rejects.toThrow(
    'POST /api/references: 400',
  );
  await expect(
    api.uploadReference({ kind: 'image', name: 'кіт.png', file: new Blob(['i']) }),
  ).rejects.toThrow('400');
  const [video, image] = bodies;
  expect(video?.get('kind')).toBe('video');
  expect(video?.getAll('frame').map((f) => (f instanceof File ? f.name : ''))).toEqual([
    '0.jpg',
    '1.jpg',
  ]);
  expect(image?.get('kind')).toBe('image');
  const file = image?.get('file');
  expect(file instanceof File ? file.name : '').toBe('кіт.png');
});

test('an error with no words from the server still names the call', async () => {
  const api = httpGenerationApi(() => Promise.resolve(new Response('not json', { status: 429 })));
  expect(await api.generate({ ...request, references: [] })).toEqual({
    kind: 'refused',
    message: 'POST /api/generations: 429',
  });
  const words = httpGenerationApi(answer(500, {}));
  await expect(words.words('к')).rejects.toThrow('GET /api/words: 500');
  await expect(words.spend()).rejects.toThrow('GET /api/spend: 500');
});
