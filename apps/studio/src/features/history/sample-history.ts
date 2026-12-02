import {
  GenerationRequestSchema,
  type HistoryItem,
  type RenderState,
} from '@slovo/contracts/studio';

import { sampleScenario } from '../generation/sample-scenario';

/** A real, public video, so the fake's done Renders play on the dev server. */
export const SAMPLE_VIDEO_URL = 'https://slovoapp.org/video/promo-9x16.mp4';

/** A done Render state of the sample video. */
export const sampleDoneState: RenderState = {
  status: 'done',
  by: 'server',
  url: SAMPLE_VIDEO_URL,
  seconds: 15,
  group: 'sent',
};

/** The fake's history on the dev server: one Word Generation, its first Scenario rendered twice. */
export function sampleHistory(): HistoryItem[] {
  const request = GenerationRequestSchema.parse({
    subject: { kind: 'word', wordId: 'w1', lemma: 'бундючний' },
  });
  const id = '7d1c2c52-3f5e-4c3b-9a43-0f4a3b7a9c01';
  const render = (n: number, size: '9:16' | '1:1', createdAt: string) => ({
    id: `7d1c2c52-3f5e-4c3b-9a43-0f4a3b7a9d0${String(n)}`,
    generationId: id,
    scenario: 0,
    size,
    createdAt,
    state: sampleDoneState,
  });
  return [
    {
      generation: {
        kind: 'word',
        id,
        createdAt: '2026-12-01T10:00:00.000Z',
        request,
        status: 'ready',
        error: null,
        scenarios: [0, 1, 2].map((index) => sampleScenario(request, index)),
        costUsd: 0.12,
      },
      renders: [
        render(1, '9:16', '2026-12-01T10:05:00.000Z'),
        render(2, '1:1', '2026-12-01T10:09:00.000Z'),
      ],
      ratings: [{ verdict: 'good', reason: '' }, null, null],
    },
  ];
}
