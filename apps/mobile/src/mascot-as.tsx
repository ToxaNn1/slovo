import type { MascotState } from '@slovo/contracts';
import { Mascot } from '@slovo/ui';

/**
 * The Mascot in `state` with no line; nothing while its Feature Switch is off
 * in effect (`DecorInEffect`). `onRed` draws it for a red ground; `width` sets
 * a smaller figure.
 */
export function MascotAs({
  state,
  onRed = false,
  width,
}: {
  state: MascotState;
  onRed?: boolean;
  width?: number;
}) {
  return (
    <Mascot
      state={state}
      onRed={onRed}
      testID={`mascot-${state}`}
      {...(width === undefined ? {} : { width })}
    />
  );
}
