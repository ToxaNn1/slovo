import { coreTokens, EditionProvider, MixCategoryCover } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { minTouchTarget } from '@slovo/ui/tokens';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ComponentProps } from 'react';
import { testStrings } from '../test-strings';
import { categoryCoverArt, coverArtOf, fallbackCoverArt } from '../categories/category-cover-art';

const { light } = coreTokens.colors;

/** The ids of the Categories of Words of the uk Edition. */
const ukCategoryIds = (
  JSON.parse(readFileSync(resolve(__dirname, '../../../../editions/uk/edition.json'), 'utf8')) as {
    categories: { id: string }[];
  }
).categories.map(({ id }) => id);

async function renderCover(overrides: Partial<ComponentProps<typeof MixCategoryCover>> = {}) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <MixCategoryCover
        testID="mix-chip-human-body"
        name="Body"
        categoryId="human-body"
        tone="tile"
        size="two"
        on
        words="Words"
        wordsLabel="Words: Body"
        onOpen={() => undefined}
        onToggle={() => undefined}
        {...overrides}
      />
    </EditionProvider>,
  );
}

/** The drawn shapes' fills that have one, as `#rrggbb`. */
function artFills(): string[] {
  return screen
    .queryAllByTestId(/-art-\d+$/, { includeHiddenElements: true })
    .map((shape) => (shape.props['fill'] as { payload?: number } | null)?.payload)
    .flatMap((argb) =>
      argb === undefined ? [] : [`#${(argb & 0xffffff).toString(16).padStart(6, '0')}`],
    );
}

function drawnShapes(): number {
  return screen.queryAllByTestId(/-art-\d+$/, { includeHiddenElements: true }).length;
}

describe('the cover art of the Categories', () => {
  it('draws every Category of Words of the uk Edition', () => {
    expect(ukCategoryIds).toHaveLength(20);
    for (const id of ukCategoryIds) {
      expect(coverArtOf(id)).not.toBe(fallbackCoverArt);
      expect(coverArtOf(id).length).toBeGreaterThan(0);
    }
  });

  it('gives a Category without art the blank card, never another Category’s picture', () => {
    const art = coverArtOf('a-new-category');

    expect(art).toBe(fallbackCoverArt);
    expect(Object.values(categoryCoverArt)).not.toContain(art);
  });

  it('gives every Category its own picture', () => {
    const pictures = ukCategoryIds.map((id) => JSON.stringify(coverArtOf(id)));

    expect(new Set(pictures).size).toBe(ukCategoryIds.length);
  });
});

describe('MixCategoryCover', () => {
  it('draws the Category’s art in its inks while it is in the Mix', async () => {
    await renderCover();

    expect(artFills()).toEqual(
      expect.arrayContaining(
        [light.background, light.accent, light.ink].map((hex) => hex.toLowerCase()),
      ),
    );
  });

  it('turns the art grey while the Category is out of the Mix', async () => {
    await renderCover({ on: false });

    const fills = artFills();
    expect(fills.length).toBeGreaterThan(0);
    for (const fill of fills) expect(fill).toMatch(/^#([0-9a-f]{2})\1\1$/);
  });

  it('draws the blank card for a Category without art, and both its parts still work', async () => {
    const onOpen = jest.fn();
    const onToggle = jest.fn();
    await renderCover({ categoryId: 'a-new-category', name: 'New', onOpen, onToggle });

    expect(drawnShapes()).toBe(2);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'New' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Words: Body' }));
    expect([onOpen.mock.calls.length, onToggle.mock.calls.length]).toEqual([1, 1]);
  });

  it('says whether the Category is in the Mix', async () => {
    await renderCover({ on: false });

    expect(screen.getByRole('checkbox', { name: 'Body' })).not.toBeChecked();
  });

  it('turns the Category on or off by a tap on its picture or its name, and never opens it', async () => {
    const onOpen = jest.fn();
    const onToggle = jest.fn();
    await renderCover({ onOpen, onToggle });

    const face = screen.getByRole('checkbox', { name: 'Body' });
    expect(face).toBeChecked();
    await fireEvent.press(within(face).getByTestId('mix-chip-human-body-check'));
    await fireEvent.press(within(face).getByText('Body'));

    expect(onToggle).toHaveBeenCalledTimes(2);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('opens the Category’s Words by its strip, and never turns it on or off', async () => {
    const onOpen = jest.fn();
    const onToggle = jest.fn();
    await renderCover({ onOpen, onToggle });

    const strip = screen.getByRole('button', { name: 'Words: Body' });
    await fireEvent.press(within(strip).getByText('Words'));

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('gives the strip a full touch target and VoiceOver a stop of its own, outside the checkbox', async () => {
    await renderCover();

    expect(screen.getByRole('button', { name: 'Words: Body' })).toHaveStyle({
      minHeight: minTouchTarget,
    });
    expect(within(screen.getByRole('checkbox', { name: 'Body' })).queryByRole('button')).toBeNull();
  });
});
