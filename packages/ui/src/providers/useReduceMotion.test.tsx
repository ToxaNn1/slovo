import { ReduceMotionProvider, useReduceMotion } from '@slovo/ui';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Text } from 'react-native';

function Probe() {
  return <Text testID="probe">{useReduceMotion() ? 'reduced' : 'full'}</Text>;
}

async function motionWith({ system, setting }: { system: boolean; setting: boolean }) {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(system);
  await render(
    <ReduceMotionProvider reduceMotion={setting}>
      <Probe />
    </ReduceMotionProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
  return String(screen.getByTestId('probe').props['children']);
}

describe('useReduceMotion', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports reduced motion when the in-app Reduce Motion setting is on', async () => {
    expect(await motionWith({ system: false, setting: true })).toBe('reduced');
  });

  it("reports reduced motion when the system's Reduce Motion is on", async () => {
    expect(await motionWith({ system: true, setting: false })).toBe('reduced');
  });

  it('reports the full motion when neither is on', async () => {
    expect(await motionWith({ system: false, setting: false })).toBe('full');
  });

  it("follows the system's Reduce Motion outside a provider", async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(<Probe />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByTestId('probe').props['children']).toBe('reduced');
  });
});

describe('useReduceMotion and a late answer', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps a change the system announced over its later answer to the first question', async () => {
    let answer: (enabled: boolean) => void = () => undefined;
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(
      new Promise<boolean>((resolve) => {
        answer = resolve;
      }),
    );
    let changed: (enabled: boolean) => void = () => undefined;
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((_event, handler) => {
      changed = handler;
      return { remove: () => undefined };
    });
    await render(<Probe />);
    await act(async () => {
      changed(true);
      answer(false);
      await Promise.resolve();
    });

    expect(screen.getByTestId('probe').props['children']).toBe('reduced');
  });
});

describe('useReduceMotion under a provider', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("knows the system's answer in the first render of an animation that mounts after it", async () => {
    const asked = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const firstRenders: string[] = [];
    function Late() {
      firstRenders.push(useReduceMotion() ? 'reduced' : 'full');
      return null;
    }
    function Tree({ late }: { late: boolean }) {
      return (
        <ReduceMotionProvider reduceMotion={false}>
          <Probe />
          {late && <Late />}
        </ReduceMotionProvider>
      );
    }
    await render(<Tree late={false} />);
    await act(async () => {
      await Promise.resolve();
    });
    const askedBefore = asked.mock.calls.length;
    await screen.rerender(<Tree late />);

    expect(firstRenders[0]).toBe('reduced');
    expect(asked).toHaveBeenCalledTimes(askedBefore);
  });
});
