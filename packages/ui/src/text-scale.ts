import { createElement, type ComponentProps } from 'react';
import { useWindowDimensions } from 'react-native';

import { fontScaleCap } from './tokens/type-role';

/**
 * The scale text is drawn at for the OS text size `fontScale`: the system's,
 * taken only up to `fontScaleCap.text`, the largest size short of the
 * accessibility ones, so no word breaks in the middle on any phone.
 */
export function textScale(fontScale: number): number {
  return Math.min(fontScale, fontScaleCap.text);
}

/** The scale text is drawn at now: what a layout that follows the text size reads. */
export function useTextScale(): number {
  return textScale(useWindowDimensions().fontScale);
}

/** The part of the `react-native` module whose text components take the cap. */
interface TextComponents {
  Text: typeof import('react-native').Text;
  TextInput: typeof import('react-native').TextInput;
}

/**
 * Makes every `Text` and `TextInput` of the app grow with the OS text size at
 * most up to `fontScaleCap.text`, unless it names its own
 * `maxFontSizeMultiplier`. React 19 reads no `defaultProps` of a function
 * component, so the module's two components are replaced by ones that give the
 * cap: run once at app start, before any screen or animated text is built.
 */
export function capTextScaling(reactNative: TextComponents): void {
  const { Text, TextInput } = reactNative;

  function CappedText({
    maxFontSizeMultiplier = fontScaleCap.text,
    ...props
  }: ComponentProps<typeof Text>) {
    return createElement(Text, { maxFontSizeMultiplier, ...props });
  }
  CappedText.displayName = 'Text';

  function CappedTextInput({
    maxFontSizeMultiplier = fontScaleCap.text,
    ...props
  }: ComponentProps<typeof TextInput>) {
    return createElement(TextInput, { maxFontSizeMultiplier, ...props });
  }
  CappedTextInput.displayName = 'TextInput';

  Object.defineProperty(reactNative, 'Text', { value: CappedText, configurable: true });
  // `TextInput.State` and the other statics stay reachable for the libraries that use them.
  Object.defineProperty(reactNative, 'TextInput', {
    value: Object.assign(CappedTextInput, TextInput),
    configurable: true,
  });
}
