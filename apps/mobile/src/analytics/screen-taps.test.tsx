import { describe, expect, it, jest } from '@jest/globals';
import { Button } from '@slovo/ui';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderApp } from '../shell/test-app';

import { opened, testShell } from '../shell/test-support';

let mockSegments: string[] = [];
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useSegments: () => mockSegments,
}));

/** The test shell whose composition keeps each tap it is told of. */
async function shellKeepingTaps() {
  const taps: [string, string][] = [];
  const composition = await testShell().composition.opened();
  const shell = testShell({
    composition: opened({
      ...composition,
      analytics: {
        ...composition.analytics,
        controlTapped: (route, control) => {
          taps.push([route, control]);
          return Promise.resolve();
        },
      },
    }),
  });
  return { shell, taps };
}

// ADR 0068 as amended: a tap is named by the screen's route and the control's test ID, never its text.
describe('the taps of a screen', () => {
  it('tells the composition each named control tapped, with the route of the screen it is on', async () => {
    const { shell, taps } = await shellKeepingTaps();
    mockSegments = ['entry', '[id]'];
    await renderApp(<Button label="Зберегти" onPress={() => undefined} testID="entry-save" />, {
      shell,
    });

    await fireEvent.press(await screen.findByRole('button', { name: 'Зберегти' }));

    await waitFor(() => {
      expect(taps).toEqual([['/entry/[id]', 'entry-save']]);
    });
  });
});
