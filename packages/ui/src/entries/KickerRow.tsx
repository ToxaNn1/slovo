import { createContext, useContext, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { cornerTile } from '../tokens';

/**
 * Told by a red kind plate (`EntryKicker`) beside the corner tiles when its
 * label does not fit on one line there.
 */
const PlateFitContext = createContext<(() => void) | undefined>(undefined);

/** The row's ear for its kind plate running out of room; absent where the plate stands alone. */
export function usePlateFit() {
  return useContext(PlateFitContext);
}

/**
 * The top line of an Entry card's body. With no `corner` it is the card's
 * kicker alone, if it has one. With the corner actions (XSwipe bar 6) the
 * kicker takes the room left of them in one row, level with their middle
 * (board p1), the tiles at its right end at their own width, so they never
 * cover a word of it; a card with no kicker keeps the row, the tiles alone at
 * its right, over its headline. A red kind plate never cuts its kind: when it
 * does not fit beside the tiles on one line, as «ФРАЗЕОЛОГІЗМ» on a narrow
 * phone or at a large text size, it drops whole onto its own line under them,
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

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: cornerTile.kickerGap,
    minHeight: cornerTile.rowHeight,
  },
  tilesOnly: { justifyContent: 'flex-end' },
  kicker: { flex: 1, minWidth: 0 },
  below: { marginTop: cornerTile.kickerGap },
});
