import { describe, expect, it } from '@jest/globals';

import { flyFrom } from './SwipeMarksMotion';

/** What the worklets plugin leaves on a worklet for the UI thread to build it again from. */
interface WorkletParts {
  readonly __initData: { readonly code: string };
  readonly __closure: readonly unknown[];
}

/** `worklet` as the UI thread runs it: built from its own code, with only its closure in reach. */
function asOnTheUIThread<Fn>(worklet: Fn): Fn {
  const { __initData, __closure } = worklet as Fn & WorkletParts;
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- Worklets sends the UI thread this very string to evaluate
  const build = new Function('closure', `return ${__initData.code}.bind({ __closure: closure })`);
  return (build as (closure: readonly unknown[]) => Fn)(__closure);
}

describe('The fly of a marked card', () => {
  it('takes the Feed its own 0.3 s on the UI thread, when no longest is told', () => {
    const fly = asOnTheUIThread(flyFrom);

    expect(fly(500, 0).duration).toBe(300);
    expect(fly(500, 1000).duration).toBe(300);
    expect(fly(500, 2500).duration).toBe(200);
  });

  it('keeps to the longest it is told', () => {
    expect(asOnTheUIThread(flyFrom)(500, 0, 220).duration).toBe(220);
  });
});
