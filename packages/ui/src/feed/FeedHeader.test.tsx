import { EditionProvider, FeedGround, FeedHeader, StatsPill } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { testStrings } from '../test-strings';
import { coreTokens } from '../tokens';

const strings = testStrings({
  stats: {
    pillLabel: { one: 'Stats: {count} day', other: 'Stats: {count} days' },
    pillLabelWithoutStreak: 'Stats',
  },
  dashboard: { open: 'SLOVO, home' },
});

async function renderHeader({
  hideStreak = false,
  onLogo,
}: {
  hideStreak?: boolean;
  onLogo?: { label: string; onPress: () => void };
} = {}) {
  const onPress = jest.fn();
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={strings}>
      <FeedHeader
        wordmark="SLOVO"
        today="Mon, 2 November"
        streak={<StatsPill streak={12} hideStreak={hideStreak} onPress={onPress} />}
        onLogo={onLogo}
      />
    </EditionProvider>,
  );
  return onPress;
}

describe('FeedHeader', () => {
  it('drops the date and the ground of the Streak over a Feed Background, not what they answer', async () => {
    const onPress = jest.fn();
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={strings}>
        <FeedGround photo={{ source: 7, brightest: 0.85 }}>
          <FeedHeader
            wordmark="SLOVO"
            today="Mon, 2 November"
            streak={
              <StatsPill
                streak={12}
                goal={{ seen: 3, goal: 10, met: false, label: 'Today: 3 of 10' }}
                onPress={onPress}
              />
            }
          />
        </FeedGround>
      </EditionProvider>,
    );
    expect(screen.getByRole('header', { name: 'SLOVO' })).toBeTruthy();
    expect(screen.queryByText('Mon, 2 November')).toBeNull();
    expect(screen.queryByTestId('stats-pill-streak-ground')).toBeNull();
    expect(screen.queryByTestId('stats-pill-goal-ground')).toBeNull();
    const { ink } = coreTokens.colors.dark;
    expect(screen.getByText('12')).toHaveStyle({ color: ink });
    expect(screen.getByText('3/10')).toHaveStyle({ color: ink });

    await fireEvent.press(screen.getByRole('button', { name: 'Stats: 12 days. Today: 3 of 10' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('heads the Feed with the wordmark, today and the Streak pill', async () => {
    await renderHeader();
    expect(screen.getByRole('header', { name: 'SLOVO' })).toBeTruthy();
    expect(screen.getByText('Mon, 2 November')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Stats: 12 days' })).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
  });

  it('opens the stats from the Streak pill', async () => {
    const onPress = await renderHeader();
    await fireEvent.press(screen.getByRole('button', { name: 'Stats: 12 days' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('keeps the pill without the number while the reader hides the Streak', async () => {
    await renderHeader({ hideStreak: true });
    expect(screen.getByRole('button', { name: 'Stats' })).toBeTruthy();
    expect(screen.queryByText('12')).toBeNull();
  });

  it('opens the Dashboard from the wordmark when it is given a way there', async () => {
    const onPress = jest.fn();
    await renderHeader({ onLogo: { label: 'SLOVO, home', onPress } });
    await fireEvent.press(screen.getByRole('button', { name: 'SLOVO, home' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('keeps the wordmark a header beside the button that opens the Dashboard', async () => {
    await renderHeader({ onLogo: { label: 'SLOVO, home', onPress: jest.fn() } });
    expect(screen.getByRole('header', { name: 'SLOVO' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'SLOVO, home' })).toBeTruthy();
  });

  it('shows the mark alone, with no name written beside it', async () => {
    await renderHeader();
    expect(screen.queryByText('SLOVO')).toBeNull();
  });

  it('keeps the wordmark a plain header without a way to the Dashboard', async () => {
    await renderHeader();
    expect(screen.getByRole('header', { name: 'SLOVO' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'SLOVO, home' })).toBeNull();
  });
});
