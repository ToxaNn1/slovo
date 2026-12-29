import type { BadgeFamily } from '@slovo/contracts';
import { BadgeShelf, EditionProvider, NextBadgeCard, type BadgeGridItem } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { testStrings } from '../test-strings';

const families: readonly BadgeFamily[] = [
  { id: 'streak', name: 'Streak', description: 'Days in a row.', shape: 'hexagon', tone: 'red' },
];

const badge = (id: string, current = 0) => ({
  id,
  name: `Name of ${id}`,
  family: 'streak',
  symbol: '3',
  earned: false as const,
  progress: { current, target: 8 },
});

const renderIn = (element: ReactElement) =>
  render(
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      {element}
    </EditionProvider>,
  );

describe('BadgeShelf', () => {
  it('shows each Badge with its note under a heading with the count, and hands over the one tapped', async () => {
    const onPress = jest.fn<(badge: BadgeGridItem) => void>();
    const badges = ['a', 'b', 'c', 'd'].map((id) => badge(id));
    await renderIn(
      <BadgeShelf
        testID="shelf"
        heading="Earned"
        count="4 of 21"
        badges={badges}
        families={families}
        noteOf={({ id }) => (id === 'd' ? undefined : `Note of ${id}`)}
        onPress={onPress}
      />,
    );

    expect(screen.getByRole('header', { name: 'Earned' })).toBeOnTheScreen();
    expect(screen.getByTestId('shelf-count')).toHaveTextContent('4 of 21');
    expect(screen.getAllByRole('button')).toHaveLength(4);
    expect(screen.getByTestId('badge-b-note')).toHaveTextContent('Note of b');
    expect(screen.queryByTestId('badge-d-note')).toBeNull();
    const second = screen.getByRole('button', { name: 'Name of b' });
    expect(second).toHaveProp('accessibilityValue', { text: 'Note of b' });

    await fireEvent.press(second);
    expect(onPress.mock.calls.map(([tapped]) => tapped.id)).toEqual(['b']);
  });
});

describe('NextBadgeCard', () => {
  it('fills its bar as far as the Badge has come and counts it', async () => {
    await renderIn(
      <NextBadgeCard
        badge={badge('next', 2)}
        families={families}
        label="Next"
        note="2 of 8 days"
        onPress={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Next, Name of next, 2 of 8 days' }),
    ).toBeOnTheScreen();
    const [filled, rest] = screen.getByTestId('profile-next-badge-bar').children;
    expect(filled).toHaveStyle({ flex: 0.25 });
    expect(rest).toHaveStyle({ flex: 0.75 });
  });

  it('draws no bar without a count', async () => {
    await renderIn(
      <NextBadgeCard
        badge={badge('next', 2)}
        families={families}
        label="Next"
        note={undefined}
        onPress={jest.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Next, Name of next' })).toBeOnTheScreen();
    expect(screen.queryByTestId('profile-next-badge-bar')).toBeNull();
  });
});
