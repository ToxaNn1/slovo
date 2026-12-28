import { describe, expect, it, jest } from '@jest/globals';
import {
  CategoriesRail,
  coreTokens,
  EditionProvider,
  TokensProvider,
  type DesignTokens,
  type GridTile,
} from '@slovo/ui';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { testStrings } from '../test-strings';
import { coverArtOf } from '../mix/category-cover-art';
import { typeRoles } from '../tokens';

const tiles: GridTile[] = [
  { id: 'nature-weather', name: 'Nature' },
  { id: 'emotions-character', name: 'Feelings' },
  { id: 'military', name: 'Military affairs' },
];

const editionTokens: DesignTokens = {
  ...coreTokens,
  colors: {
    light: { ...coreTokens.colors.light, accent: '#D7261E' },
    dark: { ...coreTokens.colors.dark, accent: '#D7261E' },
  },
};

async function renderRail(scheme: 'light' | 'dark', onOpen = jest.fn()) {
  await render(
    <TokensProvider tokens={editionTokens} colorScheme={scheme}>
      <EditionProvider
        edition={{ locale: 'en' }}
        strings={testStrings({ dashboard: { categories: { title: 'Categories' } } })}
      >
        <CategoriesRail tiles={tiles} onOpenAll={() => undefined} onOpen={onOpen} />
      </EditionProvider>
    </TokensProvider>,
  );
  return onOpen;
}

describe('CategoriesRail', () => {
  it.each(['light', 'dark'] as const)(
    'draws each Category’s own picture on the sunken ground in the %s theme, with no check box and no red under a name',
    async (scheme) => {
      await renderRail(scheme);

      for (const { id } of tiles) {
        expect(
          screen.getAllByTestId(new RegExp(`^dashboard-category-${id}-art-\\d+$`), {
            includeHiddenElements: true,
          }),
        ).toHaveLength(coverArtOf(id).length);
        const colors = editionTokens.colors[scheme];
        expect(screen.getByTestId(`dashboard-category-${id}-face`)).toHaveStyle({
          backgroundColor: colors.tile,
        });
        expect(screen.getByTestId(`dashboard-category-${id}-name`)).toHaveStyle({
          color: colors.ink,
        });
      }
      expect(screen.queryByRole('checkbox')).toBeNull();
    },
  );

  it('opens a Category on a tap, read by its name', async () => {
    const onOpen = await renderRail('light');

    await fireEvent.press(screen.getByRole('button', { name: 'Military affairs' }));

    expect(onOpen).toHaveBeenCalledWith('military');
  });
});

describe('CategoriesRail with a long name', () => {
  it('draws the name small enough for its widest word to fit the tile, never splitting it', async () => {
    await renderRail('light');
    const name = screen.getByTestId('dashboard-category-military-name');
    const line = name.parent;
    if (line === null) throw new Error('The name has no line around it');
    await fireEvent(line, 'layout', { nativeEvent: { layout: { width: 101 } } });
    // «Military» measured at full size: twice as wide as the tile has room for, less a point.
    const measured = screen
      .getAllByText(/Military/, { includeHiddenElements: true })
      .find((text) => text !== name);
    if (measured === undefined) throw new Error('The name is not measured');
    await fireEvent(measured, 'textLayout', {
      nativeEvent: { lines: [{ width: 200 }, { width: 120 }] },
    });

    expect(name).toHaveTextContent('Military affairs');
    expect(name).toHaveStyle({ fontSize: typeRoles.mixCoverNameSmall.size / 2 });
    expect(name).not.toHaveStyle({ opacity: 0 });
  });
});
