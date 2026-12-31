import { Image, type ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { feedBackgroundDrawing as drawing, roleTextSize, typeStyle } from '../tokens';

/** A Feed Background as the grid draws it; «Без фону» has no preview and no credit. */
export interface FeedBackgroundOption {
  readonly id: string;
  readonly name: string;
  readonly preview?: ImageSourcePropType | undefined;
  /** Whose photo it is, shown under the grid while it is the chosen one. */
  readonly credit?: string | undefined;
}

/**
 * The «Фон Стрічки» screen's grid (CONTEXT.md, Feed Background): the
 * backgrounds in three columns over the whole width of the content, each a
 * small Feed with its name under it, the chosen one ringed in ink, and under the
 * grid whose photo that is. A tap chooses, on the ringed one too; VoiceOver reads each as
 * a radio.
 */
export function FeedBackgroundPicker({
  options,
  chosen,
  onChoose,
  testID,
}: {
  options: readonly FeedBackgroundOption[];
  chosen: string;
  onChoose: (id: string) => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const credit = options.find(({ id }) => id === chosen)?.credit;
  return (
    <View style={styles.body}>
      <View testID={testID} accessibilityRole="radiogroup" style={styles.grid}>
        {options.map(({ id, name, preview }) => {
          const on = id === chosen;
          return (
            <Pressable
              key={id}
              testID={`${testID}-${id}`}
              accessibilityRole="radio"
              accessibilityLabel={name}
              accessibilityState={{ selected: on }}
              {...voice}
              onPress={() => {
                onChoose(id);
              }}
              style={styles.option}
            >
              <View style={[styles.ring, { borderColor: on ? colors.ink : 'transparent' }]}>
                {preview === undefined ? (
                  <View
                    style={[
                      styles.preview,
                      { borderColor: colors.line, backgroundColor: colors.surface },
                    ]}
                  />
                ) : (
                  <Image
                    source={preview}
                    fadeDuration={0}
                    accessibilityIgnoresInvertColors
                    style={[styles.preview, { borderColor: colors.line }]}
                  />
                )}
              </View>
              <Text
                {...roleTextSize('appIconName')}
                {...voice}
                style={[styles.text, typeStyle('appIconName', tokens), { color: colors.ink }]}
              >
                {name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {credit !== undefined && (
        <Text
          {...roleTextSize('sub')}
          {...voice}
          testID={`${testID}-credit`}
          style={[styles.text, typeStyle('sub', tokens), { color: colors.muted }]}
        >
          {credit}
        </Text>
      )}
    </View>
  );
}

/** From an option's edge to its photo. */
const photoInset = drawing.columnGap / 2 + drawing.ringWidth + drawing.ringGap;

const styles = StyleSheet.create({
  body: { gap: drawing.creditGap },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: drawing.rowGap,
    // The photos, not their rings, stand on the edges of the content.
    marginHorizontal: -photoInset,
  },
  option: {
    width: `${String(100 / drawing.columns)}%`,
    paddingHorizontal: drawing.columnGap / 2,
    gap: drawing.labelGap,
  },
  ring: {
    padding: drawing.ringGap,
    borderWidth: drawing.ringWidth,
    borderRadius: drawing.radius + drawing.ringGap + drawing.ringWidth,
  },
  preview: {
    width: '100%',
    height: undefined,
    aspectRatio: drawing.aspectRatio,
    borderRadius: drawing.radius,
    borderWidth: StyleSheet.hairlineWidth,
  },
  text: { textAlign: 'center' },
});
