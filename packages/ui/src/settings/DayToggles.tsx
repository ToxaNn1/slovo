import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { minTouchTarget, roleTextSize, settingsRowDrawing, space, typeStyle } from '../tokens';

/** The size of a day's circle: seven sit in a row of the narrowest phone's card. */
const DAY = 36;

/**
 * The days of the week as seven round toggles in a row, Monday first, as the
 * Edition names them: on is filled ink, off the sunken fill. VoiceOver reads
 * each by its full name and whether it is selected.
 */
export function DayToggles({
  labels,
  names,
  on,
  onPress,
  testID,
}: {
  /** What each circle shows, e.g. «Пн». */
  labels: readonly string[];
  /** What VoiceOver reads for each, e.g. «понеділок». */
  names: readonly string[];
  /** Whether each day is on, in the order of `labels`. */
  on: readonly boolean[];
  /** Called with the index of the day tapped. */
  onPress: (index: number) => void;
  /** Each toggle carries `${testID}-${index}`. */
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View testID={testID} style={styles.row}>
      {labels.map((label, index) => {
        const selected = on[index] === true;
        return (
          <Pressable
            key={label}
            testID={testID === undefined ? undefined : `${testID}-${String(index)}`}
            accessibilityRole="button"
            accessibilityLabel={names[index] ?? label}
            accessibilityState={{ selected }}
            {...voice}
            hitSlop={(minTouchTarget - DAY) / 2}
            onPress={() => {
              onPress(index);
            }}
            style={[styles.day, { backgroundColor: selected ? colors.ink : colors.surfaceSunken }]}
          >
            {/* The circle keeps its size, so its text is capped at the largest text sizes, as a chip's. */}
            <Text
              {...roleTextSize('chipLabel')}
              numberOfLines={1}
              style={[
                typeStyle('chipLabel', tokens),
                { color: selected ? colors.background : colors.ink },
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
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: space[1],
    paddingHorizontal: settingsRowDrawing.paddingHorizontal,
    paddingVertical: settingsRowDrawing.paddingVertical,
  },
  day: {
    width: DAY,
    height: DAY,
    borderRadius: DAY / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
