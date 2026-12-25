import { describe, expect, it } from 'vitest';

import {
  linkFromOutside,
  linkPlays,
  linkShares,
  linkTo,
  parseLink,
  linkSourceOf,
} from './entry-links';

describe('the link to an Entry', () => {
  it.each(['notification', 'widget'] as const)(
    'marks a link from the %s with its source',
    (source) => {
      const link = linkTo('w_00g2ap', source);

      expect(link).toBe(`/entry/w_00g2ap?from=${source}`);
      expect(parseLink(link)).toEqual({
        entryId: 'w_00g2ap',
        source,
        key: undefined,
        play: false,
        share: false,
      });
    },
  );

  it('reads a link without a known mark as a plain link from inside the app', () => {
    expect(parseLink('/entry/w_00g2ap')).toEqual({
      entryId: 'w_00g2ap',
      source: undefined,
      key: undefined,
      play: false,
      share: false,
    });
    expect(parseLink('/entry/w_00g2ap?from=feed')?.source).toBeUndefined();
  });

  it("reads the key the widget's link carries", () => {
    expect(parseLink('/entry/c_0a1b2c?from=widget&key=k1&edition=uk')).toEqual({
      entryId: 'c_0a1b2c',
      source: 'widget',
      key: 'k1',
      play: false,
      share: false,
    });
  });

  it('drops a fragment from the Entry id and from the key', () => {
    expect(parseLink('/entry/w_1#top')).toEqual({
      entryId: 'w_1',
      source: undefined,
      key: undefined,
      play: false,
      share: false,
    });
    expect(parseLink('/entry/w_1?from=widget&key=k1#x')).toEqual({
      entryId: 'w_1',
      source: 'widget',
      key: 'k1',
      play: false,
      share: false,
    });
  });

  it("marks the widget's link that plays its Entry's pronunciation as it opens", () => {
    const link = linkTo('w_00g2ap', 'widget', { play: true });

    expect(link).toBe('/entry/w_00g2ap?from=widget&play=1');
    expect(parseLink(link)).toEqual({
      entryId: 'w_00g2ap',
      source: 'widget',
      key: undefined,
      play: true,
      share: false,
    });
    expect(parseLink('/entry/w_1?from=widget&key=k1&play=1&edition=uk')?.play).toBe(true);
  });

  it("marks the widget's link that opens its Entry's share sheet as it opens", () => {
    const link = linkTo('w_00g2ap', 'widget', { share: true });

    expect(link).toBe('/entry/w_00g2ap?from=widget&share=1');
    expect(parseLink(link)).toEqual({
      entryId: 'w_00g2ap',
      source: 'widget',
      key: undefined,
      play: false,
      share: true,
    });
    expect(parseLink('/entry/w_1?from=widget&key=k1&share=1&edition=uk')?.share).toBe(true);
  });

  it('shares nothing from a link of any other source or with any other mark', () => {
    expect(parseLink('/entry/w_1?share=1')?.share).toBe(false);
    expect(parseLink('/entry/w_1?from=notification&share=1')?.share).toBe(false);
    expect(parseLink('/entry/w_1?from=widget&share=yes')?.share).toBe(false);
    expect(linkShares({ from: 'widget', share: '1' })).toBe(true);
    expect(linkShares({ from: 'widget' })).toBe(false);
    expect(linkShares({ share: '1' })).toBe(false);
  });

  it('plays nothing from a link of any other source or with any other mark', () => {
    expect(parseLink('/entry/w_1?play=1')?.play).toBe(false);
    expect(parseLink('/entry/w_1?from=notification&play=1')?.play).toBe(false);
    expect(parseLink('/entry/w_1?from=widget&play=yes')?.play).toBe(false);
  });

  it('reads whether the search params the Entry route gets play its pronunciation', () => {
    expect(linkPlays({ from: 'widget', play: '1' })).toBe(true);
    expect(linkPlays({ from: 'widget' })).toBe(false);
    expect(linkPlays({ from: 'notification', play: '1' })).toBe(false);
    expect(linkPlays({ play: '1' })).toBe(false);
  });

  it('reads no Entry link from any other path', () => {
    expect(parseLink('/game/w_00g2ap?from=widget')).toBeUndefined();
    expect(parseLink('/entry')).toBeUndefined();
    expect(parseLink('/entry/w_00g2ap/more?from=widget')).toBeUndefined();
  });

  it('reads the source of the search params the Entry route gets', () => {
    expect(linkSourceOf({ from: 'notification' })).toBe('notification');
    expect(linkSourceOf({ from: 'widget' })).toBe('widget');
    expect(linkSourceOf({ from: 'feed' })).toBeUndefined();
    expect(linkSourceOf({})).toBeUndefined();
  });
});

describe('what an Entry link from outside the app marks', () => {
  const opened = (link: string, widgetLinkKey: string | undefined) => {
    const parsed = parseLink(link);
    return parsed === undefined ? undefined : linkFromOutside(parsed, widgetLinkKey);
  };

  it("keeps the widget's source, which marks its Entry Seen and puts it in History, with the key the widget reads now", () => {
    expect(opened('/entry/c_0a1b2c?from=widget&key=k1', 'k1')).toEqual({
      entryId: 'c_0a1b2c',
      source: 'widget',
      play: false,
      share: false,
    });
  });

  it.each([
    ['without its key', '/entry/c_0a1b2c?from=widget', 'k1'],
    ['with another key', '/entry/c_0a1b2c?from=widget&key=guessed', 'k1'],
    ['with no Widget Snapshot to check its key', '/entry/c_0a1b2c?from=widget&key=k1', undefined],
    ['with neither its key nor a Widget Snapshot', '/entry/c_0a1b2c?from=widget', undefined],
    [
      'of a notification with the key the widget reads',
      '/entry/c_0a1b2c?from=notification&key=k1',
      'k1',
    ],
    ['of no source with the key the widget reads', '/entry/c_0a1b2c?key=k1', 'k1'],
  ])("opens the widget's mark %s as a plain link, which marks nothing", (_, link, key) => {
    expect(opened(link, key)).toEqual({
      entryId: 'c_0a1b2c',
      source: undefined,
      play: false,
      share: false,
    });
  });

  it("keeps the widget's mark to play with the key the widget reads now", () => {
    expect(opened('/entry/c_0a1b2c?from=widget&key=k1&play=1', 'k1')).toEqual({
      entryId: 'c_0a1b2c',
      source: 'widget',
      play: true,
      share: false,
    });
  });

  it("keeps the widget's mark to share with the key the widget reads now, and drops it without", () => {
    expect(opened('/entry/c_0a1b2c?from=widget&key=k1&share=1', 'k1')).toEqual({
      entryId: 'c_0a1b2c',
      source: 'widget',
      play: false,
      share: true,
    });
    expect(opened('/entry/c_0a1b2c?from=widget&key=guessed&share=1', 'k1')?.share).toBe(false);
  });

  it("drops the mark to play from the widget's link without the key the widget reads now", () => {
    expect(opened('/entry/c_0a1b2c?from=widget&key=guessed&play=1', 'k1')).toEqual({
      entryId: 'c_0a1b2c',
      source: undefined,
      play: false,
      share: false,
    });
  });

  it("opens a notification's mark as a plain link: a notification's link never comes from outside", () => {
    expect(opened('/entry/w_00g2ap?from=notification', 'k1')).toEqual({
      entryId: 'w_00g2ap',
      source: undefined,
      play: false,
      share: false,
    });
  });
});
