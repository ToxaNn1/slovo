import { BadgeStamp, EditionProvider, ReduceMotionProvider } from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { Text, View } from 'react-native';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';
import { testStrings } from '../test-strings';

/** The stamp, with «Менше руху» on or off. */
async function draw(reduceMotion: boolean, onClose: () => void) {
  await render(
    <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
      <ReduceMotionProvider reduceMotion={reduceMotion}>
        <BadgeStamp
          shape="hexagon"
          symbol="7"
          name="A week"
          kicker="BADGE"
          line="A new Badge, yours for good."
          ribbon="YOURS NOW"
          doneLabel="DONE"
          mascot={() => <Text testID="mascot">mascot</Text>}
          onClose={onClose}
        />
      </ReduceMotionProvider>
    </EditionProvider>,
  );
}

describe('BadgeStamp', () => {
  it.each([false, true])(
    'stamps the Badge under the kicker with its name, the line, the Mascot and the ribbon (Reduce Motion %s)',
    async (reduceMotion) => {
      await draw(reduceMotion, () => undefined);
      expect(screen.getByText('BADGE')).toBeOnTheScreen();
      expect(screen.getByTestId('badge-stamp-mark-symbol')).toHaveTextContent('7');
      expect(screen.getByRole('header', { name: 'A week' })).toBeOnTheScreen();
      expect(screen.getByText('A new Badge, yours for good.')).toBeOnTheScreen();
      expect(screen.getByTestId('mascot')).toBeOnTheScreen();
      expect(screen.getByText('YOURS NOW')).toBeOnTheScreen();
    },
  );

  it('strikes with a dotted ink ring and a shake, then the ribbon flies in', async () => {
    await draw(false, () => undefined);
    expect(screen.getByTestId('badge-stamp-ring')).toBeOnTheScreen();
    expect(screen.getByTestId('badge-stamp-shake')).toBeOnTheScreen();
    expect(screen.getByTestId('badge-stamp-ribbon-flight')).toHaveTextContent('YOURS NOW');
  });

  it('under Reduce Motion only fades in: no ring, no shake, no ribbon flight', async () => {
    await draw(true, () => undefined);
    expect(screen.queryByTestId('badge-stamp-ring')).toBeNull();
    expect(screen.queryByTestId('badge-stamp-shake')).toBeNull();
    expect(screen.queryByTestId('badge-stamp-ribbon-flight')).toBeNull();
    expect(screen.getByText('YOURS NOW')).toBeOnTheScreen();
  });

  it('draws the mark in its family’s shape', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <BadgeStamp
          shape="checker"
          symbol="7"
          name="A week"
          line="A new Badge, yours for good."
          doneLabel="DONE"
          onClose={() => undefined}
        />
      </EditionProvider>,
    );
    expect(screen.getByTestId('badge-stamp-mark-checker')).toBeOnTheScreen();
  });

  it('stamps with no kicker, Mascot or ribbon when they are left out', async () => {
    await render(
      <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
        <BadgeStamp
          shape="hexagon"
          symbol="7"
          name="A week"
          line="A new Badge, yours for good."
          doneLabel="DONE"
          onClose={() => undefined}
        />
      </EditionProvider>,
    );
    expect(screen.getByRole('header', { name: 'A week' })).toBeOnTheScreen();
    expect(screen.getByText('A new Badge, yours for good.')).toBeOnTheScreen();
    expect(screen.queryByText('BADGE')).toBeNull();
    expect(screen.queryByText('YOURS NOW')).toBeNull();
    expect(screen.getByTestId('badge-stamp-done')).toBeOnTheScreen();
  });

  it('closes on its done button, which comes in after the ribbon', async () => {
    const onClose = jest.fn();
    await draw(false, onClose);
    await fireEvent.press(screen.getByTestId('badge-stamp-done'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/** The smallest phone: iPhone SE (3rd generation). */
const small: Metrics = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 20, left: 0, right: 0, bottom: 0 },
};

// App pass 08.12: on iPhone SE the stamp's «ЗАБРАТИ» stood below the screen's foot.
describe('BadgeStamp on a phone shorter than the board', () => {
  async function drawSmall() {
    await render(
      <SafeAreaProvider initialMetrics={small}>
        <EditionProvider edition={{ locale: 'en' }} strings={testStrings({})}>
          <BadgeStamp
            shape="hexagon"
            symbol="7"
            name="A week"
            kicker="BADGE"
            line="A new Badge, yours for good."
            ribbon="YOURS NOW"
            doneLabel="DONE"
            mascot={(width) => <View testID="figure" style={{ width }} />}
            onClose={() => undefined}
          />
        </EditionProvider>
      </SafeAreaProvider>,
    );
  }

  it('pins its ribbon and button under the content, which scrolls, so the button is never pushed off', async () => {
    await drawSmall();
    const content = screen.getByTestId('badge-stamp-content');
    expect(within(content).getByRole('header', { name: 'A week' })).toBeOnTheScreen();
    expect(within(content).getByTestId('figure')).toBeOnTheScreen();
    expect(within(content).queryByTestId('badge-stamp-done')).toBeNull();
    expect(within(content).queryByText('YOURS NOW')).toBeNull();
    expect(
      within(screen.getByTestId('badge-stamp')).getByTestId('badge-stamp-done'),
    ).toBeOnTheScreen();
  });

  it('draws its gaps, mark and Mascot smaller by the ratio of the heights', async () => {
    await drawSmall();
    const fit = 667 / 844;
    expect(screen.getByTestId('badge-stamp')).toHaveStyle({
      paddingTop: Math.round(90 * fit),
      paddingBottom: Math.round(40 * fit),
    });
    expect(screen.getByTestId('figure')).toHaveStyle({ width: Math.round(130 * fit) });
  });
});
