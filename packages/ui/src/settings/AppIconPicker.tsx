import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { appIconDrawing, roleTextSize, typeStyle } from '../tokens';

/** One icon the reader may put on the home screen: its id, name and small preview picture. */
export interface AppIconOption {
  readonly id: string;
  readonly name: string;
  readonly preview: ImageSourcePropType;
}

const { preview, cornerShare, ringGap, ringWidth, rowGap, columnGap, labelGap } = appIconDrawing;
/** The side of a cell: the icon with room for its ring on both sides. */
const cell = preview + 2 * (ringGap + ringWidth);

/**
 * The «Іконка застосунку» screen's grid: the app's icons in three columns,
 * each with its name under it, the chosen one ringed in ink across a gap of
 * the background (mock-up 7.2). A tap on another icon chooses it; VoiceOver
 * reads each as a radio, the chosen one selected.
 */
export function AppIconPicker({
  icons,
  chosen,
  onChoose,
  testID,
}: {
  icons: readonly AppIconOption[];
  chosen: string;
  onChoose: (id: string) => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View testID={testID} accessibilityRole="radiogroup" style={styles.grid}>
      {icons.map((icon) => {
        const on = icon.id === chosen;
        return (
          <Pressable
            key={icon.id}
            testID={`${testID}-${icon.id}`}
            accessibilityRole="radio"
            accessibilityLabel={icon.name}
            accessibilityState={{ selected: on }}
            {...voice}
            onPress={() => {
              if (!on) onChoose(icon.id);
            }}
            style={styles.option}
          >
            <View
              style={[
                styles.ring,
                { borderColor: on ? colors.ink : 'transparent', borderRadius: cell * cornerShare },
              ]}
            >
              <Image
                source={icon.preview}
                accessibilityIgnoresInvertColors
                style={[
                  styles.icon,
                  { borderRadius: preview * cornerShare, borderColor: colors.line },
                ]}
              />
            </View>
            <Text
              {...roleTextSize('appIconName')}
              {...voice}
              style={[styles.name, typeStyle('appIconName', tokens), { color: colors.ink }]}
            >
              {icon.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    rowGap,
    columnGap,
  },
  option: { width: cell, alignItems: 'center', gap: labelGap },
  ring: { width: cell, height: cell, padding: ringGap, borderWidth: ringWidth },
  icon: { width: preview, height: preview, borderWidth: StyleSheet.hairlineWidth },
  name: { textAlign: 'center' },
});
