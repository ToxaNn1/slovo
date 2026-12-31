import { describe, expect, it, jest } from '@jest/globals';
import { screen } from '@testing-library/react-native';

import WidgetsScreen from '../app/settings/widgets';
import { editionStrings } from '../edition/edition';
import { opened, testShell } from '../shell/test-support';
import { renderApp } from '../shell/test-app';

jest.mock('../device/device-platform', () => ({ devicePlatform: 'android' }));
// Android's binary, which has its own widget module and none of the iPhone's.
jest.mock('../device/device-native-modules', () => ({
  nativeModules: { has: (name: string) => name === 'androidWidget', load: () => undefined },
}));

const strings = editionStrings.settings.widgets;
const HIDDEN = { includeHiddenElements: true };

describe('Settings › Віджети on Android', () => {
  it('offers the three sizes with no lock screen, buttons, quiz or edit hint, over steps of its own', async () => {
    const opening = testShell({});
    const shell = { ...opening, composition: opened(await opening.composition.opened()) };
    await renderApp(<WidgetsScreen />, { shell });

    expect(await screen.findByText(strings.androidSubtitle)).toBeOnTheScreen();
    const segment = (name: string) =>
      screen.queryByRole('button', { name: `${strings.title}: ${name}` });
    const { small, medium, large, lockScreen } = strings.previews;
    for (const size of [small, medium, large]) expect(segment(size)).toBeOnTheScreen();
    expect(segment(lockScreen)).toBeNull();
    expect(screen.getByTestId('widget-previews-widget-medium', HIDDEN)).toBeOnTheScreen();
    for (const id of ['widget-medium-buttons', 'quiz', 'hint']) {
      expect(screen.queryByTestId(`widget-previews-${id}`, HIDDEN)).toBeNull();
    }
    for (const [index, step] of editionStrings.widget.guide.androidSteps.entries()) {
      const number = String(index + 1);
      expect(screen.getByTestId(`widget-guide-step-${number}`)).toHaveTextContent(
        `${number}${step.title}${step.hint ?? ''}`,
      );
    }
  });
});
