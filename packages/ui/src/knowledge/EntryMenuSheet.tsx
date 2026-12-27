import { STRESS_MARK, type AnyEntryCard, type KnowledgeMark } from '@slovo/core';
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useConcealed } from '../entries/self-check';
import { ActionMenuCancel, ActionMenuGroup, type ActionMenuRow } from '../primitives/ActionMenu';
import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { useTokens } from '../providers/TokensProvider';
import { capitalMarkRoom, entryMenu, markSwitch, roleTextSize, typeStyle } from '../tokens';
import { MarkSwitch } from './MarkSwitch';

/**
 * The Knowledge Mark items of the sheet: the Entry's mark now, and what its items
 * do. `onSet` leaves the sheet open: it asks `onClose` itself once the switch is over.
 */
export interface EntryMenuMarks {
  readonly mark: KnowledgeMark | undefined;
  readonly onSet: (mark: KnowledgeMark) => void;
  readonly onClear: () => void;
}

/** The Pinned Word item of the sheet: whether this Entry is pinned to the widgets now, and what a tap does. */
export interface EntryMenuPin {
  readonly pinned: boolean;
  readonly onPress: () => void;
}

/**
 * The bottom sheet an Entry card's «⋯» button opens (redesign of 27.12, board
 * 01A), with a round top and a grabber, headed by what the Entry's row leads
 * with, its stressed letter red. The «Не знаю» / «Знаю» switch comes first (a
 * Correction's «Знаю» says «Я й так кажу правильно»), the Entry's mark raised
 * with a red tick; it is left out while Self-check conceals the card, and when
 * `marks` is not given. Then one grouped list with icons: «Зняти позначку»
 * while the Entry has a mark, as nothing else takes one off, «Поділитися»,
 * «Закріпити на віджеті» («Відкріпити» while it is the Pinned Word), «Не
 * показувати» and «Повідомити про помилку», each when given. What does not fit
 * the screen scrolls inside the sheet over «Скасувати», plain grey text.
 * An item asks for its action; the caller closes the sheet. A new mark alone is
 * set at once and the sheet asks `onClose` after `markSwitch.hold`, once the
 * raised half is seen in its new place (at once under Reduce Motion); no other
 * mark and no row is taken meanwhile, so a sheet a row opens never covers the
 * toast of the mark. «Скасувати», a tap on the scrim and a drag on its top ask `onClose`; `onDismissed` runs once the
 * sheet has slid away, for a sheet an item opens next.
 */
export function EntryMenuSheet({
  visible,
  entryTitle,
  entryKind,
  marks,
  onShare,
  pin,
  onHide,
  onReport,
  onClose,
  onDismissed,
  testID = 'entry-menu',
}: {
  visible: boolean;
  entryTitle: string;
  entryKind: AnyEntryCard['kind'];
  marks?: EntryMenuMarks | undefined;
  onShare?: (() => void) | undefined;
  pin?: EntryMenuPin | undefined;
  onHide?: (() => void) | undefined;
  onReport?: (() => void) | undefined;
  onClose: () => void;
  onDismissed?: (() => void) | undefined;
  testID?: string;
}) {
  const concealed = useConcealed();
  const { strings, voice } = useEdition();
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const compact = useCompactLayout();
  const menu = strings.knowledge.swipe.menu;
  const reduceMotion = useReduceMotion();
  /** The mark the reader changed, while the sheet shows the new one and waits to close. */
  const [answered, setAnswered] = useState<{ over: KnowledgeMark | undefined }>();
  if (!visible && answered !== undefined) setAnswered(undefined);
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (answered === undefined) return;
    const timer = setTimeout(() => {
      close();
    }, markSwitch.hold);
    return () => {
      clearTimeout(timer);
    };
  }, [answered]);
  const marking = concealed ? undefined : marks;
  const rows: ActionMenuRow[] = [
    // The row neither comes nor goes while the sheet waits to close.
    ...((answered === undefined ? marking?.mark : answered.over) === undefined
      ? []
      : [
          {
            key: 'clear',
            label: menu.clear,
            icon: 'clear' as const,
            onPress: () => {
              marking?.onClear();
            },
          },
        ]),
    ...(onShare === undefined
      ? []
      : [{ key: 'share', label: menu.share, icon: 'share' as const, onPress: onShare }]),
    ...(pin === undefined
      ? []
      : [
          {
            key: 'pin',
            label: pin.pinned ? menu.unpin : menu.pin,
            icon: 'pin' as const,
            onPress: pin.onPress,
          },
        ]),
    ...(onHide === undefined
      ? []
      : [{ key: 'hide', label: menu.hide, icon: 'hide' as const, onPress: onHide }]),
    ...(onReport === undefined
      ? []
      : [{ key: 'report', label: menu.report, icon: 'report' as const, onPress: onReport }]),
  ];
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
            text={entryTitle}
            typeRole="entryMenuHeading"
            style={[typeStyle('entryMenuHeading', tokens), { color: colors.ink }]}
            falling={undefined}
            stressed={{ mark: STRESS_MARK, style: { color: colors.accent } }}
            testID={`${testID}-title`}
          />
          {marking !== undefined && (
            <MarkSwitch
              mark={marking.mark}
              labels={{
                unknown: menu.marks.unknown,
                known: entryKind === 'correction' ? menu.marks.correctionKnown : menu.marks.known,
              }}
              answered={answered !== undefined}
              onSet={(mark) => {
                marking.onSet(mark);
                if (reduceMotion) onClose();
                else setAnswered({ over: marking.mark });
              }}
              testID={testID}
            />
          )}
          {rows.length > 0 && (
            <ActionMenuGroup
              rows={rows.map((row) => ({
                ...row,
                onPress: () => {
                  if (answered === undefined) row.onPress();
                },
              }))}
              role="menuRow"
              plate={{
                ...(colorScheme === 'light'
                  ? { fill: colors.background, pressedFill: colors.surfaceSunken }
                  : { fill: colors.tile, pressedFill: colors.surface }),
                rowMinHeight: compact ? entryMenu.row.compactMinHeight : entryMenu.row.minHeight,
                line: entryMenu.row.line,
              }}
              testID={testID}
            />
          )}
        </SheetScrollView>
        <ActionMenuCancel
          label={menu.close}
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
