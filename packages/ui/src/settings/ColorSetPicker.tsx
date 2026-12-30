import type { ColorTokens } from '@slovo/contracts';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  colorSetDrawing as drawing,
  compactWidth,
  roleTextSize,
  space,
  typeStyle,
} from '../tokens';

/** A Colour Set as its tile draws it: its name and both of its looks. */
export interface ColorSetOption {
  readonly id: string;
  readonly name: string;
  readonly light: ColorTokens;
  readonly dark: ColorTokens;
}

/** A Word Font as the choice names it. */
export interface WordFontOption {
  readonly id: string;
  readonly name: string;
}

/**
 * The «Кольори» screen's body (CONTEXT.md, Colour Set, Word Font): a preview
 * card of the sample Word in the look in effect, then the Colour Sets two to
 * a row, each tile in its own set's colours of the Theme in effect, then the
 * Word Fonts two to a row. The app repaints as soon as the caller applies a choice,
 * with no motion. Without sets the tiles are left out, and with fewer than
 * two fonts the font choice.
 */
export function ColorSetPicker({
  sample,
  sets,
  chosenSet,
  onChooseSet,
  fonts,
  chosenFont,
  fontLabel,
  onChooseFont,
  testID,
}: {
  /** The sample Word: its headword with its Stress marks, and its Definition. */
  sample: { readonly headword: string; readonly definition: string } | undefined;
  sets: readonly ColorSetOption[];
  /** The id of the set in effect. */
  chosenSet: string;
  onChooseSet: (id: string) => void;
  fonts: readonly WordFontOption[];
  /** The id of the font in effect. */
  chosenFont: string;
  /** The label over the font choice, «Шрифт». */
  fontLabel: string;
  onChooseFont: (id: string) => void;
  testID?: string | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const compact = useWindowDimensions().width < compactWidth;
  const rows = pairs(sets);
  return (
    <View testID={testID} style={styles.body}>
      {sample !== undefined && (
        <View
          testID={testID === undefined ? undefined : `${testID}-preview`}
          accessible
          accessibilityLabel={`${sample.headword}. ${sample.definition}`}
          {...voice}
          style={styles.preview}
        >
          <View
            style={[
              styles.previewShadow,
              { backgroundColor: colors.accent, borderRadius: drawing.previewRadius },
            ]}
          />
          <View
            style={[
              styles.previewCard,
              { backgroundColor: colors.surface, borderColor: colors.ink },
            ]}
          >
            <Text
              {...roleTextSize('colorSample')}
              {...voice}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[
                typeStyle('colorSample', tokens),
                { color: colors.ink, lineHeight: drawing.previewHeadwordLine },
              ]}
            >
              {sample.headword}
            </Text>
            <View style={[styles.bar, { backgroundColor: colors.accent }]} />
            <Text
              {...roleTextSize('sub')}
              {...voice}
              numberOfLines={drawing.definitionLines}
              style={[typeStyle('sub', tokens), { color: colors.ink }]}
            >
              {sample.definition}
            </Text>
          </View>
        </View>
      )}
      {rows.length > 0 && (
        <View style={styles.tiles}>
          {rows.map((row) => (
            <View key={row.map(({ id }) => id).join(' ')} style={styles.row}>
              {row.map((set) => (
                <SetTile
                  key={set.id}
                  set={set}
                  colors={set[tokens.colorScheme]}
                  on={set.id === chosenSet}
                  height={compact ? drawing.tileHeightCompact : drawing.tileHeight}
                  onPress={() => {
                    if (set.id !== chosenSet) onChooseSet(set.id);
                  }}
                  testID={testID === undefined ? undefined : `${testID}-set-${set.id}`}
                />
              ))}
              {row.length === 1 && <View style={styles.cell} />}
            </View>
          ))}
        </View>
      )}
      {fonts.length > 1 && (
        <View style={styles.fonts}>
          <Text
            {...roleTextSize('rowLabel')}
            {...voice}
            accessibilityRole="header"
            style={[typeStyle('rowLabel', tokens), { color: colors.ink }]}
          >
            {fontLabel}
          </Text>
          <View style={styles.tiles}>
            {pairs(fonts).map((row) => (
              <View key={row.map(({ id }) => id).join(' ')} style={styles.row}>
                {row.map(({ id, name }) => (
                  <FontTile
                    key={id}
                    name={name}
                    on={id === chosenFont}
                    onPress={() => {
                      if (id !== chosenFont) onChooseFont(id);
                    }}
                    testID={testID === undefined ? undefined : `${testID}-font-${id}`}
                  />
                ))}
                {row.length === 1 && <View style={styles.cell} />}
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

/** One Colour Set's tile, drawn in that set's colours. */
function SetTile({
  set,
  colors,
  on,
  height,
  onPress,
  testID,
}: {
  set: ColorSetOption;
  colors: ColorTokens;
  on: boolean;
  height: number;
  onPress: () => void;
  testID: string | undefined;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const slant = drawing.stripeSlant * 100;
  return (
    <View style={styles.cell}>
      <Pressable
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={set.name}
        accessibilityState={{ selected: on }}
        {...voice}
        style={({ pressed }) => [
          styles.tile,
          {
            height,
            backgroundColor: colors.surfaceSunken,
            borderColor: on ? colors.ink : colors.surfaceSunken,
          },
          pressed && styles.pressed,
        ]}
      >
        <View
          style={styles.stripe}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Polygon points={`0,0 100,0 100,100 ${String(slant)},100`} fill={colors.accent} />
          </Svg>
        </View>
        <Text
          {...roleTextSize('colorSetName')}
          {...voice}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[typeStyle('colorSetName', tokens), styles.name, { color: colors.ink }]}
        >
          {set.name}
        </Text>
        {on && (
          <View
            testID={testID === undefined ? undefined : `${testID}-tick`}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.tick, { backgroundColor: colors.ink }]}
          >
            <Svg width={drawing.tick / 2} height={drawing.tick / 2} viewBox="0 0 16 16">
              <Path
                d="M3 8.5l3.2 3.2L13 4.8"
                fill="none"
                stroke={colors.surfaceSunken}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
        )}
      </Pressable>
    </View>
  );
}

/** One Word Font's tile: its name, filled in ink when chosen. */
function FontTile({
  name,
  on,
  onPress,
  testID,
}: {
  name: string;
  on: boolean;
  onPress: () => void;
  testID: string | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View style={styles.cell}>
      <Pressable
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={name}
        accessibilityState={{ selected: on }}
        {...voice}
        style={({ pressed }) => [
          styles.fontTile,
          { backgroundColor: on ? colors.ink : colors.surfaceSunken },
          pressed && styles.pressed,
        ]}
      >
        <Text
          {...roleTextSize('rowLabel')}
          {...voice}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[typeStyle('rowLabel', tokens), { color: on ? colors.background : colors.ink }]}
        >
          {name}
        </Text>
      </Pressable>
    </View>
  );
}

/** The options two to a row, in their order. */
function pairs<T>(items: readonly T[]): readonly (readonly T[])[] {
  return Array.from({ length: Math.ceil(items.length / 2) }, (_, row) =>
    items.slice(row * 2, row * 2 + 2),
  );
}

const styles = StyleSheet.create({
  body: { gap: drawing.sectionGap },
  preview: { marginRight: drawing.previewShadow, marginBottom: drawing.previewShadow },
  previewShadow: {
    ...StyleSheet.absoluteFill,
    top: drawing.previewShadow,
    left: drawing.previewShadow,
    right: -drawing.previewShadow,
    bottom: -drawing.previewShadow,
  },
  previewCard: {
    borderWidth: drawing.previewBorder,
    borderRadius: drawing.previewRadius,
    padding: drawing.previewPadding,
    gap: drawing.previewGap,
  },
  bar: { width: drawing.barWidth, height: drawing.barHeight },
  tiles: { gap: drawing.tilesGap },
  row: { flexDirection: 'row', gap: drawing.tilesGap },
  cell: { flex: 1 },
  tile: {
    borderRadius: drawing.tileRadius,
    borderWidth: drawing.tileBorder,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    padding: drawing.tilePadding,
  },
  pressed: { opacity: 0.85 },
  stripe: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: `${String(drawing.stripeShare * 100)}%`,
  },
  name: { maxWidth: `${String((1 - drawing.stripeShare * (1 - drawing.stripeSlant)) * 100)}%` },
  tick: {
    position: 'absolute',
    top: drawing.tickInset,
    left: drawing.tickInset,
    width: drawing.tick,
    height: drawing.tick,
    borderRadius: drawing.tick / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fonts: { gap: space[3] },
  fontTile: {
    minHeight: drawing.fontTileHeight,
    borderRadius: drawing.tileRadius,
    padding: drawing.tilePadding,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
