import { Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { actionMenu, typeStyle, roleTextSize, type TypeRole } from '../tokens';

/** The stroke icons of an action menu's rows, from the design (board 04, «Меню «⋯»»). */
export const actionMenuIcons = {
  share: ['M12 3v12M7.5 7.5 12 3l4.5 4.5', 'M5 12v8h14v-8'],
  hide: [
    'M4 4h4v10H4zM8 14l3.5 6.5c1.4 0 2.6-1.1 2.2-2.6L13 15h5.5a2 2 0 0 0 2-2.3l-1.1-6.6A2.5 2.5 0 0 0 16.9 4H8',
  ],
  report: ['M5 21V4', 'M5 4h12l-2.5 4.5L17 13H5'],
  /** A push pin, for the Pinned Word of the widgets. */
  pin: ['M9 3h6l-1 6 3 4H7l3-4-1-6z', 'M12 13v8'],
} as const;

/** The name of an action menu row's icon. */
export type ActionMenuIcon = keyof typeof actionMenuIcons;

/** One row of an action menu's group. */
export interface ActionMenuRow {
  readonly key: string;
  readonly label: string;
  readonly icon?: ActionMenuIcon | undefined;
  /** Why the row can't be chosen; it is dimmed and takes no tap while there is one. */
  readonly disabledHint?: string | undefined;
  readonly onPress: () => void;
}

/** The heading of an action menu: the Entry, or what the menu is for, in ink. */
export function ActionMenuHeading({
  children,
  uppercase = false,
  testID,
}: {
  children: ReactNode;
  uppercase?: boolean;
  testID?: string | undefined;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Text
      {...roleTextSize('menuHeading')}
      {...voice}
      accessibilityRole="header"
      numberOfLines={2}
      style={[
        typeStyle('menuHeading', tokens),
        { color: tokens.colors.ink },
        uppercase && styles.uppercase,
      ]}
      testID={testID}
    >
      {children}
    </Text>
  );
}

/**
 * The rows of an action menu on one plate, hairlines between them (boards 03
 * and 04): each row its icon, when it has one, and its label.
 */
export function ActionMenuGroup({
  rows,
  role = 'menuRow',
  testID,
}: {
  rows: readonly ActionMenuRow[];
  role?: Extract<TypeRole, 'menuRow' | 'hideRow'>;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View style={[styles.group, { backgroundColor: colors.background }]}>
      {rows.map(({ key, label, icon, disabledHint, onPress }, index) => {
        const disabled = disabledHint !== undefined;
        return (
          <Fragment key={key}>
            {index > 0 && <View style={[styles.hairline, { backgroundColor: colors.line }]} />}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint={disabledHint}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={onPress}
              testID={`${testID}-${key}`}
              style={({ pressed }) => [
                styles.row,
                pressed && { backgroundColor: colors.surfaceSunken },
                disabled && styles.disabled,
              ]}
            >
              {icon !== undefined && (
                <Svg
                  width={actionMenu.row.icon}
                  height={actionMenu.row.icon}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={colors.ink}
                  strokeWidth={1.8}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                >
                  {actionMenuIcons[icon].map((d) => (
                    <Path key={d} d={d} />
                  ))}
                </Svg>
              )}
              <View style={styles.rowText}>
                <Text
                  {...roleTextSize(role)}
                  {...voice}
                  style={[typeStyle(role, tokens), { color: colors.ink }]}
                >
                  {label}
                </Text>
                {disabled && (
                  <Text
                    {...roleTextSize('sub')}
                    testID={`${testID}-${key}-hint`}
                    // VoiceOver reads it as the hint of the disabled row instead.
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                    {...voice}
                    style={[typeStyle('sub', tokens), { color: colors.muted }]}
                  >
                    {disabledHint}
                  </Text>
                )}
              </View>
            </Pressable>
          </Fragment>
        );
      })}
    </View>
  );
}

/** «Скасувати» under an action menu: plain grey text, not a button plate. */
export function ActionMenuCancel({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
    >
      <Text
        {...roleTextSize('menuCancel')}
        {...voice}
        style={[typeStyle('menuCancel', tokens), { color: tokens.colors.muted }]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  uppercase: { textTransform: 'uppercase' },
  group: { borderRadius: actionMenu.group.radius, overflow: 'hidden' },
  hairline: { height: StyleSheet.hairlineWidth },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: actionMenu.row.gap,
    minHeight: actionMenu.row.minHeight,
    paddingHorizontal: actionMenu.row.paddingHorizontal,
    paddingVertical: actionMenu.row.paddingVertical,
  },
  rowText: { flex: 1, gap: actionMenu.row.hintGap },
  disabled: { opacity: 0.45 },
  cancel: {
    minHeight: actionMenu.cancel.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
