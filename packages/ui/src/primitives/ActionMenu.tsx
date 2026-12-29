import { Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { actionMenu, typeStyle, roleTextSize, type TypeRole } from '../tokens';

/** The stroke icons of an action menu's rows, from the design (board 01A). */
export const actionMenuIcons = {
  share: ['M12 3v12M7.5 7.5 12 3l4.5 4.5', 'M5 12v8h14v-8'],
  hide: [
    'M4 4h4v10H4zM8 14l3.5 6.5c1.4 0 2.6-1.1 2.2-2.6L13 15h5.5a2 2 0 0 0 2-2.3l-1.1-6.6A2.5 2.5 0 0 0 16.9 4H8',
  ],
  report: ['M5 21V4h14l-3.5 4.5L19 13H5'],
  /** A push pin, for the Pinned Word of the widgets. */
  pin: ['M9 3h6l-1 7 3 4H7l3-4z', 'M12 14v7'],
  /** A cross, for taking a Knowledge Mark off. */
  clear: ['M6 6l12 12M18 6 6 18'],
  /** A pencil, for changing an Own Word. */
  edit: ['M4 20l1-5L16 4l4 4L9 19z', 'M13.5 6.5l4 4'],
  /** A bin, for deleting an Own Word. */
  delete: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 14h10l1-14'],
} as const;

/** The name of an action menu row's icon. */
export type ActionMenuIcon = keyof typeof actionMenuIcons;

/** One row of an action menu's group. */
export interface ActionMenuRow {
  readonly key: string;
  readonly label: string;
  readonly icon?: ActionMenuIcon | undefined;
  /** A `destructive` row, such as «Видалити», is drawn in the accent's text colour, any other in ink. */
  readonly tone?: 'destructive' | undefined;
  /** Why the row can't be chosen; it is dimmed and takes no tap while there is one. */
  readonly disabledHint?: string | undefined;
  readonly onPress: () => void;
}

/** The plate of an action menu's rows: its fill, a pressed row's, the least height of a row and the line between two. */
export interface ActionMenuPlate {
  readonly fill: string;
  readonly pressedFill: string;
  readonly rowMinHeight: number;
  readonly line: number;
}

/** The heading of an action menu: what the menu is for, in ink. */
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
 * and 01A): each row its icon, when it has one, and its label. A `plate`
 * draws it otherwise than board 03 does.
 */
export function ActionMenuGroup({
  rows,
  role,
  plate,
  testID,
}: {
  rows: readonly ActionMenuRow[];
  role: Extract<TypeRole, 'menuRow' | 'hideRow'>;
  plate?: ActionMenuPlate | undefined;
  testID: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const {
    fill,
    pressedFill,
    rowMinHeight: minHeight,
    line: height,
  } = plate ?? {
    fill: colors.background,
    pressedFill: colors.surfaceSunken,
    rowMinHeight: actionMenu.row.minHeight,
    line: StyleSheet.hairlineWidth,
  };
  return (
    <View style={[styles.group, { backgroundColor: fill }]}>
      {rows.map(({ key, label, icon, tone, disabledHint, onPress }, index) => {
        const disabled = disabledHint !== undefined;
        const color = tone === 'destructive' ? colors.accentText : colors.ink;
        return (
          <Fragment key={key}>
            {index > 0 && <View style={{ height, backgroundColor: colors.line }} />}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityHint={disabledHint}
              accessibilityState={{ disabled }}
              {...voice}
              disabled={disabled}
              onPress={onPress}
              testID={`${testID}-${key}`}
              style={({ pressed }) => [
                styles.row,
                { minHeight },
                pressed && { backgroundColor: pressedFill },
                disabled && styles.disabled,
              ]}
            >
              {icon !== undefined && (
                <Svg
                  width={actionMenu.row.icon}
                  height={actionMenu.row.icon}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={color}
                  strokeWidth={2.2}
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
                  style={[typeStyle(role, tokens), { color }]}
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
  minHeight = actionMenu.cancel.minHeight,
  testID,
}: {
  label: string;
  onPress: () => void;
  minHeight?: number;
  testID: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...voice}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.cancel, { minHeight }, pressed && styles.pressed]}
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: actionMenu.row.gap,
    paddingHorizontal: actionMenu.row.paddingHorizontal,
    paddingVertical: actionMenu.row.paddingVertical,
  },
  rowText: { flex: 1, gap: actionMenu.row.hintGap },
  disabled: { opacity: 0.45 },
  cancel: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
