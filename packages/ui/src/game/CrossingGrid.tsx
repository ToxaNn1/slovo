'use no memo';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { PressedTile } from '../primitives/PressedTile';
import { useEdition } from '../providers/EditionProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  crossingCrosswordLayout,
  crosswordLayout,
  fontScaleCap,
  minTouchTarget,
  motion,
  offsetShadow,
  roleSize,
  type TypeRole,
  typeStyle,
} from '../tokens';
import { ease } from './round-motion';

/**
 * A cell of the crossing Daily Crossword's grid: a block, or a white cell
 * with its letter (pre-filled or filled), the number of the Words that start
 * there, whether it is in the current Word or in a solved one, and what
 * VoiceOver reads for it.
 */
/** A cell of the grid, by its row and column from 0, from the top left corner. */
export interface CrosswordPlace {
  readonly row: number;
  readonly column: number;
}

export type CrossingGridCell =
  | { readonly kind: 'block' }
  | {
      readonly kind: 'cell';
      readonly letter: string | undefined;
      readonly number: number | undefined;
      readonly current: boolean;
      readonly solved: boolean;
      readonly label: string;
    };

const POP_UP = {
  duration: motion.pop.duration / 2,
  easing: ease,
  reduceMotion: ReduceMotion.Never,
};

/**
 * The crossing Daily Crossword's grid (board 08): blocks as silhouettes,
 * white cells with their numbers and letters, the current Word's cells
 * highlighted and a solved Word's cells red, with a short pop as they turn,
 * calmed under Reduce Motion. A tap on a white cell asks `onSelect`; the grid
 * holds no rules. It takes the room its owner leaves it, so its cell is the
 * board's, or less on a short screen, but never below the smallest cell that
 * keeps its letter legible; the owner keeps that room steady during play.
 */
export function CrossingGrid({
  cells,
  onSelect,
  testID,
}: {
  cells: readonly (readonly CrossingGridCell[])[];
  onSelect: (place: CrosswordPlace) => void;
  testID: string;
}) {
  const { colors, radii } = useTokens();
  // One callback for every cell, so a cell whose look is unchanged skips the render a trace's
  // every letter brings (27.11 pass: each letter re-rendered the whole grid).
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const select = useCallback((place: CrosswordPlace) => {
    onSelectRef.current(place);
  }, []);
  const columns = Math.max(0, ...cells.map((row) => row.length));
  const [room, setRoom] = useState<{ width: number; height: number }>();
  const side = crossingCellSide(room, cells.length, columns);
  const size = { width: side, height: side };
  const { cell: boardCell, minCell } = crossingCrosswordLayout;
  const span = (cell: number) =>
    cells.length * (cell + offsetShadow.rest.depth) +
    (cells.length - 1) * crossingCrosswordLayout.cellGap;
  return (
    <View
      testID={`${testID}-room`}
      onLayout={({ nativeEvent: { layout } }) => {
        setRoom({ width: layout.width, height: layout.height });
      }}
      style={[styles.room, { flexBasis: span(boardCell), minHeight: span(minCell) }]}
    >
      <View testID={testID} style={styles.grid}>
        {cells.map((row, r) => (
          <View key={r} style={styles.row}>
            {row.map((cell, c) =>
              cell.kind === 'block' ? (
                <View
                  key={c}
                  testID={`${testID}-${String(r)}-${String(c)}-block`}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={[
                    styles.cell,
                    size,
                    { backgroundColor: colors.silhouette, borderRadius: radii.tile },
                  ]}
                />
              ) : (
                <Cell
                  key={c}
                  testID={`${testID}-${String(r)}-${String(c)}`}
                  cell={cell}
                  side={side}
                  row={r}
                  column={c}
                  onSelect={select}
                />
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * A grid cell's side in `room` for `rows` rows of `columns` cells: the
 * board's, or less when the room is smaller, but never below the smallest
 * legible cell. A white cell stands on its tile's edge, so each row is that
 * much taller than its cells.
 */
function crossingCellSide(
  room: { readonly width: number; readonly height: number } | undefined,
  rows: number,
  columns: number,
): number {
  const { cell: boardCell, minCell, cellGap } = crossingCrosswordLayout;
  if (room === undefined) return boardCell;
  const edge = offsetShadow.rest.depth;
  return Math.max(
    minCell,
    Math.min(
      boardCell,
      (room.height - (rows - 1) * cellGap) / Math.max(rows, 1) - edge,
      (room.width - (columns - 1) * cellGap) / Math.max(columns, 1),
    ),
  );
}

/** A type role's size scaled with a cell drawn smaller than the board's. */
function scaledRole(role: TypeRole, side: number) {
  const ratio = side / crossingCrosswordLayout.cell;
  const { fontSize, lineHeight } = roleSize(role);
  return { fontSize: fontSize * ratio, lineHeight: lineHeight * ratio };
}

/**
 * How far from the top edge of a face of `side`, with corners of `radius` and
 * a ring `ring` wide, a point `x` from its left edge first lies inside the
 * ring: on a shrunk cell the corners round it into a circle, so its corner is
 * all ring.
 */
function insideRing(side: number, radius: number, ring: number, x: number) {
  const { centre, inner } = ringCurve(side, radius, ring);
  if (x >= centre) return ring;
  const across = Math.min(centre - x, inner);
  return centre - Math.sqrt(inner * inner - across * across);
}

/** How far from both edges the ring's inner curve crosses the corner's diagonal. */
function ringCorner(side: number, radius: number, ring: number) {
  const { centre, inner } = ringCurve(side, radius, ring);
  return centre - inner / Math.SQRT2;
}

/** The ring's inner corner curve: its centre's distance from both edges, and its radius. */
function ringCurve(side: number, radius: number, ring: number) {
  const centre = Math.max(Math.min(radius, side / 2), ring);
  return { centre, inner: centre - ring };
}

/** Where a cell's number box starts, inside the face's border: a corner, or the top's middle. */
type NumberPlace =
  | { readonly kind: 'corner'; readonly left: number; readonly top: number }
  | { readonly kind: 'middle'; readonly top: number };

/**
 * Where a white cell of `side` draws its number of `digits` (0 for none) and
 * how far its letter moves down. The number keeps the board's corner, scaled
 * with the cell, and the letter keeps the middle unless the number, larger
 * with the text size, would reach its capital's top; then the letter moves
 * down under the number, never past the cell's foot. On the selected cell
 * (`ring` wide, its face's corners of `radius`) the number stays inside the
 * ring: in the corner when the letter still clears it there, else in the
 * middle of the top, where a shrunk, round cell has the most room above its
 * letter. The place is inside the face's border, so the ring is taken off.
 */
function cellInk(
  side: number,
  fontScale: number,
  digits: number,
  ring: number,
  radius: number,
): { number: NumberPlace; letterDrop: number } {
  const ratio = side / crossingCrosswordLayout.cell;
  const baseLeft = Math.max(crosswordLayout.cellNumberLeft * ratio, crosswordLayout.ring);
  const baseTop = Math.max(crosswordLayout.cellNumberTop * ratio, crosswordLayout.ring);
  const scale = Math.min(fontScale, fontScaleCap.number);
  const numberRole = roleSize('crosswordCellNumber');
  const capital =
    crossingCrosswordLayout.capHeight * roleSize('crosswordLetter').fontSize * ratio * scale;
  const capitalTop = (side - capital) / 2;
  /** How far the letter moves down under a number whose box starts `top` down, and whether it clears it. */
  const under = (top: number) => {
    const numberBottom = top + numberRole.lineHeight * ratio * scale;
    const drop = Math.max(0, numberBottom + crossingCrosswordLayout.numberGap - capitalTop);
    const most = capitalTop - top;
    return { clears: drop <= most, letterDrop: Math.min(drop, most) };
  };
  const corner = (left: number, top: number): NumberPlace => ({
    kind: 'corner',
    left: left - ring,
    top: top - ring,
  });
  if (digits === 0) return { number: corner(baseLeft, baseTop), letterDrop: 0 };
  if (ring === 0)
    return { number: corner(baseLeft, baseTop), letterDrop: under(baseTop).letterDrop };
  // The corner's nearest point inside the ring: where its inner curve crosses the diagonal.
  const left = Math.max(baseLeft, ringCorner(side, radius, ring));
  const top = Math.max(baseTop, insideRing(side, radius, ring, left));
  const inCorner = under(top);
  if (inCorner.clears) return { number: corner(left, top), letterDrop: inCorner.letterDrop };
  const halfWidth =
    (digits * crossingCrosswordLayout.digitWidth * numberRole.fontSize * ratio * scale) / 2;
  const middleTop = insideRing(side, radius, ring, side / 2 - halfWidth);
  return {
    number: { kind: 'middle', top: middleTop - ring },
    letterDrop: under(middleTop).letterDrop,
  };
}

/** A white cell: a tile that pops once as its Word is solved; drawn again only when its props change. */
interface CellProps {
  testID: string;
  cell: Extract<CrossingGridCell, { kind: 'cell' }>;
  /** The cell's side: the board's, or less to fit the screen. */
  side: number;
  row: number;
  column: number;
  onSelect: (place: CrosswordPlace) => void;
}

const Cell = memo(function Cell({ testID, cell, side, row, column, onSelect }: CellProps) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(1);
  const shownSolved = useRef(cell.solved);
  // A cell smaller than a touch target catches the finger in the gaps around it too, up to
  // half of each gap, so two cells never share a touch.
  const reach = Math.min(crossingCrosswordLayout.cellGap / 2, (minTouchTarget - side) / 2);
  const slop =
    reach > 0 ? { hitSlop: { left: reach, right: reach, top: reach, bottom: reach } } : {};
  useEffect(() => {
    if (!cell.solved) {
      shownSolved.current = false;
      return;
    }
    if (shownSolved.current) return;
    shownSolved.current = true;
    if (reduceMotion) return;
    scale.value = withSequence(
      withTiming(crossingCrosswordLayout.pop, POP_UP),
      withTiming(1, POP_UP),
    );
  }, [cell.solved, reduceMotion, scale]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const ink = cell.solved ? colors.onAccent : colors.ink;
  const { fontScale } = useWindowDimensions();
  const border = cell.current ? crosswordLayout.ring : 0;
  const digits = cell.number === undefined ? 0 : String(cell.number).length;
  const cellLayout = cellInk(side, fontScale, digits, border, tokens.radii.tile);
  const numberPlace =
    cellLayout.number.kind === 'corner'
      ? { left: cellLayout.number.left, top: cellLayout.number.top }
      : [styles.cellNumberMiddle, { top: cellLayout.number.top }];

  return (
    <Animated.View style={popStyle}>
      <PressedTile
        testID={testID}
        tone={cell.solved ? 'accent' : 'tile'}
        {...slop}
        accessibilityLabel={cell.label}
        accessibilityState={{ selected: cell.current }}
        onPress={() => {
          onSelect({ row, column });
        }}
        faceStyle={[
          styles.cell,
          { width: side, height: side },
          cell.solved && { backgroundColor: colors.correct },
          !cell.solved && cell.current && { backgroundColor: colors.highlight },
          cell.current && { borderWidth: border, borderColor: colors.ink },
        ]}
      >
        {/* The number goes last, over the letter, so nothing covers it. */}
        <Text
          {...voice}
          maxFontSizeMultiplier={fontScaleCap.number}
          style={[
            typeStyle('crosswordLetter', tokens),
            scaledRole('crosswordLetter', side),
            { color: ink },
            cellLayout.letterDrop > 0 && { transform: [{ translateY: cellLayout.letterDrop }] },
          ]}
        >
          {cell.letter ?? ''}
        </Text>
        {cell.number !== undefined && (
          <Text
            maxFontSizeMultiplier={fontScaleCap.number}
            style={[
              typeStyle('crosswordCellNumber', tokens),
              scaledRole('crosswordCellNumber', side),
              styles.cellNumber,
              numberPlace,
              { color: ink },
            ]}
          >
            {String(cell.number)}
          </Text>
        )}
      </PressedTile>
    </Animated.View>
  );
}, sameCell);

/**
 * Whether a cell draws as before: its owner builds the grid's cells anew at
 * each play, so they are compared by what they draw, not by identity.
 */
function sameCell(before: CellProps, after: CellProps) {
  return (
    before.testID === after.testID &&
    before.side === after.side &&
    before.row === after.row &&
    before.column === after.column &&
    before.onSelect === after.onSelect &&
    before.cell.letter === after.cell.letter &&
    before.cell.number === after.cell.number &&
    before.cell.current === after.cell.current &&
    before.cell.solved === after.cell.solved &&
    before.cell.label === after.cell.label
  );
}

/**
 * The ink clue bar over the crossing Daily Crossword's grid: the current
 * Word's number and direction on a red chip, its clue, read with both, and
 * «next», which moves to the next open Word. Its room is as tall as the bar
 * of the crossword's longest clue at its width, so the grid over it keeps one
 * size for every Word; the ink plate itself hugs the current clue. On a short
 * screen the room gives that height up once the grid has shrunk to its least,
 * so the Letter Wheel under it keeps its size, and iOS shrinks a clue taller
 * than the room left until the whole of it fits: never cut.
 */
export function CrossingClueBar({
  number,
  clue,
  clues,
  label,
  next,
  onNext,
  testID,
}: {
  /** The chip, such as «1→». */
  number: string;
  clue: string;
  /** Every Word's chip and clue in the crossword, whose tallest bar sets the room. */
  clues: readonly { readonly number: string; readonly clue: string }[];
  /** What VoiceOver reads for the clue: its number, direction and clue. */
  label: string;
  /** What VoiceOver reads for «next», such as «Наступне слово». */
  next: string;
  onNext: () => void;
  testID: string;
}) {
  // The height the room has been left, and the least a bar is (one short line beside its chip
  // and «next» at this font size), which the room never goes under so a plate is never cut.
  const [room, setRoom] = useState<number>();
  const [least, setLeast] = useState<number>();
  // The live clue's scale: a new clue or room starts again from full size; while the plate
  // drawn at it is taller than the room, it shrinks by about the share of the area missing.
  const fitFor = `${clue}\n${String(room)}`;
  const [fit, setFit] = useState({ for: fitFor, scale: 1 });
  const scale = fit.for === fitFor ? fit.scale : 1;
  // The live plate's height at the scale it was drawn at, which the room may only learn after.
  const [plate, setPlate] = useState<{ for: string; scale: number; height: number }>();
  useEffect(() => {
    if (plate?.for !== clue || plate.scale !== scale) return;
    const fits = clueFit(plate.height, room, scale);
    if (fits !== scale) setFit({ for: fitFor, scale: fits });
  }, [plate, clue, room, scale, fitFor]);
  return (
    // A row of bars as wide as the room each: the current one, then a hidden bar for every
    // clue past the room's edge. The row is as tall as its tallest bar on any width and font size.
    <View
      testID={`${testID}-room`}
      style={[styles.clueRoom, least === undefined ? undefined : { minHeight: least }]}
      onLayout={({ nativeEvent: { layout } }) => {
        if (layout.height > 0) setRoom(layout.height);
      }}
    >
      <View
        testID={`${testID}-slot`}
        style={[styles.clueSlot, styles.live]}
        onLayout={({ nativeEvent: { layout } }) => {
          setPlate({ for: clue, scale, height: layout.height });
        }}
      >
        <ClueBarFace
          number={number}
          clue={clue}
          scale={scale}
          live={{ testID, label, next, onNext }}
        />
      </View>
      <View
        testID={`${testID}-least`}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.clueSlot, styles.live, styles.measure]}
        onLayout={({ nativeEvent: { layout } }) => {
          if (layout.height > 0) setLeast(layout.height);
        }}
      >
        <ClueBarFace number={number} clue="" scale={1} live={undefined} />
      </View>
      {clues.map((each, i) => (
        <View
          key={i}
          testID={`${testID}-measure-${String(i)}`}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={[styles.clueSlot, styles.measure]}
        >
          <ClueBarFace number={each.number} clue={each.clue} scale={1} live={undefined} />
        </View>
      ))}
    </View>
  );
}

/**
 * The scale a clue drawn at `scale`, on a plate `plate` tall, takes so the plate fits a room
 * `room` tall: the same while it fits, smaller by about the share of the text's area missing
 * when it does not, and never under `clueLeastScale`.
 */
function clueFit(plate: number, room: number | undefined, scale: number): number {
  const { clueLeastScale, clueFitMargin } = crossingCrosswordLayout;
  if (room === undefined || plate <= room + 0.5 || scale <= clueLeastScale) return scale;
  const pad = 2 * crosswordLayout.cluePadding;
  const space = room - pad;
  const text = plate - pad;
  if (space <= 0 || text <= 0) return scale;
  // Lines grow with the font size and so does every line's length: the area goes as its square.
  return Math.max(clueLeastScale, scale * Math.sqrt(space / text) * clueFitMargin);
}

/**
 * The ink plate of a clue bar: the chip, the clue and «next». The `live` one
 * is read and pressed, and its clue shrinks, whole, into the room left when
 * the room is too short for it; one without it only keeps a clue's room,
 * hidden, at full size.
 */
function ClueBarFace({
  number,
  clue,
  scale,
  live,
}: {
  number: string;
  clue: string;
  /** The share of its full size the clue draws at. */
  scale: number;
  live:
    | {
        testID: string;
        label: string;
        next: string;
        onNext: () => void;
      }
    | undefined;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  // The clue bar is the key ink plate in both Themes, as board 08 draws it.
  const plate = useSchemeColors('light');
  const chip = (
    <View style={[styles.clueNumber, { backgroundColor: colors.accent }]}>
      <Text
        maxFontSizeMultiplier={fontScaleCap.number}
        style={[typeStyle('crosswordClueNumber', tokens), { color: colors.onAccent }]}
      >
        {number}
      </Text>
    </View>
  );
  const { fontSize, lineHeight } = roleSize('crosswordClue');
  const clueStyle = [
    typeStyle('crosswordClue', tokens),
    styles.clue,
    { color: plate.background, fontSize: fontSize * scale, lineHeight: lineHeight * scale },
  ];
  const arrow = (
    <Text style={[typeStyle('crosswordClueNumber', tokens), { color: plate.background }]}>→</Text>
  );
  const bar = [styles.clueBar, { backgroundColor: plate.ink, borderRadius: radii.tile }];
  if (live === undefined) {
    return (
      <View style={bar}>
        <View style={styles.clueText}>
          {chip}
          <Text maxFontSizeMultiplier={fontScaleCap.clue} style={clueStyle}>
            {clue}
          </Text>
        </View>
        <PressedTile tone="none" inert onPress={noop} faceStyle={styles.next}>
          {arrow}
        </PressedTile>
      </View>
    );
  }
  const { testID, label, next, onNext } = live;
  return (
    <View testID={testID} style={bar}>
      <View
        accessible
        accessibilityLabel={label}
        accessibilityLiveRegion="polite"
        {...voice}
        style={styles.clueText}
      >
        {chip}
        <Text testID={`${testID}-clue`} maxFontSizeMultiplier={fontScaleCap.clue} style={clueStyle}>
          {clue}
        </Text>
      </View>
      <PressedTile
        testID={`${testID}-next`}
        tone="none"
        accessibilityLabel={next}
        onPress={onNext}
        faceStyle={styles.next}
      >
        {arrow}
      </PressedTile>
    </View>
  );
}

const noop = () => undefined;

const styles = StyleSheet.create({
  // The room the grid may take: its full size at most, shrinking when the screen is short.
  room: { flexShrink: 1, alignSelf: 'stretch', alignItems: 'center' },
  grid: { gap: crossingCrosswordLayout.cellGap },
  row: { flexDirection: 'row', gap: crossingCrosswordLayout.cellGap },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellNumber: { position: 'absolute' },
  cellNumberMiddle: { left: 0, right: 0, textAlign: 'center' },
  // Gives up the height kept for a longer clue before the Letter Wheel gives up any.
  clueRoom: {
    flexShrink: 1,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'flex-start',
    overflow: 'hidden',
    marginTop: crossingCrosswordLayout.clueGap,
  },
  clueSlot: { width: '100%', flexShrink: 0 },
  measure: { opacity: 0 },
  // Out of the row, so its height is the plate's own, never cut to the room's, and the room's
  // height comes from the hidden clue bars alone.
  live: { position: 'absolute', top: 0, left: 0, right: 0 },
  clueBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: crosswordLayout.clueGap,
    minHeight: crosswordLayout.keyHeight,
    padding: crosswordLayout.cluePadding,
  },
  clueText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: crosswordLayout.clueGap },
  clueNumber: {
    minWidth: crosswordLayout.clueNumber.minWidth,
    height: crosswordLayout.clueNumber.height,
    borderRadius: crosswordLayout.clueNumber.radius,
    paddingHorizontal: crosswordLayout.clueNumber.paddingHorizontal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clue: { flex: 1 },
  next: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
