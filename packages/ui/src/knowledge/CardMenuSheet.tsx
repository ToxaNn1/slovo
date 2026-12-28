import { STRESS_MARK } from '@slovo/core';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ActionMenuCancel, ActionMenuGroup, type ActionMenuRow } from '../primitives/ActionMenu';
import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { capitalMarkRoom, entryMenu, roleTextSize, typeStyle } from '../tokens';

/**
 * The bottom sheet a card's «⋯» button opens (redesign of 27.12, board 01A),
 * an Entry's and an Own Word's: a round top and a grabber, the `title`, its
 * stressed letter red, then `children` and one grouped list of `rows`. What
 * does not fit the screen scrolls inside the sheet over «Скасувати», plain
 * grey text. «Скасувати», a tap on the scrim and a drag on its top ask
 * `onClose`; `onDismissed` runs once the sheet has slid away.
 */
export function CardMenuSheet({
  visible,
  title,
  rows,
  children,
  onClose,
  onDismissed,
  testID,
  rowsTestID = testID,
}: {
  visible: boolean;
  title: string;
  rows: readonly ActionMenuRow[];
  children?: ReactNode;
  onClose: () => void;
  onDismissed?: (() => void) | undefined;
  testID: string;
  /** What a row's testID starts with, its key after it: the sheet's own unless given. */
  rowsTestID?: string;
}) {
  const { strings, voice } = useEdition();
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const compact = useCompactLayout();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onDismissed={onDismissed}
      top="grabber"
      testID={testID}
    >
      <View style={[styles.menu, compact && styles.compactMenu]}>
        <SheetScrollView
          testID={`${testID}-scroll`}
          style={styles.scroll}
          contentContainerStyle={styles.blocks}
        >
          <WholeWordsText
            {...roleTextSize('entryMenuHeading')}
            {...voice}
            accessibilityRole="header"
            text={title}
            typeRole="entryMenuHeading"
            style={[typeStyle('entryMenuHeading', tokens), { color: colors.ink }]}
            falling={undefined}
            stressed={{ mark: STRESS_MARK, style: { color: colors.accent } }}
            testID={`${testID}-title`}
          />
          {children}
          {rows.length > 0 && (
            <ActionMenuGroup
              rows={rows}
              role="menuRow"
              plate={{
                ...(colorScheme === 'light'
                  ? { fill: colors.background, pressedFill: colors.surfaceSunken }
                  : { fill: colors.tile, pressedFill: colors.surface }),
                rowMinHeight: compact ? entryMenu.row.compactMinHeight : entryMenu.row.minHeight,
                line: entryMenu.row.line,
              }}
              testID={rowsTestID}
            />
          )}
        </SheetScrollView>
        <ActionMenuCancel
          label={strings.knowledge.swipe.menu.close}
          onPress={onClose}
          minHeight={entryMenu.cancel.minHeight}
          testID={`${testID}-close`}
        />
      </View>
    </BottomSheet>
  );
}

const headingRoom = capitalMarkRoom('entryMenuHeading');

const styles = StyleSheet.create({
  menu: { flexShrink: 1, gap: entryMenu.gap },
  compactMenu: { marginHorizontal: 0 - entryMenu.compactOut },
  // The scroll starts higher by the room of the heading's capital marks, so its edge cuts none.
  scroll: { marginTop: 0 - headingRoom },
  blocks: { gap: entryMenu.gap, paddingTop: entryMenu.headingTop + headingRoom },
});
