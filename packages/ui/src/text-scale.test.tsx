import { afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';
import {
  Dimensions,
  PixelRatio,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  type TextProps,
} from 'react-native';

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
    // Android's own 1.3, a 32-bit number.
    [1.2999999523162842, 1.3],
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

  describe('at a system text size of 2', () => {
    const sizeOf = (testID: string) => {
      const { style } = screen.getByTestId(testID).props as TextProps;
      return StyleSheet.flatten(style)?.fontSize;
    };

    afterEach(() => {
      jest.restoreAllMocks();
    });

    async function drawn(os: 'android' | 'ios') {
      const platform = jest.replaceProperty(Platform, 'OS', os);
      jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(2);
      await render(
        <Text
          testID="capped"
          maxFontSizeMultiplier={1.3}
          style={{ fontSize: 10, lineHeight: 20, letterSpacing: 1 }}
        >
          again <Text testID="inner">tomorrow</Text>
        </Text>,
      );
      platform.restore();
      return screen.getByTestId('capped');
    }

    it('caps the line height of a text on Android with its size, which the system does not', async () => {
      const text = await drawn('android');

      expect(StyleSheet.flatten(text.props['style'])).toMatchObject({
        fontSize: 13,
        lineHeight: 26,
        letterSpacing: 1.3,
      });
      expect(text).toHaveProp('allowFontScaling', false);
      // The text inside inherits the size already scaled, so it is not scaled again.
      expect(screen.getByTestId('inner')).toHaveProp('allowFontScaling', false);
    });

    it('keeps digits with a size of their own still inside a still text on Android', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      jest.spyOn(PixelRatio, 'getFontScale').mockReturnValue(2);
      await render(
        <>
          <Text allowFontScaling={false} style={{ fontSize: 100 }}>
            <Text testID="still-digits" style={{ fontSize: 90 }}>
              12
            </Text>
          </Text>
          <Text style={{ fontSize: 10 }}>
            <Text testID="grown-digits" style={{ fontSize: 9 }}>
              12
            </Text>
          </Text>
        </>,
      );

      expect(sizeOf('still-digits')).toBe(90);
      expect(sizeOf('grown-digits')).toBe(9 * fontScaleCap.text);
    });

    it('follows a text size changed while the app runs on Android', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      await render(
        <Text testID="running" style={{ fontSize: 10 }}>
          again
        </Text>,
      );
      const before = sizeOf('running');
      await act(() => {
        Dimensions.set({ window: { ...window, fontScale: 1.3 } });
      });

      expect(before).toBe(10 * Math.min(window.fontScale, fontScaleCap.text));
      expect(sizeOf('running')).toBe(13);
    });

    it('leaves a text to the system on iOS', async () => {
      const text = await drawn('ios');

      expect(StyleSheet.flatten(text.props['style'])).toMatchObject({
        fontSize: 10,
        lineHeight: 20,
      });
      expect(text).not.toHaveProp('allowFontScaling', false);
    });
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
