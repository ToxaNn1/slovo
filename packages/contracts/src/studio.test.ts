import { describe, expect, it } from 'vitest';

import {
  BriefSchema,
  normScene,
  normSpec,
  normVariant,
  SpecSchema,
  specSeconds,
  VariantSchema,
} from './studio';

describe('normVariant: what Claude wrote, as a Variant the studio can render', () => {
  it('keeps a well-formed variant as it is', () => {
    const variant = normVariant({
      title: 'Лабардан',
      format: 'missing',
      why: 'Смішна ситуація.',
      caption: 'Тримай слово.',
      hashtags: ['слово', '#мова'],
      references: ['Швидкий монтаж'],
      check: 'Наголос',
      spec: {
        aspect: '4:5',
        theme: 'dark',
        bed: 'beat',
        scenes: [{ type: 'shout', text: 'ЛАБАРДАН', dur: 2.6 }, { type: 'end' }],
      },
    });
    expect(VariantSchema.parse(variant)).toEqual(variant);
    expect(variant.hashtags).toEqual(['#слово', '#мова']);
    expect(variant.spec.aspect).toBe('4:5');
    expect(variant.spec.scenes[1]).toMatchObject({
      type: 'end',
      text: 'Тримай слово.',
      options: ['Скоро в App Store'],
    });
  });

  it('turns anything into a valid variant with an ending', () => {
    for (const input of [null, 'text', 42, { spec: { scenes: 'many' } }, { format: 'other' }]) {
      const variant = normVariant(input);
      expect(VariantSchema.safeParse(variant).success).toBe(true);
      expect(variant.format).toBe('auto');
      expect(variant.spec.scenes.length).toBeGreaterThan(0);
    }
  });

  it('clamps the numbers and drops the unknown', () => {
    const scene = normScene({ type: 'rocket', dur: 99, correct: 7, mascot: 'flies', options: [1] });
    expect(scene).toMatchObject({ type: 'text', dur: 9, correct: 3, mascot: '', options: [] });
    const spec = normSpec({ scenes: Array.from({ length: 30 }, () => ({ type: 'text', dur: 1 })) });
    expect(spec.scenes).toHaveLength(14);
    expect(specSeconds(spec)).toBe(14);
    expect(SpecSchema.safeParse(spec).success).toBe(true);
  });
});

describe('BriefSchema', () => {
  it('takes a short brief with defaults', () => {
    const brief = BriefSchema.parse({ idea: '  Слово «лабардан» ' });
    expect(brief).toMatchObject({ idea: 'Слово «лабардан»', format: 'auto', links: [], refs: [] });
  });

  it('refuses an empty idea and a link that is not https', () => {
    expect(BriefSchema.safeParse({ idea: ' ' }).success).toBe(false);
    expect(BriefSchema.safeParse({ idea: 'x', links: ['javascript:alert(1)'] }).success).toBe(
      false,
    );
  });
});
