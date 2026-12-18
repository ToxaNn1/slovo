import { describe, expect, it } from 'vitest';

import { builtOn, sitemapIndex, urlSet } from './sitemap';

describe('urlSet', () => {
  it('lists every address, with its last change when it has one', () => {
    const xml = urlSet([
      { loc: 'https://slovoapp.org/', lastmod: '2026-12-16' },
      { loc: 'https://slovoapp.org/slovo/obruch' },
    ]);
    expect(xml).toContain(
      '<url><loc>https://slovoapp.org/</loc><lastmod>2026-12-16</lastmod></url>',
    );
    expect(xml).toContain('<url><loc>https://slovoapp.org/slovo/obruch</loc></url>');
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset /);
  });
});

describe('sitemapIndex', () => {
  it('names each sitemap with the day the site was built', () => {
    const xml = sitemapIndex(
      ['https://slovoapp.org/sitemap-pages.xml', 'https://slovoapp.org/sitemap-words.xml'],
      '2026-12-16',
    );
    expect(xml).toContain('<sitemapindex ');
    expect(xml).toContain(
      '<sitemap><loc>https://slovoapp.org/sitemap-words.xml</loc><lastmod>2026-12-16</lastmod></sitemap>',
    );
    expect(xml.match(/<sitemap>/g)).toHaveLength(2);
  });
});

describe('builtOn', () => {
  it('is the date in Kyiv, where the evening is already the next day', () => {
    expect(builtOn(new Date('2026-12-16T22:30:00Z'))).toBe('2026-12-17');
    expect(builtOn(new Date('2026-12-16T10:00:00Z'))).toBe('2026-12-16');
  });
});
