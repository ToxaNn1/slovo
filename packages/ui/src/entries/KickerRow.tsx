import { createContext, useContext, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { cornerTile } from '../tokens';

/**
 * Told by a plate (`EntryKicker`, `ReviewLabel`) beside the corner tiles when
 * its label does not fit on one line there.
 */
const PlateFitContext = createContext<(() => void) | undefined>(undefined);

/** The row's ear for its kind plate running out of room; absent where the plate stands alone. */
export function usePlateFit() {
  return useContext(PlateFitContext);
}

/**
 * How a plate's label keeps to one line. Beside the corner tiles it may wrap
 * and tells its row when it does, so the row drops it whole under them; alone
 * it shrinks a little rather than overrun its line.
 */
export function usePlateLine() {
  const reportTight = usePlateFit();
  if (reportTight === undefined) {
    return { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.8 };
  }
  return {
    onTextLayout: (event: { nativeEvent: { lines: readonly unknown[] } }) => {
      if (event.nativeEvent.lines.length > 1) reportTight();
    },
  };
}

/**
 * The top line of an Entry card's body. With no `corner` it is the card's
 * kicker alone, if it has one. With the corner actions (XSwipe bar 6) the
 * kicker takes the room left of them in one row, level with their middle
 * (board p1), the tiles at its right end at their own width, so they never
 * cover a word of it; a card with no kicker keeps the row, the tiles alone at
 * its right, over its headline. A plate never cuts its label: when it does not
 * fit beside the tiles on one line, as «ФРАЗЕОЛОГІЗМ» or «ПОВТОРЕННЯ» on a
 * narrow phone or at a large text size, it drops whole onto its own line under them,
 * over the headline.
 */
export function KickerRow({
  testID,
  corner,
  children,
}: {
  testID: string;
  corner: ReactNode | undefined;
  children?: ReactNode;
}) {
  const [below, setBelow] = useState(false);
  if (corner === undefined) return children;
  if (below) {
    return (
      <View testID={testID}>
        <View style={[styles.row, styles.tilesOnly]}>{corner}</View>
        <View testID={`${testID}-below`} style={styles.below}>
          {children}
        </View>
      </View>
    );
  }
  return (
    <View testID={testID} style={styles.row}>
      <View style={styles.kicker}>
        <PlateFitContext.Provider
          value={() => {
            setBelow(true);
          }}
        >
          {children}
        </PlateFitContext.Provider>
      </View>
      {corner}
    </View>
  );
}

/**
 * The top of the card of a Review that carries another tag too, its kind plate
 * or its kicker: the `corner` tiles on a row of their own, and under them that
 * tag on the left and «ПОВТОРЕННЯ» on the right of one row (owner 28.12). When
 * the two do not fit on one line, the label drops whole under the tag.
 */
export function ReviewKickerRows({
  testID,
  corner,
  tag,
  children,
}: {
  testID: string;
  corner: ReactNode | undefined;
  /** The card's kind plate or kicker, on the left. */
  tag: ReactNode;
  /** Its Review label, on the right. */
  children: ReactNode;
}) {
  return (
    <View testID={testID}>
      {corner !== undefined && <View style={[styles.row, styles.tilesOnly]}>{corner}</View>}
      <View testID={`${testID}-tags`} style={[styles.tags, corner !== undefined && styles.below]}>
        {/* Each in a box of its own, so the row levels their middles, whatever they align to alone. */}
        <View style={styles.tag}>{tag}</View>
        <View style={styles.tag}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: cornerTile.kickerGap,
    minHeight: cornerTile.rowHeight,
  },
  tilesOnly: { justifyContent: 'flex-end' },
  kicker: { flex: 1, minWidth: 0 },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: cornerTile.tagGap,
    rowGap: cornerTile.kickerGap,
  },
  tag: { flexShrink: 1 },
  below: { marginTop: cornerTile.kickerGap },
});
