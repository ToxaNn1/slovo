'use no memo';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { PressedTile } from '../primitives/PressedTile';
import { areaScale } from '../primitives/TextFit';
import { useEdition } from '../providers/EditionProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  crossingCrosswordLayout,
  crosswordLayout,
  gameMotion,
  minTouchTarget,
  motion,
  offsetShadow,
  roleAt,
  roleSize,
  roleTextSize,
  typeStyle,
} from '../tokens';
import { cellInk, cellLetterSize, cellNumberSize } from './crossing-cell-ink';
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
 * holds no rules. Its cell is the board's, or less in the room the Daily
 * Crossword's board leaves it, but never below the smallest cell that keeps its
 * letter legible.
 */
export function CrossingGrid({
  cells,
  onSelect,
  style,
  testID,
}: {
  cells: readonly (readonly CrossingGridCell[])[];
  onSelect: (place: CrosswordPlace) => void;
  /** How its room yields in the board's column. */
  style: StyleProp<ViewStyle>;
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
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const { cell: boardCell, short } = crossingCrosswordLayout;
  // On iPhone SE the cell keeps a larger least side, a readable number and corners that
  // round with it (app pass 06.12).
  const shortWindow = windowHeight < short.below;
  const minCell = shortWindow ? short.minCell : crossingCrosswordLayout.minCell;
  const numberLeast = shortWindow ? short.number : 0;
  const side = crossingCellSide(room, cells.length, columns, minCell);
  const size = { width: side, height: side };
  const radius = shortWindow ? Math.min(radii.tile, (radii.tile * side) / boardCell) : radii.tile;
  const digits = Math.max(
    0,
    ...cells
      .flat()
      .map((cell) =>
        cell.kind === 'cell' && cell.number !== undefined ? String(cell.number).length : 0,
      ),
  );
  const letterSize = cellLetterSize(side, fontScale, digits, radius, numberLeast);
  const span = (cell: number) =>
    cells.length * (cell + offsetShadow.rest.depth) +
    (cells.length - 1) * crossingCrosswordLayout.cellGap;
  return (
    <View
      testID={`${testID}-room`}
      onLayout={({ nativeEvent: { layout } }) => {
        setRoom({ width: layout.width, height: layout.height });
      }}
      style={[styles.room, style, { flexBasis: span(boardCell), minHeight: span(minCell) }]}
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
                    { backgroundColor: colors.silhouette, borderRadius: radius },
                  ]}
                />
              ) : (
                <Cell
                  key={c}
                  testID={`${testID}-${String(r)}-${String(c)}`}
                  cell={cell}
                  side={side}
                  letterSize={letterSize}
                  radius={radius}
                  numberLeast={numberLeast}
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
  /** The least side: the board's least, or the short window's. */
  minCell: number,
): number {
  const { cell: boardCell, cellGap } = crossingCrosswordLayout;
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

/** A white cell: a tile that pops once as its Word is solved; drawn again only when its props change. */
interface CellProps {
  testID: string;
  cell: Extract<CrossingGridCell, { kind: 'cell' }>;
  /** The cell's side: the board's, or less to fit the screen. */
  side: number;
  /** The letter's size, the same in every cell: it follows the cell, never the text size. */
  letterSize: number;
  /** The face's corner radius, which rounds with a shrunk cell on a short window. */
  radius: number;
  /** The least size of the cell's number, which then keeps to its corner; 0 for none. */
  numberLeast: number;
  row: number;
  column: number;
  onSelect: (place: CrosswordPlace) => void;
}

const Cell = memo(function Cell({
  testID,
  cell,
  side,
  letterSize,
  radius,
  numberLeast,
  row,
  column,
  onSelect,
}: CellProps) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const reduceMotion = useReduceMotion();
  const scale = useSharedValue(1);
  const shownSolved = useRef(cell.solved);
  // How far above its place the letter is, while a hint's letter drops in.
  const fall = useSharedValue(0);
  const shownLetter = useRef(cell.letter);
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
  // A letter that comes into an open cell is a hint's: it drops in from above (app pass 07.12).
  useEffect(() => {
    const before = shownLetter.current;
    shownLetter.current = cell.letter;
    if (before !== undefined || cell.letter === undefined || cell.solved || reduceMotion) return;
    fall.value = -gameMotion.letterDrop.rise;
    fall.value = withTiming(0, {
      duration: gameMotion.letterDrop.duration,
      easing: Easing.out(Easing.quad),
      reduceMotion: ReduceMotion.Never,
    });
  }, [cell.letter, cell.solved, reduceMotion, fall]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const ink = cell.solved ? colors.onFill : colors.ink;
  const { fontScale } = useWindowDimensions();
  const border = cell.current ? crosswordLayout.ring : 0;
  const digits = cell.number === undefined ? 0 : String(cell.number).length;
  const cellLayout = cellInk(side, letterSize, fontScale, digits, border, radius, numberLeast);
  const dropStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: fall.value }],
    opacity: fall.value === 0 ? 1 : 1 + fall.value / gameMotion.letterDrop.rise,
  }));
  const numberPlace =
    cellLayout.number.kind === 'corner'
      ? { left: cellLayout.number.left, top: cellLayout.number.top }
      : [styles.cellNumberMiddle, { top: cellLayout.number.top }];

  return (
    <Animated.View style={popStyle}>
      <PressedTile
        testID={testID}
        tone={cell.solved ? 'fill' : 'tile'}
        radius={radius}
        {...slop}
        accessibilityLabel={cell.label}
        accessibilityState={{ selected: cell.current }}
        onPress={() => {
          onSelect({ row, column });
        }}
        faceStyle={[
          styles.cell,
          { width: side, height: side },
          !cell.solved && cell.current && { backgroundColor: colors.highlight },
          cell.current && {
            borderWidth: border,
            borderColor: cell.solved ? colors.fillEdge : colors.ink,
          },
        ]}
      >
        {/* The number goes last, over the letter, so nothing covers it. */}
        <Animated.View style={dropStyle}>
          <Text
            {...voice}
            {...roleTextSize('crosswordCellLetter')}
            style={[
              typeStyle('crosswordCellLetter', tokens),
              roleAt('crosswordCellLetter', tokens, letterSize),
              { color: ink },
              cellLayout.letterDrop > 0 && { transform: [{ translateY: cellLayout.letterDrop }] },
            ]}
          >
            {cell.letter ?? ''}
          </Text>
        </Animated.View>
        {cell.number !== undefined && (
          <Text
            {...roleTextSize('crosswordCellNumber')}
            style={[
              typeStyle('crosswordCellNumber', tokens),
              cellNumberSize(side, numberLeast),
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
    before.letterSize === after.letterSize &&
    before.radius === after.radius &&
    before.numberLeast === after.numberLeast &&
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
 * size for every Word; the ink plate itself hugs the current clue. When the
 * board's column gives that height up, it shrinks a clue taller than the room
 * left until the whole of it fits: never cut.
 */
export function CrossingClueBar({
  number,
  clue,
  clues,
  label,
  next,
  onNext,
  style,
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
  /** How its room yields in the board's column. */
  style: StyleProp<ViewStyle>;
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
    const fits = areaScale({
      measured: plate.height,
      room,
      scale,
      padding: 2 * crosswordLayout.cluePadding,
      floor: crossingCrosswordLayout.clueLeastScale,
      margin: crossingCrosswordLayout.clueFitMargin,
    });
    if (fits !== scale) setFit({ for: fitFor, scale: fits });
  }, [plate, clue, room, scale, fitFor]);
  return (
    // A row of bars as wide as the room each: the current one, then a hidden bar for every
    // clue past the room's edge. The row is as tall as its tallest bar on any width and font size.
    <View
      testID={`${testID}-room`}
      style={[styles.clueRoom, style, least === undefined ? undefined : { minHeight: least }]}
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
    <View style={[styles.clueNumber, { backgroundColor: colors.panelButton }]}>
      <Text
        {...roleTextSize('crosswordClueBadge')}
        style={[typeStyle('crosswordClueBadge', tokens), { color: colors.onPanelButton }]}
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
          <Text {...roleTextSize('crosswordClue')} style={clueStyle}>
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
        <Text testID={`${testID}-clue`} {...roleTextSize('crosswordClue')} style={clueStyle}>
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
  // The room the grid may take: its full size at most.
  room: { alignSelf: 'stretch', alignItems: 'center' },
  grid: { gap: crossingCrosswordLayout.cellGap },
  row: { flexDirection: 'row', gap: crossingCrosswordLayout.cellGap },
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellNumber: { position: 'absolute' },
  cellNumberMiddle: { left: 0, right: 0, textAlign: 'center' },
  clueRoom: {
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
