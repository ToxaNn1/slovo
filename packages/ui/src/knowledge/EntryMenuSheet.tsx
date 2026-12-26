import type { AnyEntryCard, KnowledgeMark } from '@slovo/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useConcealed } from '../entries/self-check';
import {
  ActionMenuCancel,
  ActionMenuGroup,
  ActionMenuHeading,
  type ActionMenuRow,
} from '../primitives/ActionMenu';
import { BottomSheet } from '../primitives/BottomSheet';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { actionMenu, space, typeStyle, roleTextSize } from '../tokens';

/** The Knowledge Mark items of the sheet: the Entry's mark now, and what its items do. */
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
 * The bottom sheet an Entry card's «⋯» button opens (board 04, «Меню «⋯»»), with a
 * round top and a grabber, headed in ink by what the Entry's row leads with. Its
 * two mark buttons come first, side by side, by the Entry's mark: «Знаю» and «Не знаю» with no mark (a Correction's
 * «Знаю» says «Я й так кажу правильно»), the other mark, «Не знаю» or «Знаю»,
 * and «Зняти позначку» with one (owner 06.12: no «Змінити на»); they are left out while Self-check
 * conceals the card, and when `marks` is not given. Then one grouped list with
 * icons, «Поділитися», «Закріпити на віджеті» («Відкріпити» while it is the
 * Pinned Word), «Не показувати» and «Повідомити про помилку», each when
 * given, and «Скасувати» last, as plain grey text.
 * An item asks for its action; the caller closes the sheet. «Скасувати», a tap on
 * the scrim and a drag on its top ask `onClose`; `onDismissed` runs once the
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
  const { strings } = useEdition();
  const menu = strings.knowledge.swipe.menu;
  const markItems = marks === undefined || concealed ? [] : itemsOf(marks, entryKind, menu);
  const rows: ActionMenuRow[] = [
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
      <ActionMenuHeading testID={`${testID}-title`}>{entryTitle}</ActionMenuHeading>
      {markItems.length > 0 && (
        <View style={styles.marks}>
          {markItems.map((item, index) => (
            <MarkButton
              key={item.key}
              item={item}
              lead={index === 0}
              testID={`${testID}-${item.key}`}
            />
          ))}
        </View>
      )}
      {rows.length > 0 && <ActionMenuGroup rows={rows} testID={testID} />}
      <ActionMenuCancel label={menu.close} onPress={onClose} testID={`${testID}-close`} />
    </BottomSheet>
  );
}

/** A mark item: the first one ink with a red tick when it sets «Знаю», the second outlined. */
interface MarkItem {
  key: string;
  label: string;
  setsKnown: boolean;
  onPress: () => void;
}

/** One of the two mark buttons side by side (board 04): ink first, outlined second. */
function MarkButton({ item, lead, testID }: { item: MarkItem; lead: boolean; testID: string }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const fill = lead ? colors.ink : colors.background;
  const text = lead ? colors.background : colors.ink;
  const { markButton } = actionMenu;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.label}
      onPress={item.onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.markButton,
        { backgroundColor: fill, borderColor: colors.ink },
        pressed && styles.pressed,
      ]}
    >
      {lead && item.setsKnown && (
        <Svg
          width={markButton.check}
          height={markButton.check}
          viewBox="0 0 24 24"
          fill="none"
          stroke={colors.accent}
          strokeWidth={2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <Path d="M5 12.5l4.5 4.5L19 7" />
        </Svg>
      )}
      <Text
        {...roleTextSize('menuMark')}
        {...voice}
        style={[typeStyle('menuMark', tokens), styles.markLabel, { color: text }]}
      >
        {item.label}
      </Text>
    </Pressable>
  );
}

type MenuStrings = ReturnType<typeof useEdition>['strings']['knowledge']['swipe']['menu'];

/** The mark items for the Entry's mark now. */
function itemsOf(
  { mark, onSet, onClear }: EntryMenuMarks,
  entryKind: AnyEntryCard['kind'],
  menu: MenuStrings,
): MarkItem[] {
  const clear = { key: 'clear', label: menu.clear, setsKnown: false, onPress: onClear };
  const knownLabel = entryKind === 'correction' ? menu.marks.correctionKnown : menu.marks.known;
  if (mark === 'known')
    return [
      {
        key: 'unknown',
        label: menu.marks.unknown,
        setsKnown: false,
        onPress: () => {
          onSet('unknown');
        },
      },
      clear,
    ];
  if (mark === 'unknown')
    return [
      {
        key: 'known',
        label: knownLabel,
        setsKnown: true,
        onPress: () => {
          onSet('known');
        },
      },
      clear,
    ];
  return [
    {
      key: 'known',
      label: knownLabel,
      setsKnown: true,
      onPress: () => {
        onSet('known');
      },
    },
    {
      key: 'unknown',
      label: menu.marks.unknown,
      setsKnown: false,
      onPress: () => {
        onSet('unknown');
      },
    },
  ];
}

const styles = StyleSheet.create({
  marks: { flexDirection: 'row', gap: actionMenu.markButton.gap },
  markButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[2],
    minHeight: actionMenu.markButton.minHeight,
    paddingVertical: actionMenu.markButton.padding.vertical,
    paddingHorizontal: actionMenu.markButton.padding.horizontal,
    borderRadius: actionMenu.markButton.radius,
    borderWidth: actionMenu.markButton.border,
  },
  markLabel: { flexShrink: 1, textAlign: 'center' },
  pressed: { opacity: 0.8 },
});
