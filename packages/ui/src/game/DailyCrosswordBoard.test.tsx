import { describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useState, type ReactElement } from 'react';
import { Dimensions, Pressable, StyleSheet, Text } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import {
  coreTokens,
  DailyCrosswordBoard,
  EditionProvider,
  TokensProvider,
  type CrossingGridCell,
  type CrosswordPlace,
  type WheelMiss,
} from '@slovo/ui';
import { testStrings } from '../test-strings';
import {
  crossingCrosswordLayout,
  crosswordLayout,
  fontScaleCap,
  minTouchTarget,
  offsetShadow,
  typeRoles,
} from '../tokens';

/** How many times each tile drew, by its testID: a cell draws one tile. */
const mockTileRenders = new Map<string, number>();
jest.mock('../primitives/PressedTile', () => {
  const actual = jest.requireActual<typeof import('../primitives/PressedTile')>(
    '../primitives/PressedTile',
  );
  return {
    ...actual,
    PressedTile: (props: Parameters<typeof actual.PressedTile>[0]) => {
      if (props.testID !== undefined)
        mockTileRenders.set(props.testID, (mockTileRenders.get(props.testID) ?? 0) + 1);
      return actual.PressedTile(props);
    },
  };
});

const answer = ['c', 'a', 't'];
const wheelLetters = ['t', 'c', 'a'];
const texts = {
  next: 'Next word',
  wheelHint: 'Trace the letters to spell the word',
  wheelHintShort: 'Trace the word',
  miss: 'A slip crept in',
  solved: 'Solved!',
  check: 'Check',
  tileLabel: (letter: string) => `Letter ${letter}`,
};
const noop = () => undefined;

/**
 * The board as a screen drives it: a trace that spells the answer solves (the
 * `solved` mark), any other is a miss; the grid, the clue and the rest come as given.
 */
function Board({
  cells = [[{ kind: 'block' }]],
  clue = { number: '1→', text: 'A pet', label: '1 across. A pet' },
  clues,
  entered = false,
  solved = false,
  accessibleMode = false,
  onSelect = noop,
  onNext = noop,
}: {
  cells?: readonly (readonly CrossingGridCell[])[];
  clue?: { number: string; text: string; label: string };
  clues?: readonly { number: string; clue: string }[];
  entered?: boolean;
  solved?: boolean;
  accessibleMode?: boolean;
  onSelect?: (place: CrosswordPlace) => void;
  onNext?: () => void;
}) {
  const [state, setState] = useState<{
    trace: readonly number[];
    miss: WheelMiss | undefined;
    spelled: boolean;
    coach: boolean;
  }>({ trace: [], miss: undefined, spelled: false, coach: true });
  const release = (now: typeof state): typeof state => {
    const spelled = now.trace.map((tile) => wheelLetters[tile] ?? '');
    if (spelled.join('') === answer.join('')) return { ...now, trace: [], spelled: true };
    if (spelled.length === 0) return now;
    return { ...now, trace: [], miss: { key: (now.miss?.key ?? 0) + 1, letters: spelled } };
  };
  return (
    <>
      <DailyCrosswordBoard
        play={{
          cells,
          clue,
          clues: clues ?? [{ number: clue.number, clue: clue.text }],
          wheel: wheelLetters,
          trace: state.trace,
          miss: state.miss,
          entered,
          coach: state.coach,
          select: onSelect,
          next: onNext,
          extend: (tile) => {
            setState((now) => ({
              ...now,
              coach: false,
              trace: now.trace.includes(tile) ? now.trace : [...now.trace, tile],
            }));
          },
          stepBack: () => {
            setState((now) => ({ ...now, trace: now.trace.slice(0, -1) }));
          },
          release: () => {
            setState(release);
          },
        }}
        solved={solved}
        accessibleMode={accessibleMode}
        texts={texts}
        testID="board"
      />
      {state.spelled && <Text testID="solved" />}
    </>
  );
}

const renderIn = async (ui: ReactElement, colorScheme: 'light' | 'dark' = 'light') => {
  await render(
    <GestureHandlerRootView>
      <TokensProvider tokens={coreTokens} colorScheme={colorScheme}>
        <EditionProvider edition={{ locale: 'uk' }} strings={testStrings({})}>
          {ui}
        </EditionProvider>
      </TokensProvider>
    </GestureHandlerRootView>,
  );
};

/** The centre of a tile, as the wheel lays tiles out on its circle. */
const centreOf = (index: number) => {
  const { wheel, orbit } = crossingCrosswordLayout;
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / wheelLetters.length;
  return { x: wheel / 2 + orbit * Math.cos(angle), y: wheel / 2 + orbit * Math.sin(angle) };
};

/** A point `share` of a tile's side from the tile's centre, away from the wheel's centre. */
const nearTile = (index: number, share: number) => {
  const { wheel, orbit, tile } = crossingCrosswordLayout;
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / wheelLetters.length;
  const reach = orbit + share * tile;
  return { x: wheel / 2 + reach * Math.cos(angle), y: wheel / 2 + reach * Math.sin(angle) };
};

const drag = async (tiles: number[]) => {
  await dragThrough(tiles.map(centreOf));
};

const dragThrough = async (points: { x: number; y: number }[]) => {
  const [first, ...rest] = points;
  await act(() => {
    fireGestureHandler(getByGestureTestId('board-wheel-trace'), [
      { state: State.BEGAN, ...first },
      ...rest.map((point) => ({ state: State.ACTIVE, ...point })),
      { state: State.END, ...points[points.length - 1] },
    ]);
  });
};

describe('DailyCrosswordBoard: the Letter Wheel', () => {
  it('spells the trace in path chips and solves when the finger lifts on the answer', async () => {
    await renderIn(<Board />);
    expect(screen.getByTestId('board-wheel-coach', { includeHiddenElements: true })).toBeTruthy();
    await drag([1, 2, 0]);
    expect(screen.queryByTestId('board-wheel-coach', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('solved')).toBeTruthy();
  });

  it('drops a trace the system cancels, unchecked, so the next trace starts afresh', async () => {
    await renderIn(<Board />);
    const [first, ...rest] = [1, 2, 0].map(centreOf);
    await act(() => {
      fireGestureHandler(getByGestureTestId('board-wheel-trace'), [
        { state: State.BEGAN, ...first },
        ...rest.map((point) => ({ state: State.ACTIVE, ...point })),
        { state: State.CANCELLED, ...centreOf(0) },
      ]);
    });
    expect(screen.queryByTestId('solved')).toBeNull();
    expect(screen.queryByTestId('board-wheel-chip-0')).toBeNull();
    await drag([1, 2, 0]);
    expect(screen.getByTestId('solved')).toBeTruthy();
  });

  it('shows a trace that spelled nothing as a miss in the path chips', async () => {
    await renderIn(<Board />);
    await drag([0, 1]);
    expect(screen.queryByTestId('solved')).toBeNull();
    expect(screen.getByTestId('board-wheel-path')).toHaveProp('accessibilityLabel', 'tc');
  });

  it('draws the path chips uppercase, as the tiles', async () => {
    await renderIn(<Board />);
    await drag([0, 1]);
    for (const [i, letter] of ['t', 'c'].entries()) {
      const chip = within(screen.getByTestId(`board-wheel-chip-${String(i)}`)).getByText(letter);
      expect(chip).toHaveStyle({ textTransform: 'uppercase' });
    }
  });

  it('catches the finger 0.3 of a tile from a tile centre but not 0.4, near the tile edge', async () => {
    await renderIn(<Board />);
    await dragThrough([centreOf(1), nearTile(2, 0.4), centreOf(0)]);
    expect(screen.queryByTestId('solved')).toBeNull();
    expect(screen.getByTestId('board-wheel-path')).toHaveProp('accessibilityLabel', 'ct');
    await dragThrough([centreOf(1), nearTile(2, 0.3), centreOf(0)]);
    expect(screen.getByTestId('solved')).toBeTruthy();
  });

  it('traces by buttons and Check in accessible mode, a tap on the last tile stepping back', async () => {
    await renderIn(<Board accessibleMode />);
    expect(screen.queryByTestId('board-wheel-coach', { includeHiddenElements: true })).toBeNull();
    await fireEvent.press(screen.getByLabelText('Letter c'));
    await fireEvent.press(screen.getByLabelText('Letter t'));
    await fireEvent.press(screen.getByLabelText('Letter t'));
    await fireEvent.press(screen.getByLabelText('Letter a'));
    expect(screen.getByTestId('board-wheel-path')).toHaveProp('accessibilityLabel', 'ca');
    await fireEvent.press(screen.getByLabelText('Letter t'));
    await fireEvent.press(screen.getByText('Check'));
    expect(screen.getByTestId('solved')).toBeTruthy();
  });
});

describe('DailyCrosswordBoard: the grid and the clue bar', () => {
  const cell = (over: Partial<Extract<CrossingGridCell, { kind: 'cell' }>>): CrossingGridCell => ({
    kind: 'cell',
    letter: undefined,
    number: undefined,
    current: false,
    solved: false,
    label: '',
    ...over,
  });

  it('asks to select a tapped cell and reads cells and the clue with number and direction', async () => {
    const onSelect = jest.fn();
    const onNext = jest.fn();
    await renderIn(
      <Board
        cells={[
          [cell({ number: 1, current: true, label: '1 across, cell 1' }), { kind: 'block' }],
          [cell({ letter: 'a', solved: true, label: 'a' }), cell({})],
        ]}
        clue={{ number: '1', text: 'A pet that purrs', label: '1 across. A pet that purrs' }}
        onSelect={onSelect}
        onNext={onNext}
      />,
    );
    await fireEvent.press(screen.getByLabelText('1 across, cell 1'));
    expect(onSelect).toHaveBeenCalledWith({ row: 0, column: 0 });
    expect(
      screen.getByTestId('board-grid-0-1-block', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.getByLabelText('1 across. A pet that purrs')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Next word'));
    expect(onNext).toHaveBeenCalled();
  });

  it('draws again only the cells a play changes, though the grid comes as new cells', async () => {
    const grid = (letter: string | undefined): CrossingGridCell[][] => [
      [cell({ letter, current: true, label: 'a' }), cell({ current: true, label: 'b' })],
      [cell({ label: 'c' }), cell({ label: 'd' })],
    ];
    const onSelect = jest.fn();
    function Replayed() {
      const [cells, setCells] = useState(() => grid(undefined));
      return (
        <>
          <Pressable
            testID="play"
            accessibilityRole="button"
            onPress={() => {
              setCells(grid('a'));
            }}
          />
          <Board cells={cells} onSelect={onSelect} />
        </>
      );
    }
    await renderIn(<Replayed />);
    mockTileRenders.clear();

    await fireEvent.press(screen.getByTestId('play'));

    // Of the grid's cells, only the one whose letter changed draws again.
    const cells = [...mockTileRenders.keys()].filter((id) => id.startsWith('board-grid-'));
    expect(cells).toEqual(['board-grid-0-0']);
  });

  it('shrinks its cells to the room the screen leaves it, and never past the board size', async () => {
    const { cell: side, cellGap } = crossingCrosswordLayout;
    const edge = offsetShadow.rest.depth;
    const block: CrossingGridCell = { kind: 'block' };
    await renderIn(
      <Board
        cells={[
          [block, block],
          [block, block],
        ]}
        onSelect={jest.fn()}
      />,
    );
    const blockCell = () =>
      screen.getByTestId('board-grid-0-0-block', { includeHiddenElements: true });
    expect(blockCell()).toHaveStyle({ width: side, height: side });

    // A short screen leaves the grid 100 pt of height: two rows, their tile edges and a gap fit in it.
    await fireEvent(screen.getByTestId('board-grid-room'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 100 } },
    });
    const short = (100 - cellGap) / 2 - edge;
    expect(blockCell()).toHaveStyle({ width: short, height: short });

    // A narrow one: the width decides.
    await fireEvent(screen.getByTestId('board-grid-room'), 'layout', {
      nativeEvent: { layout: { width: 80, height: 300 } },
    });
    expect(blockCell()).toHaveStyle({ width: (80 - cellGap) / 2 });

    // Room to spare keeps the board's cell.
    await fireEvent(screen.getByTestId('board-grid-room'), 'layout', {
      nativeEvent: { layout: { width: 600, height: 600 } },
    });
    expect(blockCell()).toHaveStyle({ width: side });
  });

  it('keeps an unselected cell’s number in its corner and over its letter, on a short screen too', async () => {
    await renderIn(
      <Board
        cells={[[cell({ number: 5, letter: 'W' }), cell({ number: 6, letter: 'W', solved: true })]]}
        onSelect={jest.fn()}
      />,
    );
    const corner = (number: string, testID: string) => {
      const style = StyleSheet.flatten(screen.getByText(number).props['style']) as {
        left: number;
        top: number;
      };
      const texts = within(screen.getByTestId(`${testID}-face`)).getAllByText(/./);
      return { left: style.left, top: style.top, last: texts.at(-1) === screen.getByText(number) };
    };
    const same = () => {
      const plain = corner('5', 'board-grid-0-0');
      expect(plain).toEqual(corner('6', 'board-grid-0-1'));
      expect(plain).toMatchObject({ last: true });
      expect(plain.left).toBeGreaterThanOrEqual(crosswordLayout.ring);
    };
    same();
    // The SE leaves the grid little room: its cells shrink to the least.
    await fireEvent(screen.getByTestId('board-grid-room'), 'layout', {
      nativeEvent: { layout: { width: 40, height: 40 } },
    });
    same();
  });

  it.each([1, 1.3, 3.12])(
    'draws the selected cell’s number inside its ring and above its letter at every cell size (text size %s)',
    async (fontScale) => {
      const window = Dimensions.get('window');
      Dimensions.set({ window: { ...window, fontScale } });
      try {
        await renderIn(
          <Board
            cells={[
              [
                cell({ number: 1, letter: 'W', current: true }),
                cell({ number: 12, letter: 'W', current: true, solved: true }),
              ],
            ]}
            onSelect={jest.fn()}
          />,
        );
        const scale = Math.min(fontScale, fontScaleCap.number);
        const { ring } = crosswordLayout;
        const radius = coreTokens.radii.tile;
        /** Whether a point of a face of `side` lies inside its ring, where its round corners leave room. */
        const insideRing = (side: number, x: number, y: number) => {
          const centre = Math.max(Math.min(radius, side / 2), ring);
          const dx = Math.max(0, centre - x, x - (side - centre));
          const dy = Math.max(0, centre - y, y - (side - centre));
          return Math.hypot(dx, dy) <= centre - ring + 0.001;
        };
        const check = (number: string, testID: string) => {
          const face = StyleSheet.flatten(screen.getByTestId(`${testID}-face`).props['style']) as {
            width: number;
            borderWidth: number;
          };
          const side = face.width;
          expect(face.borderWidth).toBe(ring);
          const numberStyle = StyleSheet.flatten(screen.getByText(number).props['style']) as {
            left?: number;
            right?: number;
            top: number;
            fontSize: number;
            lineHeight: number;
            textAlign?: string;
          };
          const width =
            number.length * crossingCrosswordLayout.digitWidth * numberStyle.fontSize * scale;
          const x0 =
            numberStyle.textAlign === 'center'
              ? (side - width) / 2
              : (numberStyle.left ?? 0) + ring;
          const y0 = numberStyle.top + ring;
          const y1 = y0 + numberStyle.lineHeight * scale;
          for (const [x, y] of [
            [x0, y0],
            [x0 + width, y0],
            [x0, y1],
            [x0 + width, y1],
          ] as const) {
            expect(insideRing(side, x, y)).toBe(true);
          }
          // The letter's capitals start below the number, past the room kept between them.
          const letters = within(screen.getByTestId(`${testID}-face`)).getAllByText(/./);
          // The letter is a graphic: drawn at its own size, never grown with the text size.
          expect(letters[0]).toHaveProp('maxFontSizeMultiplier', fontScaleCap.fixed);
          // The number in its corner grows only as far as a number in a small box may.
          expect(letters[1]).toHaveProp('maxFontSizeMultiplier', fontScaleCap.number);
          const letter = StyleSheet.flatten(letters[0]?.props['style']) as {
            fontSize: number;
            transform?: { translateY: number }[];
          };
          const capital = crossingCrosswordLayout.capHeight * letter.fontSize;
          const drop = letter.transform?.[0]?.translateY ?? 0;
          expect((side - capital) / 2 + drop).toBeGreaterThanOrEqual(
            y1 + crossingCrosswordLayout.numberGap - 0.001,
          );
          // The capitals never pass the ring at the cell's foot.
          expect((side + capital) / 2 + drop).toBeLessThanOrEqual(side - ring);
          expect(letters.at(-1)).toBe(screen.getByText(number));
        };
        check('1', 'board-grid-0-0');
        check('12', 'board-grid-0-1');
        // The SE leaves the grid little room: its cells shrink to the least, round under the ring.
        await fireEvent(screen.getByTestId('board-grid-room'), 'layout', {
          nativeEvent: { layout: { width: 40, height: 40 } },
        });
        expect(screen.getByTestId('board-grid-0-0-face')).toHaveStyle({
          width: crossingCrosswordLayout.minCell,
        });
        check('1', 'board-grid-0-0');
        check('12', 'board-grid-0-1');
      } finally {
        await screen.unmount();
        Dimensions.set({ window });
      }
    },
  );

  it('never draws a cell below the smallest legible side, and keeps the room for it', async () => {
    const { minCell, cellGap } = crossingCrosswordLayout;
    const edge = offsetShadow.rest.depth;
    await renderIn(
      <Board
        cells={[
          [cell({ label: 'r0c0' }), cell({ label: 'r0c1' })],
          [cell({ label: 'r1c0' }), cell({ label: 'r1c1' })],
        ]}
        onSelect={jest.fn()}
      />,
    );
    // The room never shrinks past two rows of the smallest cells, their edges and a gap.
    expect(screen.getByTestId('board-grid-room')).toHaveStyle({
      minHeight: 2 * (minCell + edge) + cellGap,
    });

    // A room squeezed to almost nothing still draws the smallest cells, never tiny or negative ones.
    await fireEvent(screen.getByTestId('board-grid-room'), 'layout', {
      nativeEvent: { layout: { width: 20, height: 10 } },
    });
    expect(screen.getByTestId('board-grid-1-1-face')).toHaveStyle({
      width: minCell,
      height: minCell,
    });
  });

  // App pass 06.12: on iPhone SE cells of 22 points carried numbers of about 4, on the ring or over a letter.
  it('on the smallest phone keeps a larger least cell, a readable number in its corner and corners that round with the cell', async () => {
    const { short, cellGap } = crossingCrosswordLayout;
    const edge = offsetShadow.rest.depth;
    const window = Dimensions.get('window');
    Dimensions.set({ window: { ...window, height: 667 } });
    try {
      await renderIn(
        <Board
          cells={[
            [cell({ number: 1, letter: 'W', current: true }), cell({ letter: 'W' })],
            [cell({ number: 2, letter: 'W' }), { kind: 'block' }],
          ]}
          onSelect={jest.fn()}
        />,
      );
      expect(screen.getByTestId('board-grid-room')).toHaveStyle({
        minHeight: 2 * (short.minCell + edge) + cellGap,
      });
      await fireEvent(screen.getByTestId('board-grid-room'), 'layout', {
        nativeEvent: { layout: { width: 20, height: 10 } },
      });
      const radius = (coreTokens.radii.tile * short.minCell) / crossingCrosswordLayout.cell;
      expect(screen.getByTestId('board-grid-0-0-face')).toHaveStyle({
        width: short.minCell,
        borderRadius: radius,
      });
      expect(
        screen.getByTestId('board-grid-1-1-block', { includeHiddenElements: true }),
      ).toHaveStyle({ borderRadius: radius });
      const place = (number: string) =>
        StyleSheet.flatten(screen.getByText(number).props['style']) as {
          left: number;
          top: number;
          fontSize: number;
          textAlign?: string;
        };
      // The selected cell's number sits where an unselected one's does, past the ring.
      const selected = place('1');
      const plain = place('2');
      expect(selected.fontSize).toBeGreaterThanOrEqual(short.number);
      expect(selected.textAlign).toBeUndefined();
      expect(plain.left).toBeCloseTo(selected.left + crosswordLayout.ring);
      expect(plain.top).toBeCloseTo(selected.top + crosswordLayout.ring);
    } finally {
      await screen.unmount();
      Dimensions.set({ window });
    }
  });

  it('widens the tap area of a cell smaller than a touch target into the gaps around it, never past them', async () => {
    const { minCell, cellGap } = crossingCrosswordLayout;
    await renderIn(
      <Board
        cells={[
          [cell({ label: 'r0c0' }), cell({ label: 'r0c1' })],
          [cell({ label: 'r1c0' }), cell({ label: 'r1c1' })],
        ]}
        onSelect={jest.fn()}
      />,
    );
    // At the board's side a cell is a touch target by itself.
    expect(screen.getByTestId('board-grid-1-1').props['hitSlop']).toBeUndefined();

    await fireEvent(screen.getByTestId('board-grid-room'), 'layout', {
      nativeEvent: { layout: { width: 20, height: 10 } },
    });
    const slop = Math.min(cellGap / 2, (minTouchTarget - minCell) / 2);
    expect(screen.getByTestId('board-grid-1-1')).toHaveProp('hitSlop', {
      left: slop,
      right: slop,
      top: slop,
      bottom: slop,
    });
  });

  it('fits letter cells with their pressed edge into the room the screen leaves', async () => {
    const { cell: boardSide, cellGap } = crossingCrosswordLayout;
    const edge = offsetShadow.rest.depth;
    await renderIn(
      <Board
        cells={[
          [cell({ label: 'r0c0' }), cell({ label: 'r0c1' })],
          [cell({ label: 'r1c0' }), cell({ label: 'r1c1' })],
        ]}
        onSelect={jest.fn()}
      />,
    );
    // Its room asks for the board's rows, each with its tile's edge under it.
    expect(screen.getByTestId('board-grid-room')).toHaveStyle({
      flexBasis: 2 * (boardSide + edge) + cellGap,
    });

    // 100 pt of height holds two rows, their two edges and a gap.
    await fireEvent(screen.getByTestId('board-grid-room'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 100 } },
    });
    const side = (100 - cellGap - 2 * edge) / 2;
    expect(screen.getByTestId('board-grid-1-1-face')).toHaveStyle({ width: side, height: side });
  });

  it('keeps the room of every clue’s bar, hidden beside the current one, as wide as the room', async () => {
    const long = 'A long clue that wraps to four lines on a narrow phone, and keeps going on.';
    await renderIn(
      <Board
        clues={[
          { number: '1→', clue: 'A pet' },
          { number: '2↓', clue: long },
        ]}
      />,
    );
    // A row of slots as wide as the room is as tall as its tallest bar, the current one hugs its clue.
    expect(screen.getByTestId('board-clue-room')).toHaveStyle({
      flexDirection: 'row',
      alignItems: 'flex-start',
    });
    const measure = screen.getByTestId('board-clue-measure-1', { includeHiddenElements: true });
    expect(measure).toHaveStyle({ width: '100%', flexShrink: 0, opacity: 0 });
    expect(within(measure).getByText(long, { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText(long)).toBeNull();
    expect(screen.getByTestId('board-clue-clue')).toHaveTextContent('A pet');
  });

  it('draws the clue bar as the dark plate in both Themes', async () => {
    const { light } = coreTokens.colors;
    for (const scheme of ['light', 'dark'] as const) {
      await renderIn(
        <Board
          clue={{ number: '1', text: 'A pet that purrs', label: '1 across. A pet that purrs' }}
        />,
        scheme,
      );
      expect(screen.getByTestId('board-clue')).toHaveStyle({ backgroundColor: light.ink });
      expect(screen.getByTestId('board-clue-clue')).toHaveStyle({ color: light.background });
    }
  });
});

describe('DailyCrosswordBoard: the room it shares out', () => {
  /** A number this view's flattened style sets, such as `flexShrink`. */
  const styleOf = (testID: string, key: string): unknown => {
    const style: unknown = StyleSheet.flatten(
      screen.getByTestId(testID, { includeHiddenElements: true }).props['style'],
    );
    return typeof style === 'object' && style !== null ? Reflect.get(style, key) : undefined;
  };
  const column = () => {
    const board = screen.getByTestId('board');
    const content: unknown = StyleSheet.flatten(board.props['contentContainerStyle']);
    return { scrolls: board.props['scrollEnabled'] as unknown, content };
  };
  const layOut = (testID: string, width: number, height: number) =>
    fireEvent(screen.getByTestId(testID, { includeHiddenElements: true }), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width, height } },
    });

  it('holds still to the screen while played, and scrolls with VoiceOver on or once solved', async () => {
    await renderIn(<Board />);
    expect(column()).toEqual({ scrolls: false, content: expect.objectContaining({ flex: 1 }) });

    await renderIn(<Board accessibleMode />);
    expect(column()).toEqual({
      scrolls: true,
      content: expect.objectContaining({ flexGrow: 1 }),
    });
    expect(column().content).not.toHaveProperty('flex');

    // Once solved, the solved line takes the place of the clue bar and the Letter Wheel.
    await renderIn(<Board solved />);
    expect(column().scrolls).toBe(true);
    expect(screen.getByTestId('board-solved')).toHaveTextContent('Solved!');
    expect(screen.queryByTestId('board-clue')).toBeNull();
    expect(screen.queryByTestId('board-wheel')).toBeNull();
  });

  it('on a short screen shrinks the grid to its least first, then the clue’s kept height, then the wheel', async () => {
    await renderIn(<Board />);
    const grid = Number(styleOf('board-grid-room', 'flexShrink'));
    const play = Number(styleOf('board-play', 'flexShrink'));
    const clue = Number(styleOf('board-clue-room', 'flexShrink'));
    const wheel = Number(styleOf('board-wheel-area', 'flexShrink'));
    // The clue bar and the wheel give up so little beside the grid that the grid yields first.
    expect(play).toBeGreaterThan(0);
    expect(play * 100).toBeLessThan(grid);
    // Inside, the clue bar gives up the height it keeps for a longer clue before the wheel any.
    expect(wheel).toBeGreaterThan(0);
    expect(wheel * 100).toBeLessThan(clue);
    // The grid never shrinks past its least cells, nor the wheel's column past nothing.
    expect(styleOf('board-grid-room', 'minHeight')).toBe(
      crossingCrosswordLayout.minCell + offsetShadow.rest.depth,
    );
  });

  it('draws the Letter Wheel at the room left it, never above its own side', async () => {
    const { wheel } = crossingCrosswordLayout;
    await renderIn(<Board />);
    expect(styleOf('board-wheel', 'transform')).toBeUndefined();

    await layOut('board-wheel-room', 300, wheel / 2);
    expect(styleOf('board-wheel', 'transform')).toEqual([{ scale: 0.5 }]);

    await layOut('board-wheel-room', 600, 600);
    expect(styleOf('board-wheel', 'transform')).toBeUndefined();
  });

  it('holds one line of help over the wheel: how to trace, shorter once a Word is in, or the miss', async () => {
    await renderIn(<Board />);
    const help = screen.getByText(texts.wheelHint);
    expect(help.props).toEqual(
      expect.objectContaining({
        numberOfLines: 1,
        adjustsFontSizeToFit: true,
        minimumFontScale: 0.6,
        maxFontSizeMultiplier: fontScaleCap.text,
      }),
    );
    expect(help).toHaveStyle({ color: coreTokens.colors.light.muted, textAlign: 'center' });

    await renderIn(<Board entered />);
    expect(screen.getByText(texts.wheelHintShort)).toBeTruthy();
    expect(screen.queryByText(texts.wheelHint)).toBeNull();

    await drag([0, 1]);
    const miss = screen.getByTestId('board-miss');
    expect(miss).toHaveTextContent(texts.miss);
    expect(miss).toHaveStyle({ color: coreTokens.colors.light.ink });
    expect(miss.props).toEqual(
      expect.objectContaining({ numberOfLines: 1, minimumFontScale: 0.6 }),
    );
    expect(screen.queryByText(texts.wheelHintShort)).toBeNull();
  });

  it('caps the clue under the largest text sizes and draws it smaller, whole, in a short room', async () => {
    await renderIn(<Board />);
    const clue = () => screen.getByTestId('board-clue-clue');
    /** The size the clue is drawn at. */
    const drawn = () => ({
      fontSize: Number(styleOf('board-clue-clue', 'fontSize')),
      lineHeight: Number(styleOf('board-clue-clue', 'lineHeight')),
    });
    const full = typeRoles.crosswordClue;
    expect(fontScaleCap.clue).toBeLessThan(fontScaleCap.text);
    expect(clue().props['maxFontSizeMultiplier']).toBe(fontScaleCap.clue);
    // Never a cut line or an ellipsis: the clue keeps every line it needs.
    expect(clue().props['numberOfLines']).toBeUndefined();
    expect(clue().props['adjustsFontSizeToFit']).toBeUndefined();
    expect(drawn()).toEqual({ fontSize: full.size, lineHeight: full.lineHeight });

    const room = (height: number) => layOut('board-clue-room', 343, height);
    const plate = (height: number) => layOut('board-clue-slot', 343, height);
    // The live plate stands out of the row, so the room never cuts the lines it lays out.
    expect(screen.getByTestId('board-clue-slot')).toHaveStyle({ position: 'absolute' });

    // At a normal text size the plate fits the room: the clue keeps the board's size.
    await room(141);
    await plate(120);
    expect(drawn()).toEqual({ fontSize: full.size, lineHeight: full.lineHeight });

    // In a short room the clue draws smaller, line height with it, until the plate fits.
    await room(83);
    await plate(200);
    const smaller = drawn();
    expect(smaller.fontSize).toBeLessThan(full.size);
    expect(smaller.fontSize).toBeGreaterThanOrEqual(
      full.size * crossingCrosswordLayout.clueLeastScale,
    );
    expect(smaller.lineHeight / smaller.fontSize).toBeCloseTo(full.lineHeight / full.size);
    // Once it fits, it stays.
    await plate(80);
    expect(drawn()).toEqual(smaller);

    // The room never goes under the least bar, so a plate is never clipped.
    await layOut('board-clue-least', 343, 83);
    expect(screen.getByTestId('board-clue-room')).toHaveStyle({ minHeight: 83 });
  });
});
