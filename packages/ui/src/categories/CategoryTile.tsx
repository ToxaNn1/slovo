import { StyleSheet, Text, View, type DimensionValue } from 'react-native';

import { PressedTile } from '../primitives/PressedTile';
import { WholeWordsText } from '../primitives/WholeWordsText';
import {
  shapeAt,
  TileShape,
  type TileShapeKind,
  type TileShapePair,
  type TileShapePlace,
} from '../primitives/TileShape';
import { useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useTextScale } from '../text-scale';
import { capitalMarkRoom, categoryTile, typeStyle, type TypeRole, roleTextSize } from '../tokens';

/** One shape of a Category tile's pictogram. */
export type CategoryShape = TileShapeKind;

/**
 * A Category tile's tone, from the boards: `red` (ink name, cream big shape,
 * ink small one), `ink` (background name, red big shape, background small
 * one) or `tile`, the sunken surface (ink name, red big shape, ink small one).
 */
export type CategoryTone = 'red' | 'ink' | 'tile';

/** The boards' tones by position: red, ink and the sunken surface in turn. */
export function toneByPosition(index: number): CategoryTone {
  const tones = ['red', 'ink', 'tile'] as const;
  return tones[index % tones.length] ?? 'red';
}

/** A tile's pair of shapes, its big one and its small one. */
export type CategoryShapes = TileShapePair;

export { shapeAt };

/** A tile's box from the board it is drawn on: the rail's or a grid's. */
export interface CategoryTileBox {
  readonly width?: DimensionValue;
  readonly height: number;
  readonly radius: number;
  readonly padding: number;
  readonly big: TileShapePlace;
  readonly small: TileShapePlace;
  /** The type role of the name. */
  readonly name: TypeRole;
}

/**
 * A tile with a pictogram, as the grid of the Categories of Corrections (k2),
 * a Category's Subcategories and the «SLOVO пропонує» rail draw it: its name
 * at the bottom under two shapes, in its tone, with a count under the name and
 * a mark in the top corner when given; without shapes it draws no pictogram. A
 * tap opens it; VoiceOver reads its name. A Category of Words has its picture
 * instead (`CategoryCover`).
 */
export function CategoryTile({
  name,
  accessibilityLabel = name,
  tone,
  shapes,
  count,
  mark,
  box,
  onPress,
  testID,
}: {
  name: string;
  /** What VoiceOver reads for the tile; its name unless given. */
  accessibilityLabel?: string;
  tone: CategoryTone;
  shapes: readonly [CategoryShape, CategoryShape] | undefined;
  /** A line under the name, such as a Curated Collection's count of Entries. */
  count?: string | undefined;
  /** A small mark in the top corner, such as «Нова». */
  mark?: string | undefined;
  box: CategoryTileBox;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const light = useSchemeColors('light');
  const { voice } = useEdition();
  const look = {
    red: { ground: colors.accent, text: colors.onAccent, big: light.background, small: light.ink },
    ink: {
      ground: colors.ink,
      text: colors.background,
      big: colors.accent,
      small: colors.background,
    },
    tile: { ground: colors.surfaceSunken, text: colors.ink, big: colors.accent, small: colors.ink },
  }[tone];
  // The text grows with the phone's text size and the tile does not: the shapes draw back into
  // their corner by as much, or the name and the mark would lie over them.
  const textScale = Math.max(1, useTextScale());
  const drawnBack = ({ side, right, top }: TileShapePlace): TileShapePlace => ({
    side: side / textScale,
    right: right / textScale,
    top: top / textScale,
  });
  return (
    <View style={{ width: box.width }}>
      <PressedTile
        testID={testID}
        tone="none"
        radius={box.radius}
        accessibilityLabel={accessibilityLabel}
        accessibilityLanguage={voice.accessibilityLanguage}
        onPress={onPress}
        faceStyle={[
          styles.face,
          { height: box.height, padding: box.padding, backgroundColor: look.ground },
        ]}
      >
        {shapes !== undefined && (
          <>
            <TileShape shape={shapes[0]} color={look.big} place={drawnBack(box.big)} />
            <TileShape shape={shapes[1]} color={look.small} place={drawnBack(box.small)} />
          </>
        )}
        {mark !== undefined && (
          <Text
            {...roleTextSize('labelChip')}
            {...voice}
            testID={`${testID}-mark`}
            style={[
              styles.mark,
              { left: box.padding, top: box.padding },
              typeStyle('labelChip', tokens),
              { color: look.text },
            ]}
          >
            {mark}
          </Text>
        )}
        <WholeWordsText
          {...voice}
          testID={`${testID}-name`}
          text={name}
          typeRole={box.name}
          {...roleTextSize(box.name)}
          lines={3}
          hyphenBreaks
          style={[typeStyle(box.name, tokens), { color: look.text }]}
        />
        {count !== undefined && (
          <Text
            {...roleTextSize('categoryCount')}
            {...voice}
            testID={`${testID}-count`}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[
              styles.count,
              typeStyle('categoryCount', tokens),
              {
                marginTop: categoryTile.countGap - capitalMarkRoom('categoryCount', tokens),
                color: look.text,
              },
            ]}
          >
            {count}
          </Text>
        )}
      </PressedTile>
    </View>
  );
}

const styles = StyleSheet.create({
  face: { justifyContent: 'flex-end', overflow: 'hidden' },
  mark: { position: 'absolute' },
  count: { opacity: categoryTile.countOpacity },
});
