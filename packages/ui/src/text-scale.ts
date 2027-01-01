import {
  createContext,
  createElement,
  use,
  useSyncExternalStore,
  type ComponentProps,
} from 'react';
import { Dimensions, PixelRatio, Platform, StyleSheet, useWindowDimensions } from 'react-native';

import { fontScaleCap } from './tokens/type-role';

/**
 * The scale text is drawn at for the OS text size `fontScale`: the system's,
 * taken only up to `fontScaleCap.text`, the largest size short of the
 * accessibility ones, so no word breaks in the middle on any phone. Android
 * gives 1.3 as 1.2999999, under the thresholds it stands for: to a hundredth.
 */
export function textScale(fontScale: number): number {
  return Math.min(Math.round(fontScale * 100) / 100, fontScaleCap.text);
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

type TextStyleProp = ComponentProps<TextComponents['Text']>['style'];

/** Whether the text around keeps its size at every OS text size, as a text inside it then does too. */
const InStillText = createContext(false);

/** Android's text size can change while the app runs; on iOS the system scales the text itself. */
function onFontScale(changed: () => void): () => void {
  if (Platform.OS !== 'android') return () => undefined;
  const listener = Dimensions.addEventListener('change', changed);
  return () => {
    listener.remove();
  };
}

const fontScaleNow = () => PixelRatio.getFontScale();

/**
 * The style of an Android text with its scale already in it, `undefined` where the system's own
 * scaling is right. React Native 0.88 caps a text's size on Android but not its line height
 * (`TextAttributeProps.lineHeight`), so at a large text size the lines of a capped text stood far
 * apart and ran out of their card. Every `Text` is scaled here then, and none by the system: a text
 * inside another inherits a size already scaled. A `TextInput` stays the system's:
 * its lines keep their distance at 2.0.
 */
function androidScaled(
  style: TextStyleProp,
  cap: number,
  fontScale: number,
): TextStyleProp | undefined {
  if (Platform.OS !== 'android') return undefined;
  if (fontScale === 1) return undefined;
  const scale = cap >= 1 ? Math.min(fontScale, cap) : fontScale;
  const { fontSize, lineHeight, letterSpacing } = StyleSheet.flatten(style) ?? {};
  return [
    style,
    typeof fontSize === 'number' && { fontSize: fontSize * scale },
    typeof lineHeight === 'number' && { lineHeight: lineHeight * scale },
    typeof letterSpacing === 'number' && { letterSpacing: letterSpacing * scale },
  ];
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
    const fontScale = useSyncExternalStore(onFontScale, fontScaleNow);
    const still = use(InStillText) || props.allowFontScaling === false;
    const scaled = still ? undefined : androidScaled(props.style, maxFontSizeMultiplier, fontScale);
    const text = createElement(Text, {
      maxFontSizeMultiplier,
      ...props,
      ...(scaled !== undefined && { style: scaled, allowFontScaling: false }),
    });
    // React Native drops `allowFontScaling` of a text inside another: this one tells it instead.
    return props.allowFontScaling === false && Platform.OS === 'android'
      ? createElement(InStillText, { value: true }, text)
      : text;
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
