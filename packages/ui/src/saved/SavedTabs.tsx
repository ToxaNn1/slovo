import { useEffect, useEffectEvent, useId, useRef } from 'react';
import { ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Chip } from '../primitives/Chip';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { savedHeader, space } from '../tokens';

/** A tab of the Saved screen: a list, its count and how VoiceOver reads them. */
export interface SavedTab<Id extends string> {
  id: Id;
  label: string;
  count: number;
  accessibilityLabel: string;
}

/**
 * The Saved screen's tabs in a row that scrolls across: a chip per list with
 * its count, the active one filled ink. The row fades out into the
 * background at its right edge, so a tab past it reads as more to scroll to.
 * A tap on a tab asks to show its list. The row scrolls the active tab whole
 * into view, clear of the fade: at once when it first shows, with a glide when
 * the active tab changes (none under Reduce Motion).
 */
export function SavedTabs<Id extends string>({
  tabs,
  active,
  onSelect,
  testID,
}: {
  tabs: readonly SavedTab<Id>[];
  active: Id;
  onSelect: (id: Id) => void;
  /** The row's test ID is `${testID}-row`, each tab's `${testID}-${id}`, the fade's `${testID}-fade`. */
  testID: string;
}) {
  const { colors } = useTokens();
  const gradient = useId();
  const reduceMotion = useReduceMotion();
  const scroll = useRef<ScrollViewInstance>(null);
  /** Where each tab sits in the row, and the row's own width and scroll, as laid out. */
  const places = useRef(new Map<Id, { x: number; width: number }>());
  const view = useRef({ width: 0, x: 0 });
  /** Whether the row has shown its active tab once: the first time it jumps there. */
  const shown = useRef(false);
  function bringActiveIntoView() {
    const place = places.current.get(active);
    const { width, x } = view.current;
    if (place === undefined || width === 0) return;
    const animated = shown.current && !reduceMotion;
    shown.current = true;
    const end = place.x + place.width + savedHeader.fade;
    if (end > x + width) scroll.current?.scrollTo({ x: end - width, animated });
    else if (place.x < x)
      scroll.current?.scrollTo({ x: Math.max(0, place.x - space[5]), animated });
  }
  const onActiveChange = useEffectEvent(bringActiveIntoView);
  useEffect(() => {
    onActiveChange();
  }, [active]);
  return (
    <View style={styles.frame}>
      <ScrollView
        ref={scroll}
        onLayout={(event) => {
          view.current.width = event.nativeEvent.layout.width;
          bringActiveIntoView();
        }}
        onScroll={(event) => {
          view.current.x = event.nativeEvent.contentOffset.x;
        }}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID={`${testID}-row`}
        horizontal
        style={styles.scroll}
        contentContainerStyle={styles.row}
      >
        {tabs.map((tab) => (
          <View
            key={tab.id}
            onLayout={(event) => {
              const { x, width } = event.nativeEvent.layout;
              places.current.set(tab.id, { x, width });
              if (tab.id === active) bringActiveIntoView();
            }}
          >
            <Chip
              testID={`${testID}-${tab.id}`}
              label={tab.label}
              count={tab.count}
              accessibilityLabel={tab.accessibilityLabel}
              on={tab.id === active}
              onPress={() => {
                onSelect(tab.id);
              }}
            />
          </View>
        ))}
      </ScrollView>
      <Svg testID={`${testID}-fade`} pointerEvents="none" style={styles.fade}>
        <Defs>
          <LinearGradient id={gradient} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={colors.background} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.background} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradient})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { marginHorizontal: space[5] },
  // A ScrollView grows by default: without this the row would split the
  // screen's height with the list under it.
  scroll: { flexGrow: 0 },
  // The last tab scrolls clear of the fade.
  row: { gap: space[2], paddingRight: savedHeader.fade },
  fade: { position: 'absolute', top: 0, bottom: 0, right: 0, width: savedHeader.fade },
});
