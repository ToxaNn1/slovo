import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { usePinnedWordItem } from './pinned-word-item';

const mockComposition = { widget: { pinned: () => Promise.resolve(undefined) } };
jest.mock('../composition', () => ({ useComposition: () => mockComposition }));
jest.mock('../edition/remote-switches', () => ({
  useEditionInEffect: () => ({ isFeatureEnabled: () => true }),
}));
jest.mock('./device-widget-snapshot', () => ({ writeDeviceWidgetSnapshot: () => undefined }));

afterEach(() => {
  jest.restoreAllMocks();
});

describe('«Закріпити на віджеті» in the menu of an Entry', () => {
  it.each([
    ['ios', true],
    ['android', false],
  ] as const)('on %s, there: %s', async (platform, there) => {
    jest.replaceProperty(Platform, 'OS', platform);
    const { result } = await renderHook(() => usePinnedWordItem('w_one', true));
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current !== undefined).toBe(there);
  });
});
