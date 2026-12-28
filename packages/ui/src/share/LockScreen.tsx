import { StyleSheet, Text, View } from 'react-native';

import { useTokens } from '../providers/TokensProvider';
import { lockScreen, roleAt, roleSize, roleTextSize, typeStyle, type TypeRole } from '../tokens';

/** What the phone's lock screen says, ready to draw. */
export interface LockScreenTexts {
  /** The day, such as «неділя, 27 грудня». */
  readonly date: string;
  readonly time: string;
}

/**
 * The phone's lock screen over a wallpaper's preview (board 15 Б), so the
 * reader sees what the clock and the buttons cover. It is never part of the
 * picture, takes no taps, and VoiceOver skips it.
 */
export function LockScreen({
  texts,
  width,
  height,
}: {
  texts: LockScreenTexts;
  width: number;
  height: number;
}) {
  const tokens = useTokens();
  const unit = width / lockScreen.width;
  const { size, side, bottom, fill } = lockScreen.button;
  const button = {
    width: size * unit,
    height: size * unit,
    borderRadius: (size * unit) / 2,
    backgroundColor: fill,
  };
  const line = (role: TypeRole, value: string) => (
    <Text
      {...roleTextSize(role)}
      numberOfLines={1}
      style={[
        styles.line,
        typeStyle(role, tokens),
        roleAt(role, tokens, roleSize(role).fontSize * unit),
        { letterSpacing: typeStyle(role, tokens).letterSpacing * unit, color: tokens.colors.ink },
      ]}
    >
      {value}
    </Text>
  );
  return (
    <View
      testID="share-lock-screen"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.screen, { width, height }]}
    >
      <View style={{ marginTop: height * lockScreen.top }}>
        {line('lockScreenDate', texts.date)}
        {line('lockScreenClock', texts.time)}
      </View>
      <View
        style={[styles.buttons, { left: side * unit, right: side * unit, bottom: bottom * unit }]}
      >
        <View style={button} />
        <View style={button} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, left: 0 },
  line: { textAlign: 'center' },
  buttons: { position: 'absolute', flexDirection: 'row', justifyContent: 'space-between' },
});
