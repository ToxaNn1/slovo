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
