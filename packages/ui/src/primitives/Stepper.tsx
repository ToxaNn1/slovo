import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { stepperDrawing, typeStyle, roleTextSize } from '../tokens';
import { PressedTile } from './PressedTile';

/** How soon after a tap the number asked for is sure to be kept and drawn. */
const KEPT_WITHIN_MS = 1000;

/**
 * Asks for the value a step away. Taps faster than the kept value comes back
 * count from the number asked for last, so none is lost.
 */
function useSteps({
  value,
  min,
  max,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}): (by: number) => void {
  const asked = useRef({ value, min, max, at: -Infinity });
  return (by) => {
    const last = asked.current;
    const now = performance.now();
    const counts = last.min === min && last.max === max && now - last.at < KEPT_WITHIN_MS;
    const from = counts ? last.value : value;
    const to = Math.min(max, Math.max(min, from + by));
    asked.current = { value: to, min, max, at: now };
    if (to !== from) onChange(to);
  };
}

/**
 * A whole number from `min` to `max` on a sunken track, − on its left and +
 * on its right (board 11, 90), each a `step` away (1 unless given). − takes
 * no press at `min`, + none at `max`.
 */
export function Stepper({
  value,
  min,
  max,
  step = 1,
  onChange,
  accessibilityLabel,
  fewerLabel,
  moreLabel,
  testID,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  accessibilityLabel: string;
  /** The − tile's label, e.g. «Менше днів». */
  fewerLabel: string;
  /** The + tile's label, e.g. «Більше днів». */
  moreLabel: string;
  /** The value's text carries `${testID}-value`. */
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const glyph = [typeStyle('stepperGlyph', tokens), { color: colors.ink }];
  const press = useSteps({ value, min, max, onChange });
  const tile = (label: string, mark: string, by: number, disabled: boolean) => (
    <PressedTile
      depth="action"
      radius={stepperDrawing.tileRadius}
      accessibilityLabel={label}
      disabled={disabled}
      faceStyle={styles.tile}
      onPress={() => {
        press(by);
      }}
    >
      <Text {...roleTextSize('stepperGlyph')} style={glyph} importantForAccessibility="no">
        {mark}
      </Text>
    </PressedTile>
  );
  return (
    <View
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      {...voice}
      style={[styles.track, { backgroundColor: colors.surfaceSunken }]}
    >
      {tile(fewerLabel, '−', -step, value <= min)}
      <Text
        {...roleTextSize('stepperValue')}
        testID={testID === undefined ? undefined : `${testID}-value`}
        accessibilityLabel={`${accessibilityLabel}: ${String(value)}`}
        {...voice}
        style={[typeStyle('stepperValue', tokens), styles.value, { color: colors.ink }]}
      >
        {value}
      </Text>
      {tile(moreLabel, '+', step, value >= max)}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: stepperDrawing.padding,
    borderRadius: stepperDrawing.radius,
  },
  tile: {
    width: stepperDrawing.tile,
    height: stepperDrawing.tile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The line is as tall as the font needs to stand in its middle.
  value: { marginVertical: stepperDrawing.valueMargin },
});
