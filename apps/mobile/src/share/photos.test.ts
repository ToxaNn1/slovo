import { describe, expect, it, vi } from 'vitest';

import { saveToPhotos, type PhotosPorts } from './photos';

function fakePorts(overrides: Partial<PhotosPorts> = {}) {
  return {
    capture: vi.fn(() => Promise.resolve('/tmp/ReactNative/card.png')),
    addImage: vi.fn(() => Promise.resolve<'saved' | 'denied'>('saved')),
    ...overrides,
  } satisfies PhotosPorts;
}

describe('saving a picture to Photos', () => {
  it('adds the captured picture to Photos by its file URL and reports the save', async () => {
    const ports = fakePorts();
    const onSaved = vi.fn();

    const outcome = await saveToPhotos(ports, onSaved);

    expect(ports.addImage).toHaveBeenCalledWith('file:///tmp/ReactNative/card.png');
    expect(outcome).toBe('saved');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('says denied, and reports no save, when the reader gave Photos no access', async () => {
    const onSaved = vi.fn();

    const outcome = await saveToPhotos(
      fakePorts({ addImage: () => Promise.resolve('denied') }),
      onSaved,
    );

    expect(outcome).toBe('denied');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('fails when the capture or Photos fails', async () => {
    const onSaved = vi.fn();

    expect(
      await saveToPhotos(
        fakePorts({ capture: () => Promise.reject(new Error('no view')) }),
        onSaved,
      ),
    ).toBe('failed');
    expect(
      await saveToPhotos(
        fakePorts({ addImage: () => Promise.reject(new Error('refused')) }),
        onSaved,
      ),
    ).toBe('failed');
    expect(onSaved).not.toHaveBeenCalled();
  });
});
