'use no memo';
// Reanimated code: the React Compiler skips this module.

import { useEffect } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useEdition } from '../providers/EditionProvider';
import { useTapped } from '../providers/TapsProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { useUnderOverScreen } from '../providers/OverScreenProvider';
import { useTokens } from '../providers/TokensProvider';
import { motion, tabBar, typeStyle, roleTextSize } from '../tokens';
import { Icon, type IconName } from './Icon';

/** How the indicator comes over the tab selected, and goes from the one left. */
const COME = { duration: motion.tab.duration, easing: Easing.bezier(...motion.tab.easing) };
const LEAVE = {
  duration: motion.leaveTab.duration,
  easing: Easing.bezier(...motion.leaveTab.easing),
};
const FADE = {
  duration: motion.reduceMotion.duration,
  easing: Easing.bezier(...motion.reduceMotion.easing),
};
/** The icon and the label dim under the finger and light up again as it lifts; a fade, so Reduce Motion keeps it. */
const PRESS = {
  duration: motion.press.duration,
  easing: Easing.bezier(...motion.press.easing),
  reduceMotion: ReduceMotion.Never,
};

/**
 * One tab of the design's tab bar: its wedge icon over its label, ink when
 * selected and muted otherwise, with the red slanted indicator stretching in
 * over the selected tab and shrinking away over the one left. Under Reduce Motion the indicator fades in instead.
 * While a finger is down on it, its icon and label dim.
 */
export function TabBarButton({
  icon,
  label,
  selected,
  onPress,
  onLongPress,
  accessibilityLabel,
  testID,
  style,
}: {
  icon: IconName;
  /** The tab's name under its icon, in the Edition's language. */
  label: string;
  selected: boolean;
  onPress?: PressableProps['onPress'] | undefined;
  onLongPress?: PressableProps['onLongPress'] | undefined;
  /** What VoiceOver reads, in the Edition's language. */
  accessibilityLabel?: string | undefined;
  testID?: string | undefined;
  style?: StyleProp<ViewStyle> | undefined;
}) {
  const tokens = useTokens();
  // VoiceOver skips the tabs the answer panel stands over.
  const covered = useUnderOverScreen();
  const { voice } = useEdition();
  const reduceMotion = useReduceMotion();
  const tap = useTapped(testID, onPress);
  const shown = useSharedValue(selected ? 1 : 0);

  useEffect(() => {
    shown.value = withTiming(selected ? 1 : 0, {
      ...(reduceMotion ? FADE : selected ? COME : LEAVE),
      // The hook already reads the system's Reduce Motion and «Менше руху».
      reduceMotion: ReduceMotion.Never,
    });
  }, [selected, reduceMotion, shown]);

  const indicatorStyle = useAnimatedStyle(() =>
    reduceMotion
      ? { opacity: shown.value, transform: [{ skewX: tabBar.indicator.skewX }] }
      : { opacity: 1, transform: [{ skewX: tabBar.indicator.skewX }, { scaleX: shown.value }] },
  );

  /** 1 while a finger is down on the tab. */
  const pressed = useSharedValue(0);
  const faceStyle = useAnimatedStyle(() => ({
    opacity: 1 - pressed.value * (1 - tabBar.pressedFade),
  }));

  const color = selected ? tokens.colors.ink : tokens.colors.muted;
  return (
    <Pressable
      onPress={tap}
      onLongPress={onLongPress}
      onPressIn={() => {
        pressed.value = withTiming(1, PRESS);
      }}
      onPressOut={() => {
        pressed.value = withTiming(0, PRESS);
      }}
      role="tab"
      accessible={!covered}
      accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
      aria-selected={selected}
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
      style={[styles.tab, style]}
      {...voice}
    >
      <Animated.View
        testID={testID === undefined ? undefined : `${testID}-indicator`}
        style={[styles.indicator, { backgroundColor: tokens.colors.accent }, indicatorStyle]}
      />
      <Animated.View
        testID={testID === undefined ? undefined : `${testID}-face`}
        style={[styles.face, faceStyle]}
      >
        <Icon name={icon} color={color} size={tabBar.icon} />
        <Text
          {...roleTextSize('tabLabel')}
          style={[typeStyle('tabLabel', tokens), { color }]}
          numberOfLines={1}
          // A narrow phone shrinks the longest label, «Збережене», to fit its tab whole.
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tab: { flex: 1, height: tabBar.height, alignItems: 'center', justifyContent: 'center' },
  // As wide as the tab, so a long label has the tab's whole width to fit in.
  face: { alignSelf: 'stretch', alignItems: 'center', gap: tabBar.gap },
  indicator: {
    position: 'absolute',
    top: tabBar.indicator.top,
    width: tabBar.indicator.width,
    height: tabBar.indicator.height,
  },
});
