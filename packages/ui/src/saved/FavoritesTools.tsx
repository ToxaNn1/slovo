import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { BottomSheet } from '../primitives/BottomSheet';
import { Button } from '../primitives/Button';
import { ChoiceMark } from '../primitives/ChoiceMark';
import { SheetTitle } from '../primitives/SheetParts';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  favoritesTools,
  minTouchTarget,
  roleTextSize,
  sheetLayout,
  space,
  typeStyle,
} from '../tokens';

/**
 * The row above Favorites (mock-up 10.3 А): the order in use on the left,
 * which opens its sheet, and «Вибрати» or «Готово» on the right.
 */
export function FavoritesToolbar({
  order,
  orderLabel,
  onOrder,
  select,
  testID = 'favorites-tools',
}: {
  /** The order in use, in the Edition's words. */
  order: string;
  /** What VoiceOver reads for the order button. */
  orderLabel: string;
  onOrder: () => void;
  /** «Вибрати» or «Готово», and what it does; absent while the list is empty. */
  select?: { readonly label: string; readonly onPress: () => void } | undefined;
  testID?: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const text = [typeStyle('historyClear', tokens), { color: tokens.colors.ink }];
  const { chevron } = favoritesTools;
  return (
    <View style={styles.toolbar} testID={testID}>
      <Pressable
        testID={`${testID}-order`}
        accessibilityRole="button"
        accessibilityLabel={orderLabel}
        {...voice}
        onPress={onOrder}
        style={styles.tool}
      >
        <Text {...roleTextSize('historyClear')} style={text}>
          {order}
        </Text>
        <Svg width={chevron.width} height={chevron.height} viewBox="0 0 11 7">
          <Path
            d="M1 1l4.5 4.5L10 1"
            fill="none"
            stroke={tokens.colors.ink}
            strokeWidth={chevron.stroke}
          />
        </Svg>
      </Pressable>
      {select !== undefined && (
        <Pressable
          testID={`${testID}-select`}
          accessibilityRole="button"
          accessibilityLabel={select.label}
          {...voice}
          onPress={select.onPress}
          style={[styles.tool, styles.end]}
        >
          <Text {...roleTextSize('historyClear')} style={text}>
            {select.label}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

/** An order of the sheet: its key and its name in the Edition's words. */
export interface FavoritesOrderOption<Order extends string> {
  readonly order: Order;
  readonly label: string;
}

/** The sheet «Порядок»: one row per order, the one in use ticked; a tap picks it and closes the sheet. */
export function FavoritesOrderSheet<Order extends string>({
  visible,
  title,
  options,
  chosen,
  onChoose,
  onClose,
  testID = 'favorites-order',
}: {
  visible: boolean;
  title: string;
  options: readonly FavoritesOrderOption<Order>[];
  chosen: Order;
  onChoose: (order: Order) => void;
  onClose: () => void;
  testID?: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <BottomSheet visible={visible} onClose={onClose} testID={testID}>
      <SheetTitle>{title}</SheetTitle>
      <View accessibilityRole="radiogroup">
        {options.map(({ order, label }, index) => {
          const on = order === chosen;
          return (
            <Pressable
              key={order}
              testID={`${testID}-${order}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={label}
              {...voice}
              onPress={() => {
                onChoose(order);
              }}
              style={[
                styles.option,
                index > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderColor: tokens.colors.line,
                },
              ]}
            >
              <View style={styles.optionText}>
                <WholeWordsText
                  {...roleTextSize('rowLabel')}
                  {...voice}
                  text={label}
                  typeRole="rowLabel"
                  style={[typeStyle('rowLabel', tokens), { color: tokens.colors.ink }]}
                />
              </View>
              <ChoiceMark kind="radio" on={on} />
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
  );
}

/** A button of the bar under the ticked rows. */
export interface SelectionAction {
  readonly label: string;
  readonly onPress: () => void;
  readonly testID: string;
}

/**
 * The bar under Favorites while rows are ticked (mock-up 10.3 А): «До
 * колекції» and «Прибрати», each with the count; both rest while none is ticked.
 * It keeps its buttons over the home indicator, unless the tab bar is under it.
 */
export function SelectionBar({
  count,
  overTabBar,
  toCollection,
  remove,
}: {
  count: number;
  /** The bar ends at the tab bar, which keeps the home indicator clear already. */
  overTabBar: boolean;
  toCollection: SelectionAction;
  remove: SelectionAction;
}) {
  const tokens = useTokens();
  const { bottom } = useSafeAreaInsets();
  const none = count === 0;
  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: tokens.colors.background, borderColor: tokens.colors.line },
        !overTabBar && { paddingBottom: space[3] + bottom },
      ]}
      testID="favorites-selection"
    >
      <View style={styles.barButton}>
        <Button
          size="medium"
          oneLine
          label={toCollection.label}
          disabled={none}
          onPress={toCollection.onPress}
          testID={toCollection.testID}
        />
      </View>
      <View style={styles.barButton}>
        <Button
          size="medium"
          variant="inverse"
          oneLine
          label={remove.label}
          disabled={none}
          onPress={remove.onPress}
          testID={remove.testID}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
  },
  tool: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
  end: { justifyContent: 'flex-end' },
  option: {
    minHeight: sheetLayout.rowHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    paddingVertical: space[2],
  },
  optionText: { flex: 1 },
  bar: {
    flexDirection: 'row',
    gap: favoritesTools.barGap,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderTopWidth: 1,
  },
  // As wide as its label asks, so a narrow phone shrinks neither label more than the other.
  barButton: { flexGrow: 1, flexShrink: 1 },
});
