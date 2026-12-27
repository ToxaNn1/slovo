import {
  BackHeader,
  Button,
  roleTextSize,
  rowPadding,
  scrollToTopRoom,
  space,
  STACK_AT_FONT_SCALE,
  TakenOut,
  typeStyle,
  UndoToastProvider,
  useEdition,
  useListScroll,
  useTokens,
  useTextScale,
} from '@slovo/ui';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { editionStrings } from '@/edition/edition';
import { useHiddenScreenModel, useHiddenShow } from '@/mix/hidden';
import type { HiddenRowModel } from '@/mix/hidden-screen';
import { ListTopButton } from '@/shell/list-top';
import { useQueryParam } from '@/route-params';

const strings = editionStrings.hidden;

/**
 * Settings › Приховані записи (board 11, screen 88): everything hidden from the
 * Feed in one list, the Hidden Categories, the kinds out of the Mix and the
 * Hidden Entries, each with its name, its kind and «Показати», which brings
 * it back: the row folds away, as a taken-out row of a Collection does, and
 * an undo toast shows. Nothing hidden says so.
 */
export default function HiddenScreen() {
  return (
    <UndoToastProvider>
      <HiddenList />
    </UndoToastProvider>
  );
}

function HiddenList() {
  const { rows } = useHiddenScreenModel();
  const show = useHiddenShow();
  const { colors } = useTokens();
  const router = useRouter();
  const scroll = useListScroll<FlatList<HiddenRowModel>>();
  const { list: listRef, onScroll: onListScroll } = scroll;
  const { bottom } = useSafeAreaInsets();
  // The rows «Показати» brings back, folding away before they leave the list.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  // What each row still folding will do: a screen left meanwhile does it at once, so no tap is lost.
  const folding = useRef(new Map<string, () => void>());
  useEffect(() => {
    const left = folding.current;
    return () => {
      for (const bringBack of left.values()) bringBack();
      left.clear();
    };
  }, []);

  return (
    <SafeAreaView
      testID="hidden"
      edges={['top']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <FlatList<HiddenRowModel>
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={listRef}
        onScroll={onListScroll}
        onTouchStart={scroll.onTouchStart}
        onScrollBeginDrag={scroll.onScrollBeginDrag}
        // The last row scrolls clear of «Нагору», which sits over the home indicator.
        contentContainerStyle={[styles.content, { paddingBottom: scrollToTopRoom + bottom }]}
        data={rows}
        keyExtractor={({ testID }) => testID}
        renderItem={({ item, index }) => (
          <TakenOut
            as="row"
            leaving={leaving.has(item.testID)}
            onGone={() => {
              folding.current.delete(item.testID);
              // Folded until the change is kept, or the row would stand whole again before it goes.
              void show(item).then(() => {
                setLeaving((now) => new Set([...now].filter((one) => one !== item.testID)));
              });
            }}
          >
            <HiddenRow
              row={item}
              first={index === 0}
              last={index === rows.length - 1}
              onShow={() => {
                folding.current.set(item.testID, () => void show(item));
                setLeaving((now) => new Set(now).add(item.testID));
              }}
            />
          </TakenOut>
        )}
        ListHeaderComponent={
          <HiddenHeader
            empty={rows.length === 0}
            onBack={() => {
              router.back();
            }}
          />
        }
      />
      <ListTopButton scroll={scroll} />
    </SafeAreaView>
  );
}

/** Above the list: back link, title, subtitle, and the empty line. */
function HiddenHeader({ empty, onBack }: { empty: boolean; onBack: () => void }) {
  // Opened from «Приховане» of the tab «Теми» (`?from=mix`), it goes back there; else to Settings.
  const backLabel =
    useQueryParam('from') === 'mix' ? editionStrings.tabs.mix : editionStrings.settings.title;
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View style={styles.header}>
      <BackHeader
        titleRole="settingsSubTitle"
        title={strings.title}
        back={{ label: backLabel, testID: 'hidden-back', onPress: onBack }}
      />
      <View style={styles.titles}>
        <Text {...voice} style={[typeStyle('sub', tokens), { color: colors.muted }]}>
          {strings.subtitle}
        </Text>
      </View>
      {empty && (
        <Text
          testID="hidden-empty"
          {...voice}
          style={[typeStyle('sub', tokens), styles.empty, { color: colors.muted }]}
        >
          {strings.empty}
        </Text>
      )}
    </View>
  );
}

/** A row of the one list, inside its one card: the name over its kind, and «Показати». */
function HiddenRow({
  row: { testID, name, kindLabel, showLabel },
  first,
  last,
  onShow,
}: {
  row: HiddenRowModel;
  first: boolean;
  last: boolean;
  onShow: () => void;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  const stacked = useTextScale() > STACK_AT_FONT_SCALE;
  return (
    <View
      testID={testID}
      style={[
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.line },
        first
          ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: radii.card }
          : styles.divided,
        first && { borderTopRightRadius: radii.card },
        last && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomLeftRadius: radii.card,
          borderBottomRightRadius: radii.card,
        },
        stacked && styles.rowStacked,
      ]}
    >
      <View style={styles.names}>
        <Text
          {...voice}
          {...roleTextSize('hiddenName')}
          style={[typeStyle('hiddenName', tokens), { color: colors.ink }]}
        >
          {name}
        </Text>
        <Text {...voice} style={[typeStyle('hiddenKind', tokens), { color: colors.muted }]}>
          {kindLabel}
        </Text>
      </View>
      <Button
        size="small"
        variant="neutral"
        testID={`${testID}-show`}
        label={strings.show}
        accessibilityLabel={showLabel}
        onPress={onShow}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space[4] },
  header: { paddingTop: space[2], paddingBottom: space[3] },
  titles: { gap: space[2], paddingTop: space[2] },
  empty: { marginTop: space[6] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[4],
    paddingVertical: rowPadding,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  // At the largest text sizes the button drops under the name instead of squeezing it.
  rowStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  names: { flex: 1, minWidth: 0, gap: space[1] },
});
