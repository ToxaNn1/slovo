import type { MascotState } from '@slovo/contracts';
import { Mascot, type MascotGround } from '@slovo/ui';

/**
 * The Mascot in `state` with no line; nothing while its Feature Switch is off
 * in effect (`DecorInEffect`). `ground` is what it stands on,
 * the screen by default; `width` sets a smaller figure.
 */
export function MascotAs({
  state,
  ground = 'screen',
  width,
}: {
  state: MascotState;
  ground?: MascotGround;
  width?: number;
}) {
  return (
    <Mascot
      state={state}
      ground={ground}
      testID={`mascot-${state}`}
      {...(width === undefined ? {} : { width })}
    />
  );
}
