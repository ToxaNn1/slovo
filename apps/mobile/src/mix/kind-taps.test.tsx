import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { openComposition, systemRandom, type Composition } from '@slovo/core';
import { createMemoryContentPort, loadEdition, seedUserState } from '@slovo/core/testing';
import { Stack } from 'expo-router';
import { act, fireEvent, screen } from 'expo-router/testing-library';
import type { ComponentProps } from 'react';

import MixScreen from '../app/settings/mix';
import { activeEditionFiles } from '../edition/edition';
import { renderApp } from '../shell/test-app';
import { opened, settingsAt, switchedTo, testShell } from '../shell/test-support';

/**
 * The press handler each Pressable got in its last render, by `testID`. On a
 * phone a Pressable takes a new handler only after the frame, so a quick tap
 * while the JS thread is busy runs a handler of an earlier render: a test runs
 * one it kept with `pressAsOf`.
 */
const mockHandlers = new Map<string, () => void>();

jest.mock('react-native', () => {
  const native = jest.requireActual<typeof import('react-native')>('react-native');
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  function Pressable(props: ComponentProps<typeof native.Pressable>) {
    const { testID, onPress } = props;
    if (testID !== undefined && onPress != null) {
      mockHandlers.set(testID, () => {
        onPress(undefined as never);
      });
    }
    return createElement(native.Pressable, props);
  }
  return new Proxy(native, {
    get: (module, name): unknown => (name === 'Pressable' ? Pressable : Reflect.get(module, name)),
  });
});

const edition = loadEdition(activeEditionFiles.config);
const hidden = { includeHiddenElements: true };

let composition: Composition;
/** The writes of the user state held back, to be let through after every tap. */
let held: (() => void)[];
let holding: boolean;

beforeEach(async () => {
  held = [];
  holding = false;
  const userState = await seedUserState();
  const write = userState.write.bind(userState);
  jest
    .spyOn(userState, 'write')
    .mockImplementation((writes) =>
      holding
        ? new Promise<void>((resolve) => held.push(resolve)).then(() => write(writes))
        : write(writes),
    );
  composition = await openComposition({
    content: createMemoryContentPort({
      categories: [
        { id: 'human-body', displayName: 'Людина і тіло', description: 'Людина.', tone: 'loud' },
      ],
      correctionCategories: [
        { id: 'work', displayName: 'На роботі', description: 'На роботі.', tone: 'loud' },
      ],
    }),
    edition,
    userState,
    clock: { now: () => new Date('2026-10-25T09:00:00Z'), timeZone: () => 'Europe/Kyiv' },
    random: systemRandom,
  });
});

/** Lets the Mix's writes and the renders after them finish. */
async function settle() {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

/** Opens the kinds' sheet of «Мої Теми», its writes held from then on. */
async function openKinds() {
  await renderApp(
    { _layout: () => <Stack screenOptions={{ headerShown: false }} />, 'settings/mix': MixScreen },
    {
      shell: testShell({
        composition: opened(composition),
        settings: await settingsAt({}),
        remoteSwitches: switchedTo(edition),
      }),
      initialUrl: '/settings/mix',
    },
  );
  await settle();
  await fireEvent.press(screen.getByTestId('mix-tile-kinds', hidden));
  await settle();
  holding = true;
}

/** «Виправлення»'s segment for `choice`. */
const segment = (choice: string) => `mix-corrections-${choice}`;

/** Taps a segment as the last render drew it, letting the frame be drawn but no write land. */
async function tap(choice: string) {
  await fireEvent.press(screen.getByTestId(segment(choice), hidden));
}

/** The press mockHandlers as the render now on screen holds them. */
function handlersNow(): ReadonlyMap<string, () => void> {
  return new Map(mockHandlers);
}

/** Taps a segment whose Pressable still runs the handler of an earlier render. */
async function pressAsOf(render: ReadonlyMap<string, () => void>, choice: string) {
  const press = render.get(segment(choice));
  if (press === undefined) throw new Error(`No handler for ${choice} in that render.`);
  await act(() => {
    press();
  });
}

/** Lets every held write through, the Mix keeping each change in turn. */
async function letWritesLand() {
  holding = false;
  while (held.length > 0) {
    held.splice(0).forEach((resolve) => {
      resolve();
    });
    await settle();
  }
  await settle();
}

describe('quick taps on a kind’s choice in the kinds’ sheet', () => {
  it('ends on the last tap when it runs a handler from before «Вимк» (Менше → Помірно → Вимк → Помірно)', async () => {
    await openKinds();
    await tap('less');
    const afterLess = handlersNow();
    await tap('normal');
    await tap('off');
    await pressAsOf(afterLess, 'normal');
    expect(screen.getByTestId(segment('normal'), hidden)).toBeSelected();

    await letWritesLand();

    expect(screen.getByTestId(segment('normal'), hidden)).toBeSelected();
    expect(composition.mix.state.kinds.correction).toBe(true);
    expect(composition.mix.state.kindWeights.correction).toBe('normal');
  });

  it('ends on the last tap when it runs a handler that drew it selected (Вимк → Більше → Менше → Більше)', async () => {
    await openKinds();
    await tap('off');
    await tap('more');
    const afterMore = handlersNow();
    await tap('less');
    await pressAsOf(afterMore, 'more');
    expect(screen.getByTestId(segment('more'), hidden)).toBeSelected();

    await letWritesLand();

    expect(screen.getByTestId(segment('more'), hidden)).toBeSelected();
    expect(composition.mix.state.kinds.correction).toBe(true);
    expect(composition.mix.state.kindWeights.correction).toBe('more');
  });
});
