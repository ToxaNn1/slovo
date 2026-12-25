import { describe, expect, it } from 'vitest';

import { socialSourceFrom, withSocialSource } from './social-source';

const hero = 'https://apps.apple.com/app/apple-store/id6839821318?pt=129880892&ct=site_hero&mt=8';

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

describe('the Google Play link of a visitor from a social network', () => {
  const play =
    'https://play.google.com/store/apps/details?id=app.slovo.uk&referrer=utm_source%3Dsite%26utm_campaign%3Dsite_hero';

  it('carries the network before the campaign in its install referrer', () => {
    const href = new URL(withSocialSource(play, 'ig'));
    const referrer = new URLSearchParams(href.searchParams.get('referrer') ?? '');
    expect(referrer.get('utm_campaign')).toBe('ig_site_hero');
    expect(referrer.get('utm_source')).toBe('site');
    expect(href.searchParams.get('id')).toBe('app.slovo.uk');
  });

  it('keeps a campaign that already names a network', () => {
    expect(withSocialSource(withSocialSource(play, 'tt'), 'ig')).toBe(withSocialSource(play, 'tt'));
  });
});
