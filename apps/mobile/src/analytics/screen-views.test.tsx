import { describe, expect, it, jest } from '@jest/globals';
import { waitFor } from '@testing-library/react-native';
import { renderApp } from '../shell/test-app';

import { opened, testShell } from '../shell/test-support';
import { ScreenViews } from './screen-views';

let mockSegments: string[] = [];
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useSegments: () => mockSegments,
}));

/** The test shell whose composition keeps each screen viewed it is told of. */
async function shellKeepingScreens() {
  const screens: string[] = [];
  const composition = await testShell().composition.opened();
  const shell = testShell({
    composition: opened({
      ...composition,
      analytics: {
        ...composition.analytics,
        screenViewed: (screen) => {
          screens.push(screen);
          return Promise.resolve();
        },
      },
    }),
  });
  return { shell, screens };
}

// Spec #1358 story 85; ADR 0068: a screen viewed is named by its route, never by an id in it.
describe('ScreenViews', () => {
  it('tells the composition each screen viewed by its route', async () => {
    const { shell, screens } = await shellKeepingScreens();
    mockSegments = ['settings'];
    const view = await renderApp(<ScreenViews />, { shell });
    await waitFor(() => {
      expect(screens).toEqual(['/settings']);
    });

    mockSegments = ['entry', '[id]'];
    await view.rerender(<ScreenViews />);

    await waitFor(() => {
      expect(screens).toEqual(['/settings', '/entry/[id]']);
    });
  });

  it('names a screen of a group by its path, without the group', async () => {
    const { shell, screens } = await shellKeepingScreens();
    mockSegments = ['(home)', 'category', '[categoryId]'];
    await renderApp(<ScreenViews />, { shell });

    await waitFor(() => {
      expect(screens).toEqual(['/category/[categoryId]']);
    });
  });
});
