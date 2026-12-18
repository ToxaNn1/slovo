import { describe, expect, it } from 'vitest';

import {
  AdminStudioActionSchema,
  GenerationRequestSchema,
  normScenario,
  END_SCENE,
  normScene,
  readScenarios,
  RenderCallbackSchema,
  DEFAULT_OVERLAY,
  RenderJobSchema,
  RenderSchema,
  ScenarioSchema,
  scenarioSeconds,
  SCENARIOS_PER_GENERATION,
  SignInSchema,
  SIZES,
} from './studio-index';

const scenario = {
  title: 'Лабардан',
  format: 'missing',
  why: 'Смішна ситуація.',
  check: 'Наголос',
  scenes: [{ text: 'ЛАБАРДАН', sub: '', dur: 2.6 }],
  caption: 'Тримай слово.',
  hashtags: ['слово', '#мова'],
  emoji: ['📣'],
};

describe('normScenario: what the model wrote, as a Scenario the studio can render', () => {
  it('keeps a well-formed Scenario and closes it with the closing scene', () => {
    const read = normScenario(scenario);
    expect(ScenarioSchema.parse(read)).toEqual(read);
    expect(read.hashtags).toEqual(['#слово', '#мова']);
    expect(read.scenes).toEqual([{ text: 'ЛАБАРДАН', sub: '', options: [], dur: 2.6 }, END_SCENE]);
    expect(normScenario(read)).toEqual(read);
  });

  it('turns anything into a valid Scenario that ends with the closing scene', () => {
    for (const input of [null, 'text', 42, { scenes: 'many' }, { format: 'other' }]) {
      const read = normScenario(input);
      expect(ScenarioSchema.safeParse(read).success).toBe(true);
      expect(read.format).toBe('auto');
      expect(read.scenes.at(-1)).toEqual(END_SCENE);
    }
  });

  it('clamps the numbers, drops the unknown and caps the scenes at 14', () => {
    const scene = normScene({ type: 'rocket', dur: 99, correct: 7, mascot: 'flies', options: [1] });
    expect(scene).toEqual({ text: '', sub: '', options: [], dur: 9 });
    const many = normScenario({
      scenes: Array.from({ length: 30 }, () => ({ text: 'x', dur: 1 })),
    });
    expect(many.scenes).toHaveLength(14);
    expect(many.scenes.at(-1)).toEqual(END_SCENE);
    expect(scenarioSeconds(many)).toBe(13 + 3.2);
  });
});

describe('a Scenario stored before the retired composition left it', () => {
  it('still parses, its extra keys dropped', () => {
    const stored = {
      ...scenario,
      theme: 'dark',
      bed: 'beat',
      music: null,
      scenes: [
        {
          type: 'shout',
          text: 'ЛАБАРДАН',
          sub: '',
          options: [],
          correct: 0,
          dur: 2.6,
          mascot: 'shouts',
          sounds: ['boom'],
        },
      ],
    };
    expect(ScenarioSchema.parse(stored)).toEqual({
      ...scenario,
      scenes: [{ text: 'ЛАБАРДАН', sub: '', options: [], dur: 2.6 }],
    });
  });
});

describe('readScenarios: the model raw reply, however messy', () => {
  const three = { scenarios: [scenario, { ...scenario, title: 'Два' }, { title: 'Три' }] };

  it('reads clean JSON', () => {
    const read = readScenarios(JSON.stringify(three));
    expect(read.map(({ title }) => title)).toEqual(['Лабардан', 'Два', 'Три']);
  });

  it('reads JSON inside prose and a code fence, with trailing commas and smart quotes around it', () => {
    const body = JSON.stringify(three, null, 2).replace(/}\n {2}]/, '},\n  ]');
    const raw = `Ось три сценарії «на вибір»:\n\`\`\`json\n${body}\n\`\`\`\nУспіхів!`;
    expect(readScenarios(raw)).toHaveLength(3);
  });

  it('reads a bare array and the old "variants" key', () => {
    expect(readScenarios(JSON.stringify([scenario]))).toHaveLength(1);
    expect(readScenarios(JSON.stringify({ variants: [scenario, scenario] }))).toHaveLength(2);
  });

  it('keeps at most three and returns none from a reply with no JSON', () => {
    const four = JSON.stringify({ scenarios: [scenario, scenario, scenario, scenario] });
    expect(readScenarios(four)).toHaveLength(SCENARIOS_PER_GENERATION);
    expect(readScenarios('Вибач, не можу.')).toEqual([]);
    expect(readScenarios('{"scenarios": [ {"title": ')).toEqual([]);
  });
});

describe('the studio readers at the edges', () => {
  it('takes a Generation for a Word or a free idea, and refuses neither', () => {
    const word = GenerationRequestSchema.parse({
      subject: { kind: 'word', wordId: 'w-1', lemma: 'лабардан' },
    });
    expect(word).toMatchObject({ tone: 'auto', references: [] });
    const idea = GenerationRequestSchema.parse({
      subject: { kind: 'idea', text: '  слово про осінь ' },
      references: [
        { kind: 'link', url: 'https://example.com/a', note: 'ритм' },
        { kind: 'video', id: '00000000-0000-4000-8000-000000000000', name: 'a.mp4', frames: 60 },
      ],
    });
    expect(idea.subject).toEqual({ kind: 'idea', text: 'слово про осінь' });
    expect(
      GenerationRequestSchema.safeParse({ subject: { kind: 'idea', text: ' ' } }).success,
    ).toBe(false);
    expect(
      GenerationRequestSchema.safeParse({
        subject: { kind: 'idea', text: 'x' },
        references: [{ kind: 'link', url: 'javascript:alert(1)', note: '' }],
      }).success,
    ).toBe(false);
    expect(
      GenerationRequestSchema.safeParse({
        subject: { kind: 'idea', text: 'x' },
        references: [
          { kind: 'video', id: '00000000-0000-4000-8000-000000000000', name: 'a', frames: 61 },
        ],
      }).success,
    ).toBe(false);
  });

  it('knows four sizes, 9:16 first', () => {
    expect(SIZES).toEqual(['9:16', '4:5', '1:1', '16:9']);
  });

  it('reads a Render in each status', () => {
    const base = {
      id: '00000000-0000-4000-8000-000000000001',
      generationId: '00000000-0000-4000-8000-000000000002',
      scenario: 0,
      size: '1:1',
      createdAt: '2026-11-29T10:00:00.000Z',
    };
    expect(
      RenderSchema.parse({ ...base, state: { status: 'queued', position: 2, etaSeconds: 180 } })
        .state,
    ).toEqual({ status: 'queued', position: 2, etaSeconds: 180 });
    expect(
      RenderSchema.safeParse({
        ...base,
        state: {
          status: 'done',
          by: 'browser',
          url: 'https://x/v.mp4',
          seconds: 12,
          group: 'failed',
        },
      }).success,
    ).toBe(true);
    expect(RenderSchema.safeParse({ ...base, state: { status: 'done' } }).success).toBe(false);
    expect(
      RenderSchema.safeParse({
        ...base,
        state: { status: 'done', by: 'server', url: 'https://x/v.mp4', seconds: 12 },
      }).success,
    ).toBe(false);
  });

  it('reads the admin «Студія» actions and nothing else', () => {
    expect(AdminStudioActionSchema.parse({ action: 'sign-out-everywhere' })).toEqual({
      action: 'sign-out-everywhere',
    });
    expect(
      AdminStudioActionSchema.safeParse({ action: 'change-password', password: 'short' }).success,
    ).toBe(false);
    expect(AdminStudioActionSchema.safeParse({ action: 'delete-everything' }).success).toBe(false);
  });

  it('reads the sign-in, the render job and its callback', () => {
    expect(SignInSchema.safeParse({ password: '' }).success).toBe(false);
    const job = RenderJobSchema.parse({
      kind: 'overlay',
      renderId: '00000000-0000-4000-8000-000000000001',
      overlay: DEFAULT_OVERLAY,
      source: { url: 'https://r2.example/get', seconds: 4, width: 1080, height: 1920 },
      size: '16:9',
      uploadUrl: 'https://r2.example/put',
      callbackUrl: 'https://api.slovoapp.org/studio/api/render-callback',
    });
    expect(job.kind === 'overlay' && job.size).toBe('16:9');
    expect(
      RenderJobSchema.safeParse({
        renderId: job.renderId,
        scenario: normScenario(scenario),
        size: '16:9',
        music: null,
        uploadUrl: job.uploadUrl,
        callbackUrl: job.callbackUrl,
      }).success,
    ).toBe(false);
    expect(
      RenderCallbackSchema.parse({
        renderId: job.renderId,
        outcome: { status: 'failed', error: 'timeout' },
      }).outcome,
    ).toEqual({ status: 'failed', error: 'timeout' });
  });
});
