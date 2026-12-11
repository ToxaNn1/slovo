import {
  BadgeToast,
  coreTokens,
  EditionProvider,
  ReduceMotionProvider,
  TokensProvider,
} from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

/** The toast of a Badge earned during a Game. */
async function draw(scheme: 'light' | 'dark' = 'light', name = 'A week') {
  await render(
    <SafeAreaProvider initialMetrics={IPHONE_16}>
      <TokensProvider tokens={coreTokens} colorScheme={scheme}>
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <ReduceMotionProvider reduceMotion={false}>
            <BadgeToast
              shape="hexagon"
              tone="ink"
              symbol="7"
              name={name}
              line="A new Badge, yours for good."
            />
          </ReduceMotionProvider>
        </EditionProvider>
      </TokensProvider>
    </SafeAreaProvider>,
  );
}

/** An iPhone 16's window, with its top safe area under the Dynamic Island. */
const IPHONE_16 = {
  frame: { x: 0, y: 0, width: 393, height: 852 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

describe('BadgeToast', () => {
  it('holds a one-letter word of the name to the next word, so it never ends a line', async () => {
    await draw('light', 'Won a hard round');
    // As drawn, not normalized: a normalizer reads the no-break space as a space.
    const asIs = { includeHiddenElements: true, normalizer: (text: string) => text };
    expect(screen.getByText('Won a\u00a0hard round', asIs)).toBeOnTheScreen();
    expect(screen.queryByText('Won a hard round', asIs)).toBeNull();
  });

  it('shows the Badge’s mark, its name and the line, and takes no touch', async () => {
    await draw();
    // VoiceOver hears the toast once, from its announcement, so the toast itself is hidden.
    const hidden = { includeHiddenElements: true };
    expect(screen.getByTestId('badge-toast-mark-symbol', hidden)).toHaveTextContent('7');
    expect(screen.getByText('A week', hidden)).toBeOnTheScreen();
    expect(screen.getByText('A new Badge, yours for good.', hidden)).toBeOnTheScreen();
    expect(screen.getByTestId('badge-toast', hidden)).toHaveProp('pointerEvents', 'none');
  });

  // Sim bug 01.12: at the bottom the toast covered the Game's third answer.
  it('stands under the top safe area, never over the bottom where the answers are', async () => {
    await draw();
    const hidden = { includeHiddenElements: true };
    const toast = screen.getByTestId('badge-toast', hidden);
    expect(toast).toHaveStyle({ position: 'absolute', top: IPHONE_16.insets.top + 8 });
    expect(toast).not.toHaveStyle({ bottom: 96 });
  });

  it('tells VoiceOver the Badge’s name and the line', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await draw();
    expect(announce).toHaveBeenCalledWith('A week. A new Badge, yours for good.');
    announce.mockRestore();
  });

  // Decision 22: the toast is the Theme's ink with the screen's ground for its words, so it inverts in dark.
  it.each(['light', 'dark'] as const)('reads in the %s Theme', async (scheme) => {
    await draw(scheme);
    const hidden = { includeHiddenElements: true };
    const { ink, background } = coreTokens.colors[scheme];
    expect(screen.getByTestId('badge-toast', hidden)).toHaveStyle({ backgroundColor: ink });
    for (const text of ['A week', 'A new Badge, yours for good.']) {
      expect(screen.getByText(text, hidden)).toHaveStyle({ color: background });
    }
  });
});
