import { useLayoutEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { minTouchTarget, segmentedDrawing, space, typeStyle, roleTextSize } from '../tokens';
import { useTokens } from '../providers/TokensProvider';

/** The slack above and below a segment up to the smallest tap area. */
const HIT_SLOP = {
  top: (minTouchTarget - segmentedDrawing.segmentHeight) / 2,
  bottom: (minTouchTarget - segmentedDrawing.segmentHeight) / 2,
};

export interface Segment<Value extends string> {
  value: Value;
  label: string;
  testID?: string;
}

/**
 * Picks one of a few values (Theme, font size): a sunken track with the
 * selected segment filled in ink. A press on the segment shown selected asks
 * nothing.
 */
export function SegmentedControl<Value extends string>({
  segments,
  selected,
  onSelect,
  accessibilityLabel,
}: {
  segments: readonly Segment<Value>[];
  selected: Value;
  onSelect: (value: Value) => void;
  accessibilityLabel: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  // The segment shown selected, as of the last frame drawn. A Pressable takes its new press
  // handler only after the frame, so while the JS thread is busy a quick tap runs a handler
  // of an earlier render and its `selected`: it would ask for the segment already shown, or
  // drop the tap on one that looked selected then (owner check 1.12).
  const shown = useRef(selected);
  useLayoutEffect(() => {
    shown.current = selected;
  });
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      {...voice}
      style={[styles.track, { backgroundColor: colors.surfaceSunken }]}
    >
      {segments.map(({ value, label, testID }) => {
        const isSelected = value === selected;
        return (
          <Pressable
            key={value}
            testID={testID}
            accessibilityRole="button"
            // VoiceOver says what is chosen, e.g. "Тема: Темна".
            accessibilityLabel={`${accessibilityLabel}: ${label}`}
            accessibilityState={{ selected: isSelected }}
            {...voice}
            hitSlop={HIT_SLOP}
            onPress={() => {
              if (value !== shown.current) onSelect(value);
            }}
            style={[styles.segment, isSelected && { backgroundColor: colors.ink }]}
          >
            {/* A label too long for the track shrinks rather than breaking onto a second line; a
                Word Font, wider than the Edition's own, further, for the widget sizes on the iPhone SE. */}
            <Text
              {...roleTextSize('segment')}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={typeof tokens.fontFamilies.ui === 'object' ? 0.7 : 0.8}
              style={[
                typeStyle('segment', tokens),
                { color: isSelected ? colors.background : colors.ink },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    gap: segmentedDrawing.gap,
    padding: segmentedDrawing.padding,
    borderRadius: segmentedDrawing.radius,
  },
  // Each segment is its label and an equal share of the room left, so a long label
  // («Екран блокування») takes the room it needs and keeps to one line (check 15.11).
  segment: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    paddingHorizontal: space[2],
    minHeight: segmentedDrawing.segmentHeight,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: segmentedDrawing.segmentRadius,
  },
});
