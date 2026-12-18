import { describe, expect, it } from 'vitest';

import {
  GenerationSchema,
  HistoryItemSchema,
  normReading,
  readingFreestyle,
  readReadings,
  READINGS_PER_GENERATION,
} from './studio-index';

const reading = {
  title: 'Кіт, що вчить сусіда',
  story: 'Кіт сідає на підвіконня. Сусід махає йому рукою, а кіт відвертається.',
  seconds: 14,
  caption: 'А твій кіт теж тебе ігнорує?',
  hashtags: ['#кіт', 'смішно'],
  emoji: ['🐈'],
  look: 'clean',
};

const request = {
  subject: { kind: 'idea', text: 'кіт і сусід' },
  tone: 'auto',
  length: 'medium',
  format: 'auto',
  mascot: 'auto',
  notes: '',
  references: [],
} as const;

describe('normReading: what the model wrote, as a Reading of an idea', () => {
  it('keeps a well-formed Reading and makes the hashtags start with #', () => {
    expect(normReading(reading)).toEqual({ ...reading, hashtags: ['#кіт', '#смішно'] });
  });

  it('turns anything into a valid Reading: 13 s, a clean canvas, a title', () => {
    const read = normReading({ seconds: 'lots', look: 'neon' });
    expect(read).toMatchObject({ title: 'Прочитання', seconds: 13, look: 'clean', story: '' });
  });

  it('clamps the length to what an AI-відео can be', () => {
    expect(normReading({ seconds: 2 }).seconds).toBe(5);
    expect(normReading({ seconds: 90 }).seconds).toBe(30);
    expect(normReading({ seconds: 12.6 }).seconds).toBe(13);
  });

  it('keeps our style only when the model says so', () => {
    expect(normReading({ ...reading, look: 'slovo' }).look).toBe('slovo');
  });
});

describe('readReadings: the model raw reply', () => {
  it('reads {"readings": [...]} inside prose, at most three', () => {
    const raw = `Ось:\n\`\`\`json\n{"readings": [${Array(5).fill(JSON.stringify(reading)).join(',')}]}\n\`\`\``;
    expect(readReadings(raw)).toHaveLength(READINGS_PER_GENERATION);
  });

  it('reads none from a reply with no JSON', () => {
    expect(readReadings('Не можу.')).toEqual([]);
  });
});

describe('a Generation is about a Word (Scenarios) or an idea (Readings)', () => {
  const base = {
    id: '2b1f0d4e-8a3c-4f5e-9b6d-1c2a3b4c5d6e',
    createdAt: '2026-11-30T10:00:00.000Z',
    status: 'ready',
    error: null,
    costUsd: 0.1,
  };

  it('reads an idea Generation with its Readings and no Scenarios', () => {
    const parsed = GenerationSchema.parse({
      ...base,
      kind: 'idea',
      request,
      readings: [normReading(reading)],
    });
    expect(parsed.kind === 'idea' ? parsed.readings[0]?.title : undefined).toBe(reading.title);
    expect(() =>
      GenerationSchema.parse({ ...base, kind: 'idea', request, readings: [], scenarios: [] }),
    ).toThrow();
  });

  it('reads a history item of an idea, with no ratings', () => {
    const generation = { ...base, kind: 'idea', request, readings: [] };
    expect(HistoryItemSchema.parse({ generation, renders: [], ratings: [] }).generation.kind).toBe(
      'idea',
    );
  });
});

describe('readingFreestyle: «Зробити це відео» as an AI-відео request', () => {
  it('draws the Reading on a clean canvas with its caption kept and no end card', () => {
    expect(readingFreestyle(normReading(reading))).toEqual({
      prompt: `${reading.title}\n\n${reading.story}`,
      seconds: 14,
      size: '9:16',
      screenshots: [],
      endCard: false,
      look: 'clean',
      post: { caption: reading.caption, hashtags: ['#кіт', '#смішно'], emoji: ['🐈'] },
    });
  });

  it('asks for Рупор, our fonts and our end card when the idea asked for our style', () => {
    const request = readingFreestyle(normReading({ ...reading, look: 'slovo' }));
    expect(request).toMatchObject({ look: 'slovo', endCard: true });
  });
});
