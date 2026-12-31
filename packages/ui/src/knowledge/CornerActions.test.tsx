import {
  CollectionButton,
  CornerActions,
  DislikeButton,
  EditionProvider,
  FavoriteButton,
  FeedGround,
  HapticsProvider,
  TokensProvider,
} from '@slovo/ui';
import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { OnAccentProvider } from '../entries/on-accent';
import { testStrings } from '../test-strings';
import { cornerTile, coreTokens, minTouchTarget } from '../tokens';

const strings = testStrings({
  hiding: { dislike: 'Dislike' },
  hidden: { showLabel: 'Show {title}' },
  favorites: { title: 'Favorites', heart: { add: 'Add', remove: 'Remove' } },
  collections: { button: 'To a Collection', tile: { add: 'Collect', filed: 'Collected' } },
  knowledge: { swipe: { menu: { open: 'More' } } },
});

// A heart told from the ink, as the Edition's is.
const dark = { ...coreTokens.colors.dark, heart: '#FF3B2F' };
const tokens = { ...coreTokens, colors: { ...coreTokens.colors, dark } };

const haptics = {
  selection: jest.fn(),
  impactLight: jest.fn(),
  impactMedium: jest.fn(),
  success: jest.fn(),
  warning: jest.fn(),
};

async function show({ marked = false, onAccent = false, onPhoto = true } = {}) {
  const onMore = jest.fn();
  await render(
    <TokensProvider tokens={tokens} colorScheme="light">
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <HapticsProvider haptics={haptics}>
          <FeedGround photo={onPhoto ? { source: 7, brightest: 0.85 } : undefined}>
            <OnAccentProvider value={onAccent}>
              <CornerActions
                dislike={
                  <DislikeButton hiddenTitle={marked ? 'ray' : undefined} onPress={jest.fn()} />
                }
                favorite={
                  <FavoriteButton inFavorites={marked} onToggle={() => Promise.resolve(true)} />
                }
                collection={<CollectionButton filed={marked} onPress={jest.fn()} />}
                onMore={onMore}
              />
            </OnAccentProvider>
          </FeedGround>
        </HapticsProvider>
      </EditionProvider>
    </TokensProvider>,
  );
  return onMore;
}

const styleOf = (name: string) =>
  StyleSheet.flatten(screen.getByRole('button', { name }).props['style'] as object) as Record<
    string,
    unknown
  >;

/** The fill of an action's icon: what is drawn in the outline. */
const fillOf = (name: string) =>
  screen
    .getByRole('button', { name })
    .queryAll((node) => node.type === 'RNSVGPath')
    .map((node) => (node.props['fill'] as { payload?: number } | null)?.payload)[0];

/** A `#RRGGBB` colour as react-native-svg hands it to the native side. */
const argb = (color: string) => parseInt(`FF${color.slice(1)}`, 16);

it('draws the actions over a Feed Background as bare icons, each a full touch target', async () => {
  const onMore = await show();
  for (const name of ['Dislike', 'Add', 'To a Collection', 'More']) {
    const style = styleOf(name);
    expect(style).not.toHaveProperty('backgroundColor');
    expect(style).not.toHaveProperty('borderWidth');
    expect(style['width']).toBeGreaterThanOrEqual(minTouchTarget);
    expect(style['height']).toBeGreaterThanOrEqual(minTouchTarget);
    expect(screen.getByRole('button', { name })).not.toBeSelected();
  }
  await fireEvent.press(screen.getByRole('button', { name: 'More' }));
  expect(onMore).toHaveBeenCalledTimes(1);
});

it('fills the icon of a marked action over a Feed Background, with no tile under it', async () => {
  await show({ marked: true });
  for (const [name, fill] of [
    ['Show ray', dark.heart],
    ['Remove', dark.heart],
    ['To a Collection', dark.ink],
  ] as const) {
    expect(screen.getByRole('button', { name })).toBeSelected();
    expect(styleOf(name)).not.toHaveProperty('backgroundColor');
    expect(fillOf(name)).toBe(argb(fill));
  }
});

it.each([
  ['with no photo', { onPhoto: false }],
  ['on the red card of the closed Word of the Day over a photo', { onAccent: true }],
])('keeps the tiles %s', async (_, where) => {
  await show(where);
  expect(styleOf('More')).toMatchObject({ width: cornerTile.side, borderWidth: cornerTile.border });
});
