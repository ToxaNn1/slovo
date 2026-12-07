import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { useLayoutEffect } from 'react';

import { useTapHold } from './useTapHold';

const HOLD = 400;

/**
 * Taps the guard as soon as `shown` reaches the screen, before React's passive effects run:
 * on a phone a tap queued while the JS thread was busy lands on the new view in that gap.
 */
function TapOnShow({ shown, onTap }: { shown: number; onTap: () => void }) {
  const hold = useTapHold(HOLD, shown);
  useLayoutEffect(() => {
    if (shown > 0) hold(onTap);
  }, [shown, hold, onTap]);
  return null;
}

describe('useTapHold', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('holds a tap that lands on the new view before the passive effects have run', async () => {
    jest.useFakeTimers({ now: 10_000 });
    const onTap = jest.fn();
    const screen = await render(<TapOnShow shown={0} onTap={onTap} />);

    await screen.rerender(<TapOnShow shown={1} onTap={onTap} />);

    expect(onTap).not.toHaveBeenCalled();
  });
});
