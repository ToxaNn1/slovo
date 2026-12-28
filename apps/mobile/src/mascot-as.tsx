import type { MascotState } from '@slovo/contracts';
import { Mascot } from '@slovo/ui';

/**
 * The Mascot in `state` with no line; nothing while its Feature Switch is off
 * in effect (`DecorInEffect`). `onPanel` draws it for a red ground; `width` sets
 * a smaller figure.
 */
export function MascotAs({
  state,
  onPanel = false,
  width,
}: {
  state: MascotState;
  onPanel?: boolean;
  width?: number;
}) {
  return (
    <Mascot
      state={state}
      onPanel={onPanel}
      testID={`mascot-${state}`}
      {...(width === undefined ? {} : { width })}
    />
  );
}
