import { afterEach, describe, expect, it } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';
import { Dimensions } from 'react-native';

import { phoneColumnWidth, useColumnWidth } from '@slovo/ui';

const window = Dimensions.get('window');

/** The width the hook gives in a window `width` points wide. */
async function columnIn(width: number) {
  Dimensions.set({ window: { ...window, width } });
  const { result } = await renderHook(() => useColumnWidth());
  return result.current;
}

afterEach(() => {
  Dimensions.set({ window });
});

describe('the width of the phone column (review 26.12)', () => {
  it("is the window's on a phone", async () => {
    expect(await columnIn(440)).toBe(440);
  });

  it('stops at the phone column on a tablet or an unfolded phone', async () => {
    expect(await columnIn(840)).toBe(phoneColumnWidth);
  });
});
