import { describe, expect, it } from 'vitest';

import { googlePlayLink, storeLink, storeOf } from './stores';

const iphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const ipad =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const android =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const windows =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('the store of a visitor’s device', () => {
  it('is Google Play on an Android phone', () => {
    expect(storeOf(android)).toBe('android');
  });

  it('is the App Store on an iPhone', () => {
    expect(storeOf(iphone)).toBe('ios');
  });

  it('is neither on a computer, an iPad that calls itself a Mac included', () => {
    expect(storeOf(windows)).toBe('other');
    expect(storeOf(ipad)).toBe('other');
  });
});

describe('the Google Play link', () => {
  it('is none while SLOVO has no Google Play address', () => {
    expect(googlePlayLink('site_hero', '')).toBeUndefined();
  });

  it('opens SLOVO’s page with the campaign in its install referrer', () => {
    const href = googlePlayLink('site_hero', 'app.slovo.uk');
    expect(href).toBe(
      'https://play.google.com/store/apps/details?id=app.slovo.uk&referrer=utm_source%3Dsite%26utm_campaign%3Dsite_hero',
    );
  });
});

describe('the store link a device gets', () => {
  it('is the Google Play link on Android once SLOVO is there', () => {
    expect(storeLink('site_qr', 'android', 'app.slovo.uk')).toMatch(
      /^https:\/\/play\.google\.com\/store\/apps\/details\?id=app\.slovo\.uk&.*site_qr/,
    );
  });

  it('is the App Store link on Android while SLOVO is not on Google Play', () => {
    expect(storeLink('site_qr', 'android', '')).toBe(
      'https://apps.apple.com/app/apple-store/id6839821318?pt=129880892&ct=site_qr&mt=8',
    );
  });

  it('is the App Store link on an iPhone and on a computer', () => {
    for (const store of ['ios', 'other'] as const) {
      expect(storeLink('site_qr', store, 'app.slovo.uk')).toMatch(/^https:\/\/apps\.apple\.com\//);
    }
  });
});
