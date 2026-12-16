import { describe, expect, it } from 'vitest';

import { faqItems, faqPage } from './faq';

describe('faqItems', () => {
  it('counts the live Words in the answer to «how many»', () => {
    const answer = faqItems(18_342).find((item) => item.q === 'Скільки слів у застосунку?');
    expect(answer?.a).toBe(
      'Зараз у SLOVO 18\u00a0342 рідкісні слова, і їх стає більше. Мета — 100\u00a0000.',
    );
  });

  it('opens with what SLOVO is, said as a definition', () => {
    const [first] = faqItems(1);
    expect(first?.q).toBe('Що таке SLOVO?');
    expect(first?.a).toMatch(/^SLOVO — це безкоштовний застосунок для iPhone/);
  });
});

describe('faqPage', () => {
  it('gives every question with the answer the page shows, the address after it', () => {
    const page = faqPage([
      { q: 'Це безкоштовно?', a: 'Так.' },
      { q: 'Помилка?', a: 'Напиши нам.', mail: 'support@slovoapp.org' },
    ]);
    expect(page['@type']).toBe('FAQPage');
    expect(page.mainEntity).toEqual([
      {
        '@type': 'Question',
        name: 'Це безкоштовно?',
        acceptedAnswer: { '@type': 'Answer', text: 'Так.' },
      },
      {
        '@type': 'Question',
        name: 'Помилка?',
        acceptedAnswer: { '@type': 'Answer', text: 'Напиши нам. support@slovoapp.org' },
      },
    ]);
  });
});
