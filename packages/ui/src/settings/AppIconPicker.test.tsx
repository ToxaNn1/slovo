import { AppIconPicker, EditionProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { testStrings } from '../test-strings';

const icons = [
  { id: 'red', name: 'Red', preview: { uri: 'red.png' } },
  { id: 'dark', name: 'Dark', preview: { uri: 'dark.png' } },
  { id: 'light', name: 'Light', preview: { uri: 'light.png' } },
  { id: 'rupor', name: 'Rupor', preview: { uri: 'rupor.png' } },
];

async function draw(chosen: string, onChoose: (id: string) => void = () => undefined) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <AppIconPicker icons={icons} chosen={chosen} onChoose={onChoose} testID="app-icons" />
    </EditionProvider>,
  );
}

describe('AppIconPicker', () => {
  it('names every icon to VoiceOver as a radio, the chosen one selected', async () => {
    await draw('dark');
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.props['accessibilityLabel'] as unknown)).toEqual([
      'Red',
      'Dark',
      'Light',
      'Rupor',
    ]);
    expect(screen.getByRole('radio', { name: 'Dark', selected: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Red', selected: false })).toBeTruthy();
  });

  it('chooses the icon tapped, and not the one already chosen', async () => {
    const onChoose = jest.fn();
    await draw('red', onChoose);
    await fireEvent.press(screen.getByTestId('app-icons-rupor'));
    await fireEvent.press(screen.getByTestId('app-icons-red'));
    expect(onChoose.mock.calls).toEqual([['rupor']]);
  });
});
