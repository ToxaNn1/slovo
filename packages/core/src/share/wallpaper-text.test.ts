import { describe, expect, it } from 'vitest';

import { shortenAtBoundary } from './wallpaper-text';

describe('a meaning shortened for a wallpaper', () => {
  it('stays whole when it fits', () => {
    expect(shortenAtBoundary('Дрібний дощ.', 40)).toBe('Дрібний дощ.');
  });

  it('ends with the last sentence that fits', () => {
    expect(
      shortenAtBoundary('Дрібний густий дощ із туманом. Буває восени й навесні над річкою.', 45),
    ).toBe('Дрібний густий дощ із туманом.');
  });

  it('ends after the last whole word, with «…», when no sentence ends early enough', () => {
    expect(shortenAtBoundary('Селянин, який після скасування кріпацтва мусив відробляти', 25)).toBe(
      'Селянин, який після…',
    );
  });

  it('drops a comma or a dash before «…»', () => {
    expect(shortenAtBoundary('Селянин, який після скасування', 12)).toBe('Селянин…');
    expect(shortenAtBoundary('Мряка — дрібний дощ', 9)).toBe('Мряка…');
  });

  it('never breaks a word in the middle, even one longer than the room', () => {
    expect(shortenAtBoundary('тимчасовозобовʼязаний селянин', 10)).toBe('тимчасовозобовʼязаний…');
  });
});
