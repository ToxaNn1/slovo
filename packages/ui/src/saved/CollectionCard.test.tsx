import {
  coreTokens,
  CollectionCard,
  NewCollectionCard,
  EditionProvider,
  TokensProvider,
  type ColorScheme,
} from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { testStrings } from '../test-strings';

async function renderCard(
  index: number,
  colorScheme: ColorScheme,
  { onPress = jest.fn(), onLongPress = jest.fn(), onRename = jest.fn() } = {},
) {
  await render(
    <TokensProvider tokens={coreTokens} colorScheme={colorScheme}>
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <CollectionCard
          testID="card"
          index={index}
          name="Nature"
          count="3 entries"
          accessibilityLabel="Nature, 3 entries"
          actions={[{ name: 'rename', accessibilityLabel: 'Rename “Nature”', onPress: onRename }]}
          onPress={onPress}
          onLongPress={onLongPress}
        />
      </EditionProvider>
    </TokensProvider>,
  );
  return screen.getByRole('button', { name: 'Nature, 3 entries' });
}

describe('CollectionCard', () => {
  it('takes the panel, a warm or cream fill and sunken in turn by its place, never the red under its text', async () => {
    const { light, dark } = coreTokens.colors;

    expect(await renderCard(0, 'light')).toHaveStyle({ backgroundColor: light.panel });
    expect(screen.getByText('Nature')).toHaveStyle({ color: light.onPanel });
    expect(await renderCard(0, 'dark')).toHaveStyle({ backgroundColor: dark.panel });
    expect(screen.getByText('Nature')).toHaveStyle({ color: dark.onPanel });

    expect(await renderCard(1, 'light')).toHaveStyle({ backgroundColor: light.highlight });
    expect(screen.getByText('3 entries')).toHaveStyle({ color: light.ink });
    expect(await renderCard(1, 'dark')).toHaveStyle({ backgroundColor: dark.ink });
    expect(screen.getByText('3 entries')).toHaveStyle({ color: dark.background });
    expect(await renderCard(2, 'dark')).toHaveStyle({ backgroundColor: dark.surfaceSunken });
    expect(screen.getByText('Nature')).toHaveStyle({ color: dark.ink });
    expect(await renderCard(3, 'light')).toHaveStyle({ backgroundColor: light.panel });
  });

  it('opens the Collection on a tap and its menu on a long press', async () => {
    const onPress = jest.fn();
    const onLongPress = jest.fn();
    const card = await renderCard(1, 'light', { onPress, onLongPress });

    await fireEvent.press(card);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onLongPress).not.toHaveBeenCalled();

    await fireEvent(card, 'longPress');
    expect(onLongPress).toHaveBeenCalledTimes(1);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('offers its actions to VoiceOver', async () => {
    const onRename = jest.fn();
    const card = await renderCard(0, 'light', { onRename });

    expect(card).toHaveProp('accessibilityActions', [{ name: 'rename', label: 'Rename “Nature”' }]);
    await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'rename' } });
    expect(onRename).toHaveBeenCalledTimes(1);
  });
});

describe('NewCollectionCard', () => {
  it('is a dashed «new Collection» card that asks for a new Collection on a tap', async () => {
    const onPress = jest.fn();
    await render(
      <TokensProvider tokens={coreTokens} colorScheme="light">
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <NewCollectionCard testID="new" label="New collection" onPress={onPress} />
        </EditionProvider>
      </TokensProvider>,
    );
    const card = screen.getByRole('button', { name: 'New collection' });

    expect(card).toHaveStyle({ borderStyle: 'dashed', borderColor: coreTokens.colors.light.ink });
    expect(screen.getByText('New collection')).toBeTruthy();
    await fireEvent.press(card);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
