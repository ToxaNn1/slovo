'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { ReactElement, ReactNode } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { ListScroll } from '../primitives/ScrollToTop';
import { CascadeList, useCascade } from '../primitives/useCascade';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  categoryCover,
  categoryGrid as place,
  curatedGridBox,
  STACK_AT_FONT_SCALE,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useTextScale } from '../text-scale';
import { CategoryCover } from './CategoryCover';
import {
  CategoryTile,
  shapeAt,
  toneByPosition,
  type CategoryShapes,
  type CategoryTileBox,
  type CategoryTone,
} from './CategoryTile';

/** One tile of a grid: what it opens and the name it shows. */
export interface GridTile {
  readonly id: string;
  readonly name: string;
  /** What VoiceOver reads for the tile, when it is more than its name. */
  readonly accessibilityLabel?: string;
  /** A line under the name, such as a Curated Collection's count of Entries. */
  readonly count?: string | undefined;
  /** A small mark in the top corner, such as «Нова». */
  readonly mark?: string | undefined;
}

/**
 * A `TileGrid` of tiles with pictograms: each in the tone `toneAt` gives its
 * position and the shape pair at its position, wrapping past the set, unless
 * `shapes` gives each tile's pair by its position, or none.
 */
export function CategoryGrid({
  box,
  shapes,
  toneAt = toneByPosition,
  onOpen,
  testID,
  ...grid
}: Omit<TileGridProps, 'drawTile'> & {
  /** The tile's box; its width is the column's. */
  box: Omit<CategoryTileBox, 'width'>;
  shapes: readonly CategoryShapes[] | ((index: number) => CategoryShapes | undefined);
  toneAt?: (index: number) => CategoryTone;
  onOpen: (id: string) => void;
}) {
  return (
    <TileGrid
      {...grid}
      testID={testID}
      drawTile={({ id, name, accessibilityLabel, count, mark }, index) => (
        <CategoryTile
          testID={`${testID}-${id}`}
          name={name}
          accessibilityLabel={accessibilityLabel ?? name}
          count={count}
          mark={mark}
          tone={toneAt(index)}
          shapes={typeof shapes === 'function' ? shapes(index) : shapeAt(shapes, index)}
          box={box}
          onPress={() => {
            onOpen(id);
          }}
        />
      )}
    />
  );
}

/** k1, the grid of the Categories of Words: a `TileGrid` of three columns, each tile with its Category's picture. */
export function CategoryCoverGrid({
  onOpen,
  testID,
  ...grid
}: Omit<TileGridProps, 'drawTile' | 'columns'> & { onOpen: (id: string) => void }) {
  return (
    <TileGrid
      {...grid}
      columns={3}
      testID={testID}
      drawTile={({ id, name, accessibilityLabel }) => (
        <CategoryCover
          testID={`${testID}-${id}`}
          categoryId={id}
          name={name}
          accessibilityLabel={accessibilityLabel}
          height={categoryCover.grid.height}
          radius={categoryCover.grid.radius}
          onPress={() => {
            onOpen(id);
          }}
        />
      )}
    />
  );
}

interface TileGridProps {
  title: string;
  count: string;
  tiles: readonly GridTile[];
  columns: GridColumns;
  /** The tile at `index`; its width is the column's. */
  drawTile: (tile: GridTile, index: number) => ReactElement;
  /** How long after the one before a tile starts to rise in, in ms. */
  stagger?: number;
  /** What goes over the title, such as the screen's back link and its tool. */
  header?: ReactElement | undefined;
  /** What shows while there are no tiles. */
  empty?: ReactElement | undefined;
  /** The grid's scroll, for its «Нагору» button. */
  scroll?: ListScroll<FlatList<GridTile>> | undefined;
  testID: string;
}

/**
 * A full-screen grid of tiles (board 05.2): the title with its count on one
 * baseline, then the tiles in `columns` columns. The tiles cascade in one
 * after another; under Reduce Motion they only fade in. A `header` goes over
 * the title, across the whole width from the top, as a list's header would,
 * and `empty` shows in place of the tiles while there are none.
 */
function TileGrid({
  title,
  count,
  tiles,
  columns,
  drawTile,
  stagger = place.cascade.stagger,
  header,
  empty,
  scroll,
  testID,
}: TileGridProps) {
  const { colors } = useTokens();
  const width = columnWidth[columns];
  return (
    <CascadeList>
      <FlatList<GridTile>
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={scroll?.list}
        onScroll={scroll?.onScroll}
        onTouchStart={scroll?.onTouchStart}
        onScrollBeginDrag={scroll?.onScrollBeginDrag}
        testID={testID}
        data={tiles}
        keyExtractor={({ id }) => id}
        numColumns={columns}
        key={columns}
        ListHeaderComponent={
          <>
            {header !== undefined && <View style={styles.header}>{header}</View>}
            <GridTitle testID={`${testID}-title`} title={title} count={count} />
          </>
        }
        ListEmptyComponent={empty}
        // A header may hold a text field and its submit: a tap lands on the first
        // try, and the header moves over the keyboard.
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        renderItem={({ item, index }) => (
          <Cascade
            testID={`${testID}-${item.id}-cascade`}
            index={index}
            stagger={stagger}
            width={width}
          >
            {drawTile(item, index)}
          </Cascade>
        )}
        contentContainerStyle={styles.content}
        style={{ backgroundColor: colors.background }}
      />
    </CascadeList>
  );
}

/**
 * A few tiles in two columns, under a hero in place of a board-style screen's
 * cards (`RailBoard`'s `empty`), as a Category's Subcategories (ADR 0239):
 * each in the tone and the shape pair of its position, as in k1, with its
 * count, cascading in one after another. A tile opens its id.
 */
export function HeroTiles({
  tiles,
  onOpen,
  testID,
}: {
  tiles: readonly GridTile[];
  onOpen: (id: string) => void;
  /** A tile's is `${testID}-${id}`. */
  testID: string;
}) {
  return (
    <View testID={testID} style={styles.heroTiles}>
      {tiles.map(({ id, name, accessibilityLabel, count, mark }, index) => (
        <Cascade
          key={id}
          testID={`${testID}-${id}-cascade`}
          index={index}
          stagger={place.cascade.stagger}
          width={columnWidth[2]}
        >
          <CategoryTile
            testID={`${testID}-${id}`}
            name={name}
            accessibilityLabel={accessibilityLabel ?? name}
            count={count}
            mark={mark}
            tone={toneByPosition(index)}
            shapes={shapeAt(place.shapes, index)}
            box={curatedGridBox}
            onPress={() => {
              onOpen(id);
            }}
          />
        </Cascade>
      ))}
    </View>
  );
}

/**
 * A grid screen's title with its count on one baseline (board 05.2), read
 * as one header, «title, count».
 */
export function GridTitle({
  title,
  count,
  testID,
}: {
  title: string;
  count: string;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const large = useTextScale() >= STACK_AT_FONT_SCALE;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${title}, ${count}`}
      accessibilityLanguage={voice.accessibilityLanguage}
      style={styles.title}
    >
      {large ? (
        // Whole words, in a room of its own beside the count: one that hugged the title would
        // narrow with it at every measure.
        <View style={styles.largeTitle}>
          <WholeWordsText
            {...roleTextSize('gridTitle')}
            {...voice}
            text={title}
            typeRole="gridTitle"
            style={[typeStyle('gridTitle', tokens), { color: colors.ink }]}
          />
        </View>
      ) : (
        <Text
          {...roleTextSize('gridTitle')}
          {...voice}
          style={[typeStyle('gridTitle', tokens), styles.titleText, { color: colors.ink }]}
        >
          {title}
        </Text>
      )}
      <Text
        {...roleTextSize('gridCount')}
        {...voice}
        style={[typeStyle('gridCount', tokens), { color: colors.muted }]}
      >
        {count}
      </Text>
    </View>
  );
}

/** A column's share of the grid's width, by the number of columns. */
const columnWidth = { 2: '50%', 3: '33.3333%', 4: '25%' } as const;

/** How many columns a grid of Category tiles takes. */
export type GridColumns = keyof typeof columnWidth;

/** A tile's entrance: it rises in after `index` tiles, or under Reduce Motion fades in at once. */
function Cascade({
  index,
  stagger,
  width,
  testID,
  children,
}: {
  index: number;
  stagger: number;
  width: `${number}%`;
  testID: string;
  children: ReactNode;
}) {
  const shown = useCascade(index, {
    variant: 'rise',
    stagger,
    duration: place.cascade.duration,
  });
  return (
    <Animated.View testID={testID} style={[styles.cell, { width }, shown]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: place.padding.top,
    paddingHorizontal: place.padding.side - place.gap / 2,
    paddingBottom: place.padding.bottom,
  },
  title: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: place.gap,
    paddingHorizontal: place.gap / 2,
    paddingBottom: place.titleGap,
  },
  // Room for the last letter's overhang, pulled back so the count keeps its place.
  // It gives way to the count: on Android a title of two lines took the whole row (font 1.3).
  titleText: {
    flexShrink: 1,
    paddingRight: place.titleTail,
    marginRight: -place.titleTail,
  },
  largeTitle: { flex: 1 },
  cell: { padding: place.gap / 2 },
  // The cells' own padding is the gap, pulled out at the edges to the list's side.
  heroTiles: { flexDirection: 'row', flexWrap: 'wrap', margin: -place.gap / 2 },
  // Out of the grid's own padding: a header spans the screen as over a list.
  header: {
    marginTop: -place.padding.top,
    marginHorizontal: -(place.padding.side - place.gap / 2),
    paddingBottom: place.titleGap,
  },
});
