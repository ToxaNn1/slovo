import { describe, expect, it } from 'vitest';

import { socialSourceFrom, withSocialSource } from './social-source';

const hero =
  'https://apps.apple.com/app/apple-store/id6839821318?pt=129880892&ct=site_hero&mt=8';

describe('the social network a visitor came from', () => {
  it('reads the short link’s mark from the address', () => {
    expect(socialSourceFrom('?from=tt')).toBe('tt');
    expect(socialSourceFrom('?utm=x&from=ig')).toBe('ig');
  });

  it('ignores a missing or unknown mark', () => {
    expect(socialSourceFrom('')).toBeNull();
    expect(socialSourceFrom('?from=facebook')).toBeNull();
  });
});

describe('the App Store link of a visitor from a social network', () => {
  it('puts the network before the place on the site, so App Analytics tells them apart', () => {
    expect(withSocialSource(hero, 'tt')).toBe(
      'https://apps.apple.com/app/apple-store/id6839821318?pt=129880892&ct=tt_site_hero&mt=8',
    );
    expect(withSocialSource(hero, 'ig')).toContain('ct=ig_site_hero');
  });

  it('marks a link only once', () => {
    expect(withSocialSource(withSocialSource(hero, 'tt'), 'tt')).toContain('ct=tt_site_hero&');
  });

  it('leaves a link without a campaign as it is', () => {
    const plain = 'https://apps.apple.com/app/id6839821318';
    expect(withSocialSource(plain, 'tt')).toBe(plain);
  });
});
