import {
  EditionProvider,
  VocabularySizeCard,
  VocabularySizeList,
  VocabularySizeResult,
  VocabularySizeUnclear,
} from '@slovo/ui';
import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { testStrings } from '../test-strings';

const strings = testStrings({});

const inEdition = (children: ReactNode) => (
  <EditionProvider edition={{ locale: 'en' }} strings={strings} mixPlace="tab">
    {children}
  </EditionProvider>
);

const items = [
  { key: '1.1', text: 'first' },
  { key: '1.2', text: 'made-up' },
];

/** The list as its screen holds it: the tapped words in its state. */
function List({ onNext }: { onNext: (tapped: readonly string[]) => void }) {
  const [tapped, setTapped] = useState<ReadonlySet<string>>(new Set());
  return (
    <VocabularySizeList
      testID="list"
      items={items}
      tapped={tapped}
      onToggle={(key) => {
        setTapped((was) => {
          const next = new Set(was);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        });
      }}
      place={2}
      total={4}
      progress="List 2/4"
      progressLabel="List 2 of 4"
      title="Tap the words you know"
      hint="Not sure? Don’t tap."
      next="Next"
      close="Close the test"
      onClose={() => undefined}
      onNext={() => {
        onNext([...tapped]);
      }}
      bottomInset={0}
    />
  );
}

describe('the Vocabulary Size Test', () => {
  it('turns a tapped word on, and off at a second tap', async () => {
    const onNext = jest.fn<(tapped: readonly string[]) => void>();
    await render(inEdition(<List onNext={onNext} />));

    await fireEvent.press(screen.getByRole('button', { name: 'first' }));
    await fireEvent.press(screen.getByRole('button', { name: 'made-up' }));
    await fireEvent.press(screen.getByRole('button', { name: 'made-up' }));
    await fireEvent.press(screen.getByText('Next'));

    expect(screen.getByRole('button', { name: 'first' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'made-up' })).not.toBeSelected();
    expect(onNext).toHaveBeenCalledWith(['1.1']);
    expect(screen.getByLabelText('List 2 of 4')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Close the test' })).toBeOnTheScreen();
  });

  it('reads the hub card as one button, with the last result once there is one', async () => {
    const onPress = jest.fn();
    await render(
      inEdition(
        <VocabularySizeCard
          testID="card"
          title="How many words?"
          line="Two minutes."
          action="Check again"
          last="Last time about 7,000 words"
          onPress={onPress}
        />,
      ),
    );

    await fireEvent.press(
      screen.getByRole('button', {
        name: 'How many words? Last time about 7,000 words. Check again',
      }),
    );

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Two minutes.')).toBeNull();
  });

  it('shows no change line and no share button when there are none', async () => {
    await render(
      inEdition(
        <VocabularySizeResult
          testID="result"
          lead="You know about"
          estimate="7,000"
          of="of 18 thousand words"
          share={0.4}
          change={undefined}
          rarity="Rarity now 1–3"
          shareLabel="Share"
          done="Done"
          onShare={undefined}
          onDone={() => undefined}
          bottomInset={0}
        />,
      ),
    );

    expect(screen.getByLabelText('You know about 7,000 of 18 thousand words')).toBeOnTheScreen();
    expect(screen.queryByTestId('result-change')).toBeNull();
    expect(screen.queryByText('Share')).toBeNull();
  });

  it('offers the test again when there is nothing to tell', async () => {
    const onAgain = jest.fn();
    const onDone = jest.fn();
    await render(
      inEdition(
        <VocabularySizeUnclear
          testID="unclear"
          title="Could not count"
          line="Tap only words you know."
          again="Try again"
          done="Done"
          onAgain={onAgain}
          onDone={onDone}
          bottomInset={0}
        />,
      ),
    );

    expect(screen.getByRole('header', { name: 'Could not count' })).toBeOnTheScreen();
    await act(async () => {
      await new Promise((done) => setTimeout(done, 450));
    });
    await fireEvent.press(screen.getByText('Try again'));
    expect(onAgain).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Done'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
