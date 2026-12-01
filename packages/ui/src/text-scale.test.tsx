import { afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { Dimensions, Text, TextInput } from 'react-native';

import { capTextScaling, textScale, useTextScale } from './text-scale';
import { fontScaleCap } from './tokens';

const window = Dimensions.get('window');

/** The largest accessibility text size of an iPhone SE. */
const LARGEST_SE = 3.571;

beforeAll(() => {
  // As the app does at start (apps/mobile/src/shell/text-scale-cap.ts).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  capTextScaling(require('react-native') as typeof import('react-native'));
});

afterEach(() => {
  Dimensions.set({ window });
});

function ScaleProbe() {
  return <Text testID="scale">{useTextScale()}</Text>;
}

describe('text scale', () => {
  it.each([
    [1, 1],
    [1.3, 1.3],
    [fontScaleCap.text, fontScaleCap.text],
    [2, fontScaleCap.text],
    [LARGEST_SE, fontScaleCap.text],
  ])('draws text at an OS text size of %s at %s', async (fontScale, drawn) => {
    expect(textScale(fontScale)).toBe(drawn);

    Dimensions.set({ window: { ...window, fontScale } });
    await render(<ScaleProbe />);
    expect(screen.getByTestId('scale')).toHaveTextContent(String(drawn));
  });

  it('grows a Text or a TextInput without a cap of its own at most 1.5 times', async () => {
    await render(
      <>
        <Text testID="text">again tomorrow</Text>
        <TextInput testID="input" placeholder="What is your name?" />
      </>,
    );

    expect(screen.getByTestId('text')).toHaveProp('maxFontSizeMultiplier', fontScaleCap.text);
    expect(screen.getByTestId('input')).toHaveProp('maxFontSizeMultiplier', fontScaleCap.text);
  });

  it('keeps a smaller cap a text names itself', async () => {
    await render(
      <>
        <Text testID="number" maxFontSizeMultiplier={fontScaleCap.number}>
          12
        </Text>
        <Text testID="fixed" maxFontSizeMultiplier={fontScaleCap.fixed}>
          A
        </Text>
      </>,
    );

    expect(screen.getByTestId('number')).toHaveProp('maxFontSizeMultiplier', fontScaleCap.number);
    expect(screen.getByTestId('fixed')).toHaveProp('maxFontSizeMultiplier', fontScaleCap.fixed);
  });

  it('keeps TextInput’s statics for the libraries that read them', () => {
    expect(typeof TextInput.State.currentlyFocusedInput).toBe('function');
  });
});
