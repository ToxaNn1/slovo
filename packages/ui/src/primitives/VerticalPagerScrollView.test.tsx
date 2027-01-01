'use no memo';
/* eslint-disable react-hooks/immutability -- shared values change through `.value`, as in `VerticalPagerScrollView.tsx` */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { HapticsProvider, PagerScrollView, VerticalPager } from '@slovo/ui';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { useContext, type ReactNode } from 'react';
import { Text } from 'react-native';
import { scrollTo } from 'react-native-reanimated';
import { PagerContext } from './VerticalPagerContext';

// The phone scrolls on the UI thread, which Jest does not have: the test
// answers each scroll the page asks for as an iPhone does.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual<object>('react-native-reanimated'),
  scrollTo: jest.fn(),
}));

/** Where the content of MOBILE-8's card ends: a third of a point, as on a 3x screen. */
const END = 206 + 1 / 3;
const VIEW = 400;

const nothing = () => undefined;
const noHaptics = {
  selection: nothing,
  impactLight: nothing,
  impactMedium: nothing,
  success: nothing,
  warning: nothing,
};

/** Holds its page as a drag that turns it does, from the first scroll on. */
function Turning({ children }: { children: ReactNode }) {
  const pager = useContext(PagerContext);
  return (
    <Text
      testID="turn"
      onPress={() => {
        if (pager !== undefined) pager.turning.value = true;
      }}
    >
      {children}
    </Text>
  );
}

function scrolledTo(y: number) {
  return {
    nativeEvent: {
      contentOffset: { x: 0, y },
      contentSize: { width: 300, height: VIEW + END },
      layoutMeasurement: { width: 300, height: VIEW },
    },
  };
}

describe('PagerScrollView', () => {
  beforeEach(() => {
    jest.mocked(scrollTo).mockReset();
  });

  it('puts the content back once when a drag that turns the page moves it (MOBILE-8)', async () => {
    await render(
      <HapticsProvider haptics={noHaptics}>
        <VerticalPager
          testID="pager"
          items={['Word']}
          initialIndex={0}
          onIndexChange={nothing}
          renderPage={(word) => (
            <PagerScrollView testID="scroll">
              <Turning>{word}</Turning>
            </PagerScrollView>
          )}
          turnActionLabels={{ next: 'Next page', previous: 'Previous page' }}
        />
      </HapticsProvider>,
    );
    await fireEvent(screen.getByTestId('pager'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 300, height: VIEW } },
    });
    const scroll = screen.getByTestId('scroll');
    const onScroll = scroll.props['onScroll'] as (event: ReturnType<typeof scrolledTo>) => void;
    let offset = END;
    jest.mocked(scrollTo).mockImplementation((_ref, _x, y) => {
      // iOS keeps the end as a 32-bit number and the offset as a 64-bit one on
      // the pixel grid, so the two never meet and every ask scrolls again.
      if (offset === Math.min(y, Math.fround(END))) return;
      offset = END;
      onScroll(scrolledTo(offset));
    });

    onScroll(scrolledTo(END));
    await fireEvent.press(screen.getByTestId('turn'));
    // The finger goes back down in the same drag, twice.
    for (const y of [END - 2, END - 4]) {
      offset = y;
      onScroll(scrolledTo(y));
      expect(offset).toBe(END);
    }

    expect(scrollTo).toHaveBeenCalledTimes(2);
  });
});
