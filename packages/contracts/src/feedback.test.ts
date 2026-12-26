import { describe, expect, it } from 'vitest';

import { FEEDBACK_TEXT_LENGTH, FeedbackSchema } from './feedback';

const FEEDBACK = {
  editionId: 'uk',
  kind: 'idea',
  text: '  Додайте темну іконку.  ',
  replyEmail: ' anna@example.com ',
  appVersion: '1.1.0',
  deviceModel: 'iPhone 15',
  supportCode: '7F3K-92QD',
} as const;

describe('FeedbackSchema', () => {
  it('takes a Feedback and trims its text and email', () => {
    expect(FeedbackSchema.parse(FEEDBACK)).toEqual({
      ...FEEDBACK,
      text: 'Додайте темну іконку.',
      replyEmail: 'anna@example.com',
    });
  });

  it('takes no reply email as empty', () => {
    expect(FeedbackSchema.parse({ ...FEEDBACK, replyEmail: '  ' }).replyEmail).toBe('');
  });

  it.each([
    ['an empty text', { text: '   ' }],
    ['a text over the limit', { text: 'а'.repeat(FEEDBACK_TEXT_LENGTH + 1) }],
    ['an email that is no address', { replyEmail: 'anna at example' }],
    ['a kind it does not know', { kind: 'praise' }],
    ['a malformed Support code', { supportCode: '7F3K92QD' }],
    ['an Install id', { installId: '3b2f6c1e' }],
  ])('refuses %s', (_, change) => {
    expect(FeedbackSchema.safeParse({ ...FEEDBACK, ...change }).success).toBe(false);
  });
});
