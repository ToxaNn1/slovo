import { describe, expect, it, vi } from 'vitest';

import type { ShareCardContent } from '@slovo/core';

import {
  createShareFormatMemory,
  shareCardFileName,
  shareCardImage,
  type ShareImagePorts,
  type ShareSheetResult,
} from './share-card';

/** Ports that make the image, keep it in the cache and open the share sheet, recording each call. */
function fakePorts(overrides: Partial<ShareImagePorts> = {}) {
  return {
    screen: { width: 1320, height: 2868 },
    capture: vi.fn(() => Promise.resolve('/tmp/ReactNative/capture.png')),
    keepInCache: vi.fn((_file: string, name: string) => Promise.resolve(`file:///caches/${name}`)),
    openShareSheet: vi.fn(() => Promise.resolve<ShareSheetResult>('shared')),
    ...overrides,
  } satisfies ShareImagePorts;
}

describe('sharing a Share Card as an image', () => {
  it("makes a wallpaper at the screen's own pixels", async () => {
    const ports = fakePorts();

    await shareCardImage(ports, 'SLOVO — кунтуш', 'wallpaper', vi.fn());

    expect(ports.capture).toHaveBeenCalledWith({ width: 1320, height: 2868 });
  });

  it('makes a 1080×1920 PNG of a Story, keeps it in the cache and opens the share sheet with its file URL', async () => {
    const ports = fakePorts();

    const outcome = await shareCardImage(ports, 'share-card-w_00g2ap', 'story', vi.fn());

    expect(ports.capture).toHaveBeenCalledWith({ width: 1080, height: 1920 });
    expect(ports.keepInCache).toHaveBeenCalledWith(
      '/tmp/ReactNative/capture.png',
      'share-card-w_00g2ap.png',
    );
    expect(ports.openShareSheet).toHaveBeenCalledWith('file:///caches/share-card-w_00g2ap.png');
    expect(outcome).toBe('closed');
  });

  it('makes a 1080×1080 PNG of a Square', async () => {
    const ports = fakePorts();

    expect(await shareCardImage(ports, 'SLOVO — мій тиждень', 'square', vi.fn())).toBe('closed');
    expect(ports.capture).toHaveBeenCalledWith({ width: 1080, height: 1080 });
    expect(ports.openShareSheet).toHaveBeenCalledWith('file:///caches/SLOVO — мій тиждень.png');
  });

  it('takes a cancelled share sheet for no failure', async () => {
    const ports = fakePorts({
      openShareSheet: vi.fn(() => Promise.resolve<ShareSheetResult>('cancelled')),
    });

    expect(await shareCardImage(ports, 'w_00g2ap', 'story', vi.fn())).toBe('closed');
  });

  it('fails without a share sheet when the image cannot be made', async () => {
    const ports = fakePorts({
      capture: vi.fn(() => Promise.reject(new Error('The view cannot be captured'))),
    });

    expect(await shareCardImage(ports, 'w_00g2ap', 'story', vi.fn())).toBe('failed');
    expect(ports.openShareSheet).not.toHaveBeenCalled();
  });

  it('fails without a share sheet when the image cannot be kept in the cache', async () => {
    const ports = fakePorts({
      keepInCache: vi.fn(() => Promise.reject(new Error('No space left on device'))),
    });

    expect(await shareCardImage(ports, 'w_00g2ap', 'story', vi.fn())).toBe('failed');
    expect(ports.openShareSheet).not.toHaveBeenCalled();
  });

  it('fails when the share sheet cannot open', async () => {
    const ports = fakePorts({
      openShareSheet: vi.fn(() => Promise.reject(new Error('Another share sheet is open'))),
    });

    expect(await shareCardImage(ports, 'w_00g2ap', 'story', vi.fn())).toBe('failed');
  });
});

describe('telling that a Share Card was shared', () => {
  it('tells once the reader sent the image somewhere', async () => {
    const onShared = vi.fn();

    await shareCardImage(fakePorts(), 'level', 'story', onShared);

    expect(onShared).toHaveBeenCalledOnce();
  });

  it('tells nothing when the reader cancels the share sheet', async () => {
    const onShared = vi.fn();
    const ports = fakePorts({
      openShareSheet: vi.fn(() => Promise.resolve<ShareSheetResult>('cancelled')),
    });

    await shareCardImage(ports, 'level', 'story', onShared);

    expect(onShared).not.toHaveBeenCalled();
  });

  it('tells nothing when the image cannot be made', async () => {
    const onShared = vi.fn();
    const ports = fakePorts({
      capture: vi.fn(() => Promise.reject(new Error('The view cannot be captured'))),
    });

    await shareCardImage(ports, 'level', 'story', onShared);

    expect(onShared).not.toHaveBeenCalled();
  });
});

describe('the Share Card format of a session', () => {
  it('is Story at first', () => {
    expect(createShareFormatMemory().format).toBe('story');
  });

  it('is the format the reader chose last', () => {
    const memory = createShareFormatMemory();

    memory.choose('square');
    expect(memory.format).toBe('square');

    memory.choose('story');
    expect(memory.format).toBe('story');
  });
});

describe('naming the file of a Share Card', () => {
  const content = (body: ShareCardContent['body']): ShareCardContent => ({
    shows: 'w_00g2ap',
    overline: 'СЛОВО ДНЯ',
    label: '',
    body,
  });

  it('names an Entry by its word, never by its id', () => {
    const name = shareCardFileName(
      'SLOVO',
      content({
        kind: 'word',
        lemma: 'кунту́ш',
        grammar: 'ім., ч. р.',
        definition: 'Верхній одяг.',
      }),
    );

    expect(name).toBe('SLOVO — кунтуш');
  });

  it('names an Idiom, a Correction, a Synonym Row and a Tip by what they show', () => {
    expect(
      shareCardFileName(
        'SLOVO',
        content({
          kind: 'idiom',
          expression: 'бити байдики',
          definition: '',
          etymology: undefined,
        }),
      ),
    ).toBe('SLOVO — бити байдики');
    expect(
      shareCardFileName(
        'SLOVO',
        content({
          kind: 'correction',
          nonStandardForm: 'приймати участь',
          standardForm: 'брати участь',
        }),
      ),
    ).toBe('SLOVO — брати участь');
    expect(
      shareCardFileName(
        'SLOVO',
        content({ kind: 'synonymRow', dominant: 'гарний', meaning: '', members: '' }),
      ),
    ).toBe('SLOVO — гарний');
    expect(
      shareCardFileName(
        'SLOVO',
        content({
          kind: 'tip',
          title: 'Наголос',
          nonStandardForm: undefined,
          standardForm: 'кропива́',
        }),
      ),
    ).toBe('SLOVO — Наголос');
  });

  it('names a milestone by its headline and a Weekly Recap by its title', () => {
    expect(
      shareCardFileName(
        'SLOVO',
        content({
          kind: 'milestone',
          title: 'Новий рівень у SLOVO',
          headline: 'Рівень 5',
          detail: 'Знавець',
        }),
      ),
    ).toBe('SLOVO — Рівень 5');
    expect(
      shareCardFileName(
        'SLOVO',
        content({ kind: 'weeklyRecap', title: 'Мій тиждень у SLOVO', numbers: [] }),
      ),
    ).toBe('SLOVO — Мій тиждень у SLOVO');
  });

  it('names a Correction without its stress marks', () => {
    const name = shareCardFileName(
      'SLOVO',
      content({ kind: 'correction', nonStandardForm: 'ви́падок', standardForm: 'випа́док' }),
    );

    expect(name).toBe('SLOVO — випадок');
  });

  it('keeps out the characters a file name cannot hold', () => {
    const name = shareCardFileName(
      'SLOVO',
      content({
        kind: 'idiom',
        expression: 'хто/що?  «так: ні»',
        definition: '',
        etymology: undefined,
      }),
    );

    expect(name).toBe('SLOVO — хто що «так ні»');
  });
});
