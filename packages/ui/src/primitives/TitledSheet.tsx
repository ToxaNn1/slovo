import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { sheetLayout } from '../tokens';
import { BottomSheet, SheetScrollView } from './BottomSheet';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { SheetTitle } from './SheetParts';

/**
 * The bottom sheet of board 09 (XSaved), for the Collection menu, name,
 * delete, share and the Due Quiz: the slanted top with the ink title plate,
 * which wraps a long title, the content, and the cancel button last. The
 * cancel button, a tap on the backdrop, a drag on the top and VoiceOver's
 * escape gesture ask
 * `onClose`; the caller turns `visible` off, and `onDismissed` runs once the
 * sheet has slid away. With a `footer`, the footer stands where the cancel
 * button was, clear of the content's fade, and the cancel is an X at the top
 * right, read as the cancel label.
 */
export function TitledSheet({
  visible,
  title,
  cancelLabel,
  onClose,
  onDismissed,
  children,
  aside,
  titleLines,
  topKey,
  footer,
  testID,
}: {
  visible: boolean;
  /** The plate's text, in the Edition's language. */
  title: string;
  /** The cancel button's label, in the Edition's language. */
  cancelLabel: string;
  onClose: () => void;
  onDismissed?: (() => void) | undefined;
  children: ReactNode;
  /** What stands at the right of the title plate, on its line, such as the Due Quiz's place. */
  aside?: ReactNode;
  /** The most lines of the title plate, its last cut short with «…»: a name that may be one long word keeps to one. */
  titleLines?: number | undefined;
  /** When it changes, the content scrolls back to its top, as the Due Quiz's next Word. */
  topKey?: string | number | undefined;
  /** What stands last in place of the cancel button, as the Due Quiz's «Далі» on a short screen. */
  footer?: ReactNode;
  testID?: string | undefined;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} onDismissed={onDismissed} testID={testID}>
      {aside === undefined && footer === undefined ? (
        <SheetTitle numberOfLines={titleLines}>{title}</SheetTitle>
      ) : (
        <View style={styles.head}>
          <View style={styles.titlePlace}>
            <SheetTitle numberOfLines={titleLines}>{title}</SheetTitle>
          </View>
          {aside}
          {footer !== undefined && (
            <IconButton
              icon="close"
              accessibilityLabel={cancelLabel}
              onPress={onClose}
              testID={testID === undefined ? undefined : `${testID}-close`}
            />
          )}
        </View>
      )}
      {/* The content scrolls when the sheet reaches the screen's height, as the Due Quiz at the
          largest text on iPhone SE, so «Далі» and the cancel button stay in reach (app pass 07.12). */}
      <SheetScrollView
        contentContainerStyle={styles.content}
        topKey={topKey}
        testID={testID === undefined ? undefined : `${testID}-content`}
      >
        {children}
      </SheetScrollView>
      {footer ?? (
        <Button
          variant="ghost"
          label={cancelLabel}
          onPress={onClose}
          testID={testID === undefined ? undefined : `${testID}-cancel`}
        />
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // The sheet's one gap, between the content's parts too, so every button sits the same gap apart.
  content: { gap: sheetLayout.gap },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: sheetLayout.gap,
  },
  titlePlace: { flexShrink: 1 },
});
