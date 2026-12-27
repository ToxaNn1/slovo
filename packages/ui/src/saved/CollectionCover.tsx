'use no memo';
// Reanimated code: the React Compiler skips this module.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type TextLayoutEvent } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { UnseenMeasure, useTextFit } from '../primitives/TextFit';
import { bezier } from '../primitives/timing';
import { Wedge } from '../primitives/Wedge';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import {
  collectionCover,
  coverShapes,
  motion,
  pressedFade,
  roleAt,
  roleTextSize,
  typeRoles,
  typeStyle,
} from '../tokens';
import { collectionFillAt } from './CollectionCard';

// The cover reads Reduce Motion itself and then takes no time at all.
const APPEAR = {
  duration: collectionCover.appear,
  easing: bezier(motion.press.easing),
  reduceMotion: ReduceMotion.Never,
};

const CHECK = 'M5 12.5l4.5 4.5L19 7';
const PLUS = 'M12 5v14M5 12h14';

/** The big shape's side in a cover's corner, the small one's and how far it stands out. */
interface CoverArt {
  readonly side: number;
  readonly small: number;
  readonly out: number;
}

/** The colours of a cover: its ground, its text and small shape, its big shape, and the tick on its check. */
interface CoverPaint {
  readonly ground: string;
  readonly ink: string;
  readonly shape: string;
  readonly tick: string;
}

function useCoverPaint(fill: ReturnType<typeof collectionFillAt>): CoverPaint {
  const { colors, colorScheme } = useTokens();
  // The design's black and cream on red are the light Theme's in both Themes.
  const key = useSchemeColors('light');
  return {
    accent: {
      ground: colors.accent,
      ink: key.ink,
      shape: key.background,
      tick: key.background,
    },
    ink: {
      ground: colors.ink,
      ink: colors.background,
      shape: colors.accent,
      tick: colors.ink,
    },
    sunken: {
      ground: colorScheme === 'light' ? colors.surfaceSunken : colors.tile,
      ink: colors.ink,
      shape: colors.accent,
      tick: colors.background,
    },
  }[fill];
}

/** The hexagon the board draws on the first cover, which is also the one of a Collection being named. */
const FIRST_SHAPES = coverShapes[3];

function shapesAt(index: number) {
  if (index === 0) return FIRST_SHAPES;
  return coverShapes[(index - 1) % coverShapes.length] ?? FIRST_SHAPES;
}

/** The two shapes in a cover's top right corner. */
function CoverShapes({ index, art, paint }: { index: number; art: CoverArt; paint: CoverPaint }) {
  const { big, small } = shapesAt(index);
  const foot = { position: 'absolute', left: 0 - art.out, bottom: 0 } as const;
  return (
    <View style={{ width: art.side, height: art.side }}>
      <Wedge points={big} color={paint.shape} width={art.side} height={art.side} />
      {small === 'circle' ? (
        <View
          style={[
            foot,
            {
              width: art.small,
              height: art.small,
              borderRadius: art.small / 2,
              backgroundColor: paint.ink,
            },
          ]}
        />
      ) : (
        <Wedge points={small} color={paint.ink} width={art.small} height={art.small} style={foot} />
      )}
    </View>
  );
}

/**
 * Keeps a cover's name off the art in its corner: the name starts `rest` under the padding, or
 * under the art once its first line is wide enough to run into it, and the cover grows.
 */
function useClearOfArt({ art, rest }: { art: CoverArt; rest: number }) {
  const [width, setWidth] = useState(0);
  const [firstLine, setFirstLine] = useState(0);
  const free = width + collectionCover.padding - art.side - art.out;
  const meets = width > 0 && firstLine > free;
  return {
    paddingTop: meets ? art.side - collectionCover.padding : rest,
    onRoom: setWidth,
    onTextLayout: ({ nativeEvent }: TextLayoutEvent) => {
      setFirstLine(nativeEvent.lines[0]?.width ?? 0);
    },
  };
}

function StrokeIcon({
  path,
  size,
  stroke,
  color,
}: {
  path: string;
  size: number;
  stroke: number;
  color: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * A Collection's cover on the «До колекції» sheet (board 14B), a checkbox: its name and count
 * on a fill that takes its turn by the Collection's place, as its card does, with two shapes in
 * the corner. Filed, it wears a ring and a check in place of the shapes; they fade in, and
 * change at once under Reduce Motion. A name keeps whole words, and the cover grows with it.
 */
export function CollectionCover({
  index,
  name,
  count,
  filed,
  accessibilityLabel,
  onPress,
  testID,
}: {
  /** The Collection's place among the Collections, newest first. */
  index: number;
  name: string;
  /** How many it holds, in the Edition's words. */
  count: string;
  filed: boolean;
  accessibilityLabel: string;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const compact = useCompactLayout();
  const reduceMotion = useReduceMotion();
  const paint = useCoverPaint(collectionFillAt(index));
  const size = compact ? collectionCover.compact : collectionCover.regular;
  const nameRole = compact ? 'collectionCoverNameCompact' : 'collectionCoverName';
  const clear = useClearOfArt(size);
  const mark = useSharedValue(filed ? 1 : 0);
  const drawn = useRef(filed);
  useEffect(() => {
    if (drawn.current === filed) return;
    drawn.current = filed;
    const to = filed ? 1 : 0;
    mark.value = reduceMotion ? to : withTiming(to, APPEAR);
  }, [filed, mark, reduceMotion]);
  const marked = useAnimatedStyle(() => ({ opacity: mark.value }));
  const unmarked = useAnimatedStyle(() => ({ opacity: 1 - mark.value }));
  const { check } = collectionCover;
  return (
    <View style={styles.cell}>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: filed }}
        accessibilityLabel={accessibilityLabel}
        {...voice}
        onPress={onPress}
        style={({ pressed }) => [
          styles.cover,
          { minHeight: size.height, backgroundColor: paint.ground },
          pressed && styles.pressed,
        ]}
      >
        <Animated.View style={[styles.art, unmarked]}>
          <CoverShapes index={index} art={size.art} paint={paint} />
        </Animated.View>
        <Animated.View style={[styles.check, { backgroundColor: paint.ink }, marked]}>
          <StrokeIcon path={CHECK} size={check.icon} stroke={check.stroke} color={paint.tick} />
        </Animated.View>
        <View
          style={[styles.text, { paddingTop: clear.paddingTop }]}
          onLayout={({ nativeEvent }) => {
            clear.onRoom(nativeEvent.layout.width);
          }}
        >
          <WholeWordsText
            {...roleTextSize(nameRole)}
            {...voice}
            text={name}
            typeRole={nameRole}
            lines={collectionCover.nameLines}
            leastScale={collectionCover.nameFloor}
            onTextLayout={clear.onTextLayout}
            style={[typeStyle(nameRole, tokens), { color: paint.ink }]}
          />
          <Text
            {...roleTextSize('collectionCoverCount')}
            {...voice}
            style={[typeStyle('collectionCoverCount', tokens), { color: paint.ink }]}
          >
            {count}
          </Text>
        </View>
      </Pressable>
      <Animated.View
        pointerEvents="none"
        style={[styles.ring, { borderColor: tokens.colors.ink }, marked]}
      />
    </View>
  );
}

/** The dashed first tile of the covers, which opens the step that names a new Collection. */
export function NewCoverTile({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const compact = useCompactLayout();
  const { add } = collectionCover;
  return (
    <View style={styles.cell}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        {...voice}
        onPress={onPress}
        style={({ pressed }) => [
          styles.cover,
          styles.add,
          {
            minHeight: (compact ? collectionCover.compact : collectionCover.regular).height,
            borderColor: colors.ink,
          },
          pressed && styles.pressed,
        ]}
      >
        <StrokeIcon path={PLUS} size={add.icon} stroke={add.stroke} color={colors.ink} />
        <View style={styles.addLabel}>
          <WholeWordsText
            {...roleTextSize('collectionCoverAdd')}
            {...voice}
            text={label}
            typeRole="collectionCoverAdd"
            style={[typeStyle('collectionCoverAdd', tokens), styles.centred, { color: colors.ink }]}
          />
        </View>
      </Pressable>
    </View>
  );
}

/**
 * The cover of the Collection being named, its name written with the field, on the fill of the
 * first place, where a new Collection stands. A refused name fades it on the sunken fill. It is
 * a picture: VoiceOver reads the field instead. Where the sheet is short of room, as with the
 * keyboard up on an iPhone SE, it gives up its height first.
 */
export function CollectionCoverPreview({ name, refused }: { name: string; refused: boolean }) {
  const tokens = useTokens();
  const compact = useCompactLayout();
  const paint = useCoverPaint(refused ? 'sunken' : collectionFillAt(0));
  const { preview } = collectionCover;
  const size = compact ? preview.compact : preview.regular;
  const role = compact ? 'collectionPreviewNameCompact' : 'collectionPreviewName';
  const clear = useClearOfArt(size);
  // One key for every name: the last scale holds until the new name is measured, so the name is
  // not hidden for a frame at each letter typed, as a `WholeWordsText` would be.
  const { scale = 1, onRoomLayout, onMeasureLayout } = useTextFit('preview');
  const type = typeStyle(role, tokens);
  return (
    <View
      testID="collection-preview"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.preview,
        { width: size.width, backgroundColor: paint.ground },
        refused && styles.refused,
      ]}
    >
      <View style={styles.art}>
        <CoverShapes index={0} art={size.art} paint={paint} />
      </View>
      <View style={[styles.previewText, { minHeight: size.height }]}>
        <View
          style={{ paddingTop: clear.paddingTop }}
          onLayout={(event) => {
            onRoomLayout(event);
            clear.onRoom(event.nativeEvent.layout.width);
          }}
        >
          <Text
            {...roleTextSize(role)}
            numberOfLines={preview.nameLines}
            onTextLayout={clear.onTextLayout}
            style={[type, roleAt(role, typeRoles[role].size * scale), { color: paint.ink }]}
          >
            {name}
          </Text>
        </View>
        {/* Every word on its own line at full size, so the widest one sets the scale. */}
        <UnseenMeasure>
          <Text {...roleTextSize(role)} onTextLayout={onMeasureLayout} style={type}>
            {name.split(' ').join('\n')}
          </Text>
        </UnseenMeasure>
      </View>
    </View>
  );
}

/** Two covers side by side; a last one alone keeps its half. */
export function CoverRow({ children, alone }: { children: ReactNode; alone: boolean }) {
  return (
    <View style={styles.row}>
      {children}
      {alone && <View style={styles.cell} />}
    </View>
  );
}

const { ring, check, add } = collectionCover;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: collectionCover.gap.across },
  cell: { flex: 1, minWidth: 0 },
  cover: {
    flexGrow: 1,
    borderRadius: collectionCover.radius,
    padding: collectionCover.padding,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  pressed: { opacity: pressedFade },
  art: { position: 'absolute', top: 0, right: 0 },
  check: {
    position: 'absolute',
    top: check.inset,
    right: check.inset,
    width: check.side,
    height: check.side,
    borderRadius: check.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { gap: collectionCover.textGap },
  // Outside the cover, which clips its art: the sheet shows between the two.
  ring: {
    position: 'absolute',
    top: 0 - ring.out,
    right: 0 - ring.out,
    bottom: 0 - ring.out,
    left: 0 - ring.out,
    borderWidth: ring.width,
    borderRadius: collectionCover.radius + ring.out,
  },
  add: {
    borderWidth: add.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: add.gap,
  },
  addLabel: { alignSelf: 'stretch' },
  centred: { textAlign: 'center' },
  preview: {
    alignSelf: 'center',
    flexShrink: 1,
    justifyContent: 'flex-end',
    borderRadius: collectionCover.radius,
    overflow: 'hidden',
  },
  previewText: { padding: collectionCover.padding, justifyContent: 'flex-end' },
  refused: { opacity: collectionCover.preview.refusedOpacity },
});
