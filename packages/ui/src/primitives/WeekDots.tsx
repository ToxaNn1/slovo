import { StyleSheet, View } from 'react-native';

/** The days of a week, one dot each. */
const DAYS = 7;

/**
 * The days of a week that met their Daily Goal as seven dots, the met ones
 * filled and the rest as rings, so a week with none reads as an empty week
 * rather than a «0» (owner, 07.12). The row is `height` tall, the number's
 * line beside it; a dot is at most `size` across and shrinks on a narrow tile.
 */
export function WeekDots({
  days,
  color,
  size,
  height,
}: {
  days: number;
  color: string;
  size: number;
  height: number;
}) {
  return (
    <View style={[styles.row, { height, gap: size / 3 }]}>
      {Array.from({ length: DAYS }, (_, day) => (
        <View
          key={day}
          style={[
            styles.dot,
            {
              maxWidth: size,
              borderRadius: size / 2,
              borderWidth: Math.max(1, size / 6),
              borderColor: color,
              backgroundColor: day < days ? color : undefined,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { flex: 1, aspectRatio: 1 },
});
