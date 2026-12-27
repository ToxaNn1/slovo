import { describe, expect, it } from 'vitest';

import {
  ACTION_SHAPES,
  ContentActionSideSchema,
  contentActionOf,
  isNamedActionKey,
} from './action-log-catalogue';

describe('the keys of the Action log', () => {
  it('knows a named key, and no content key or other text', () => {
    expect(isNamedActionKey('content.batch.publish')).toBe(true);
    expect(isNamedActionKey('service.entry.copy')).toBe(true);
    expect(isNamedActionKey('content.word.edit')).toBe(false);
    expect(isNamedActionKey('toString')).toBe(false);
  });

  it('reads the kind and op of a content record key', () => {
    expect(contentActionOf('content.word.edit')).toEqual({ kind: 'word', op: 'edit' });
    expect(contentActionOf('content.crosswordDay.retire')).toEqual({
      kind: 'crosswordDay',
      op: 'retire',
    });
    expect(contentActionOf('content.word.allVoices')).toEqual({ kind: 'word', op: 'allVoices' });
    expect(contentActionOf('content.word.illustration')).toEqual({
      kind: 'word',
      op: 'illustration',
    });
  });

  it('reads no kind and op of any other key', () => {
    for (const what of [
      'content.batch.publish',
      'content.word.sing',
      'content.word.edit.more',
      'content.word',
      'content',
      'report.word.edit',
      '',
    ])
      expect(contentActionOf(what), what).toBeUndefined();
  });
});

describe('the sides of an Action log row', () => {
  it('reads a content record’s side by its fields or by its id', () => {
    expect(
      ContentActionSideSchema.safeParse({ recordVersion: 2, fields: { lemma: 'ґречність' } })
        .success,
    ).toBe(true);
    expect(ContentActionSideSchema.safeParse({ id: 'w_1' }).success).toBe(true);
    expect(ContentActionSideSchema.safeParse({ recordVersion: 2 }).success).toBe(false);
  });

  it('reads each named key’s side by its own shape', () => {
    expect(ACTION_SHAPES['content.batch.review'].safeParse(null).success).toBe(true);
    expect(ACTION_SHAPES['content.batch.publish'].parse({ batchId: 'b1' })).toEqual({
      batchId: 'b1',
    });
    expect(
      ACTION_SHAPES['admin.user.role'].safeParse({ email: 'a@b.c', role: 'guest' }).success,
    ).toBe(false);
    expect(
      ACTION_SHAPES['switches.rules.set'].safeParse([
        { feature: 'questionnaire', verdict: { variants: ['a', 'b'] } },
        { feature: 'voiceStep', verdict: 'off', targets: { platform: 'ios' } },
      ]).success,
    ).toBe(true);
    expect(ACTION_SHAPES['service.add'].safeParse({ name: 'Expo', plan: null }).success).toBe(true);
    expect(ACTION_SHAPES['service.entry.reveal'].safeParse({ service: 'Expo' }).success).toBe(
      false,
    );
  });
});
