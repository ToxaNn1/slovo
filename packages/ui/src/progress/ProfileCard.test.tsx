import { coreTokens, EditionProvider, ProfileCard } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { testStrings } from '../test-strings';

const { accent } = coreTokens.colors.light;

const streak = {
  days: 12,
  words: 'days running',
  best: 21,
  bestWord: 'Best',
  bestLabel: 'best 21 days',
};

const whole: ComponentProps<typeof ProfileCard> = {
  level: {
    chip: 'Level 7 · Reader',
    fraction: 0.79,
    left: { text: 'Another 320 XP to level 8', xp: '320 XP' },
  },
  share: { label: 'Share the level', onPress: jest.fn() },
  reader: {
    name: 'Olena',
    invitation: 'Add a name',
    accessibilityLabel: 'Name: Olena',
    onPress: jest.fn(),
  },
  streak,
};

const renderCard = (over: Partial<ComponentProps<typeof ProfileCard>> = {}) =>
  render(
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <ProfileCard {...whole} {...over} />
    </EditionProvider>,
  );

/** The size the giant Streak is drawn at. */
function sizeOfStreak(): number {
  const style: unknown = StyleSheet.flatten(screen.getByTestId('profile-streak').props['style']);
  return Number(
    typeof style === 'object' && style !== null ? Reflect.get(style, 'fontSize') : undefined,
  );
}

describe('ProfileCard', () => {
  it('shows the Level, the name and the Streaks, with a segment filled for each tenth done', async () => {
    await renderCard();

    expect(screen.getByTestId('profile-level')).toHaveTextContent('Level 7 · Reader');
    expect(screen.getByTestId('profile-name')).toHaveTextContent('Olena');
    expect(screen.getByTestId('profile-level-left')).toHaveTextContent('Another 320 XP to level 8');
    expect(screen.getByTestId('profile-streak')).toHaveAccessibleName('12 days running');
    expect(screen.getByTestId('profile-best-streak')).toHaveAccessibleName('best 21 days');
    const segments = screen.getByTestId('profile-level-bar').children;
    expect(segments).toHaveLength(10);
    const filled = segments.map((segment) => {
      const style: unknown =
        typeof segment === 'string' ? undefined : StyleSheet.flatten(segment.props['style']);
      return (
        typeof style === 'object' &&
        style !== null &&
        Reflect.get(style, 'backgroundColor') === accent
      );
    });
    expect(filled).toEqual([...Array<boolean>(7).fill(true), false, false, false]);
  });

  it('answers a tap on the name and on the share button', async () => {
    const [onName, onShare] = [jest.fn(), jest.fn()];
    await renderCard({
      reader: { name: 'Olena', invitation: '', accessibilityLabel: 'Name: Olena', onPress: onName },
      share: { label: 'Share the level', onPress: onShare },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Name: Olena' }));
    expect(onName).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Share the level' }));
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it('sets a Streak of three digits smaller, so the words beside it stay readable', async () => {
    await renderCard();
    const short = sizeOfStreak();
    await screen.unmount();

    await renderCard({ streak: { ...streak, days: 365 } });

    expect(sizeOfStreak()).toBeLessThan(short);
    // Words beside it stand on two lines; under a Streak of four digits they take one.
    const words = () => screen.getByTestId('profile-streak-words', { includeHiddenElements: true });
    const raw = { normalizer: (text: string) => text };
    expect(words()).toHaveTextContent('days\nrunning', raw);
    await screen.unmount();

    await renderCard({ streak: { ...streak, days: 1000 } });
    expect(words()).toHaveTextContent('days running', raw);
  });

  it('puts the words of a two-digit Streak under it on a narrow phone, where they would shrink beside it', async () => {
    const window = Dimensions.get('window');
    const words = () => screen.getByTestId('profile-streak-words', { includeHiddenElements: true });
    const raw = { normalizer: (text: string) => text };
    Dimensions.set({ window: { ...window, width: 375, fontScale: 1 } });
    try {
      await renderCard({ streak: { ...streak, days: 9 } });
      expect(words()).toHaveTextContent('days\nrunning', raw);
      await screen.unmount();

      await renderCard({ streak: { ...streak, days: 12 } });
      expect(words()).toHaveTextContent('days running', raw);
    } finally {
      Dimensions.set({ window });
    }
  });

  it('puts the words of any Streak under it on a narrow phone with large text', async () => {
    const window = Dimensions.get('window');
    Dimensions.set({ window: { ...window, width: 320, fontScale: 2 } });
    try {
      await renderCard({ streak: { ...streak, days: 0 } });
      expect(
        screen.getByTestId('profile-streak-words', { includeHiddenElements: true }),
      ).toHaveTextContent('days running', { normalizer: (text: string) => text });
    } finally {
      Dimensions.set({ window });
    }
  });

  it('draws only the parts it is given, and no card with none', async () => {
    await renderCard({ level: undefined, share: undefined, reader: undefined });
    expect(screen.getByTestId('profile-streak')).toBeOnTheScreen();
    expect(screen.queryByTestId('profile-level-bar')).toBeNull();
    expect(screen.queryByTestId('profile-reader-name')).toBeNull();
    await screen.unmount();

    await renderCard({ level: undefined, share: undefined, reader: undefined, streak: undefined });
    expect(screen.queryByTestId('profile-card')).toBeNull();
  });
});
