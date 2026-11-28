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
 * Where a white cell of `side` draws its number and how far its letter moves
 * down: the number keeps the board's corner, scaled with the cell, and the
 * letter keeps the middle unless the number, larger with the text size, would
 * reach its capital's top; then the letter moves down under the number, never
 * past the cell's foot.
 */
function cellInk(side: number, fontScale: number, numbered: boolean) {
  const ratio = side / crossingCrosswordLayout.cell;
  const numberLeft = crosswordLayout.cellNumberLeft * ratio;
  const numberTop = crosswordLayout.cellNumberTop * ratio;
  if (!numbered) return { numberLeft, numberTop, letterDrop: 0 };
  const scale = Math.min(fontScale, fontScaleCap.number);
  const numberBottom = numberTop + roleSize('crosswordCellNumber').lineHeight * ratio * scale;
  const capital =
    crossingCrosswordLayout.capHeight * roleSize('crosswordLetter').fontSize * ratio * scale;
  const capitalTop = (side - capital) / 2;
  const drop = Math.max(0, numberBottom + crossingCrosswordLayout.numberGap - capitalTop);
  return { numberLeft, numberTop, letterDrop: Math.min(drop, capitalTop - numberTop) };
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
  const cellLayout = cellInk(side, fontScale, cell.number !== undefined);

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
          cell.current && { borderWidth: crosswordLayout.ring, borderColor: colors.ink },
        ]}
      >
        {cell.number !== undefined && (
          <Text
            maxFontSizeMultiplier={fontScaleCap.number}
            style={[
              typeStyle('crosswordCellNumber', tokens),
              scaledRole('crosswordCellNumber', side),
              styles.cellNumber,
              { left: cellLayout.numberLeft, top: cellLayout.numberTop, color: ink },
            ]}
          >
            {String(cell.number)}
          </Text>
        )}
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
 * «next», which moves to the next open Word. It keeps the room of a clue of
 * three lines whatever its clue, so the grid over it keeps its size as the
 * Words change.
 */
export function CrossingClueBar({
  number,
  clue,
  label,
  next,
  onNext,
  testID,
}: {
  /** The chip, such as «1→». */
  number: string;
  clue: string;
  /** What VoiceOver reads for the clue: its number, direction and clue. */
  label: string;
  /** What VoiceOver reads for «next», such as «Наступне слово». */
  next: string;
  onNext: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  // The clue bar is the key ink plate in both Themes, as board 08 draws it.
  const plate = useSchemeColors('light');
  const { fontScale } = useWindowDimensions();
  const clueLine = roleSize('crosswordClue').lineHeight * Math.min(fontScale, fontScaleCap.text);
  const room = CLUE_LINES * clueLine + 2 * crosswordLayout.cluePadding;
  return (
    <View testID={`${testID}-room`} style={[styles.clueRoom, { minHeight: room }]}>
      <View
        testID={testID}
        style={[styles.clueBar, { backgroundColor: plate.ink, borderRadius: radii.tile }]}
      >
        <View
          accessible
          accessibilityLabel={label}
          accessibilityLiveRegion="polite"
          {...voice}
          style={styles.clueText}
        >
          <View style={[styles.clueNumber, { backgroundColor: colors.accent }]}>
            <Text
              maxFontSizeMultiplier={fontScaleCap.number}
              style={[typeStyle('crosswordClueNumber', tokens), { color: colors.onAccent }]}
            >
              {number}
            </Text>
          </View>
          <Text
            testID={`${testID}-clue`}
            maxFontSizeMultiplier={fontScaleCap.text}
            style={[typeStyle('crosswordClue', tokens), styles.clue, { color: plate.background }]}
          >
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
          <Text style={[typeStyle('crosswordClueNumber', tokens), { color: plate.background }]}>
            →
          </Text>
        </PressedTile>
      </View>
    </View>
  );
}

/** The lines of clue the clue bar keeps room for: the longest clue's on a phone. */
const CLUE_LINES = 3;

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
  clueRoom: { alignSelf: 'stretch', marginTop: crossingCrosswordLayout.clueGap },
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
