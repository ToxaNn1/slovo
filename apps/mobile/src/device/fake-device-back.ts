import type { DeviceBack } from './device-back';

/**
 * A device's Back, faked for tests: `press` hands a press to the takers as
 * Android does, the last subscribed first, and `left` says how often the app
 * left. An iOS test presses nothing.
 */
export function createFakeDeviceBack(): DeviceBack & {
  press(): void;
  readonly left: number;
} {
  const takers: (() => boolean)[] = [];
  let left = 0;
  return {
    onPress(take) {
      takers.push(take);
      return () => {
        takers.splice(takers.indexOf(take), 1);
      };
    },
    leave() {
      left += 1;
    },
    press() {
      if (![...takers].reverse().some((take) => take())) left += 1;
    },
    get left() {
      return left;
    },
  };
}
