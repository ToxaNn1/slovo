import { EditionProvider, GameCountdown } from '@slovo/ui';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { testStrings } from '../test-strings';

const spoken = (seconds: number) => `Starts in ${String(seconds)}`;

function Countdown({ remainingMs }: { remainingMs: number }) {
  return (
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      {/* A new reading each draw, as the round draws it. */}
      <GameCountdown
        remainingMs={remainingMs}
        spoken={(seconds) => spoken(seconds)}
        testID="countdown"
      />
    </EditionProvider>
  );
}

describe('GameCountdown', () => {
  let announce: jest.SpiedFunction<typeof AccessibilityInfo.announceForAccessibility>;
  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockReturnValue();
  });
  afterEach(() => {
    announce.mockRestore();
  });

  it('counts the whole seconds down to 1, never 0', async () => {
    const view = await render(<Countdown remainingMs={3000} />);
    expect(screen.getByTestId('countdown')).toHaveTextContent('3');

    await view.rerender(<Countdown remainingMs={1200} />);
    expect(screen.getByTestId('countdown')).toHaveTextContent('2');

    await view.rerender(<Countdown remainingMs={0} />);
    expect(screen.getByTestId('countdown')).toHaveTextContent('1');
  });

  it('reads the first number with its words, then each number once by itself', async () => {
    const view = await render(<Countdown remainingMs={3000} />);
    for (const ms of [2800, 2500, 2000, 1500, 900, 400]) {
      await view.rerender(<Countdown remainingMs={ms} />);
    }

    expect(announce.mock.calls.map(([text]) => text)).toEqual(['Starts in 3', '2', '1']);
  });
});
