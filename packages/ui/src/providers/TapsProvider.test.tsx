import {
  Button,
  DislikeButton,
  EditionProvider,
  IconButton,
  PressedTile,
  TabBarButton,
  TapsProvider,
} from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';
import { ActionRowLookProvider } from '../primitives/ActionTile';
import { testStrings } from '../test-strings';

/** Renders the controls under a `TapsProvider` that keeps the control of every tap. */
async function renderWithTaps(children: ReactNode) {
  const taps: string[] = [];
  await render(
    <EditionProvider
      edition={{ locale: 'en' }}
      strings={testStrings({ hiding: { dislike: 'Dislike' } })}
    >
      <TapsProvider
        tapped={(control) => {
          taps.push(control);
        }}
      >
        {children}
      </TapsProvider>
    </EditionProvider>,
  );
  return taps;
}

describe('a tap of a named control', () => {
  it('tells the TapsProvider the test ID of each control tapped, and nothing of its label', async () => {
    const taps = await renderWithTaps(
      <>
        <Button label="Save the word" onPress={jest.fn()} testID="entry-save" />
        <IconButton icon="close" accessibilityLabel="Close" onPress={jest.fn()} testID="close" />
        <TabBarButton
          icon="saved"
          label="Saved"
          selected={false}
          onPress={jest.fn()}
          testID="tab-saved"
        />
        <PressedTile onPress={jest.fn()} accessibilityLabel="Tile" testID="mix-tile">
          <Text>Tile</Text>
        </PressedTile>
        <ActionRowLookProvider value="corner">
          <DislikeButton onPress={jest.fn()} />
        </ActionRowLookProvider>
      </>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Save the word' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(screen.getByRole('tab', { name: 'Saved' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Tile' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Dislike' }));

    expect(taps).toEqual(['entry-save', 'close', 'tab-saved', 'mix-tile', 'dislike-button']);
  });

  it('still acts on the press it tells of', async () => {
    const onPress = jest.fn();
    await renderWithTaps(<Button label="Next" onPress={onPress} testID="next" />);

    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('tells nothing of a control with no test ID or a disabled one', async () => {
    const taps = await renderWithTaps(
      <>
        <Button label="Unnamed" onPress={jest.fn()} />
        <Button label="Off" onPress={jest.fn()} disabled testID="off" />
      </>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Unnamed' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Off' }));

    expect(taps).toEqual([]);
  });

  it('acts on a press with no TapsProvider above', async () => {
    const onPress = jest.fn();
    await render(
      <EditionProvider
        edition={{ locale: 'en' }}
        strings={testStrings({ hiding: { dislike: 'Dislike' } })}
      >
        <Button label="Share" onPress={onPress} testID="share" />
      </EditionProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Share' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
