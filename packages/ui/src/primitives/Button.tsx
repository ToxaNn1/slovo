import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useInterfaceSounds } from '../providers/InterfaceSoundsProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  busySpinnerDelay,
  buttonHeight,
  buttonIcon,
  buttonHeightInSheet,
  buttonSide,
  fontScaleCap,
  space,
  tightLineDrop,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { Icon, type IconName } from './Icon';
import { PressedTile, type TileTone } from './PressedTile';
import { WholeWordsText } from './WholeWordsText';

/**
 * The design's buttons, each a pressed tile: `primary` is the red with an
 * ink label (the main action, and a destructive one), `neutral` the cream
 * tile, `onAccent` the ink tile with a cream label for a red surface,
 * `inverse` the Theme's ink tile with a label of the Theme's background, and
 * `ghost` a label with no tile.
 */
export type ButtonVariant = 'primary' | 'neutral' | 'onAccent' | 'inverse' | 'ghost';

const tones: Record<ButtonVariant, TileTone> = {
  primary: 'accent',
  neutral: 'tile',
  onAccent: 'ink',
  inverse: 'inverse',
  ghost: 'none',
};

const InSheetContext = createContext(false);

/** Marks its content as a sheet's, so a `large` Button in it takes the sheet's height. */
export function ButtonsInSheet({ children }: { children: ReactNode }) {
  return <InSheetContext.Provider value>{children}</InSheetContext.Provider>;
}

/** Whether the wait has lasted `busySpinnerDelay`. */
function useLongWait(waiting: boolean): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(() => {
      setLong(true);
    }, busySpinnerDelay);
    return () => {
      clearTimeout(timer);
      setLong(false);
    };
  }, [waiting]);
  return waiting && long;
}

/**
 * A button of the design (`docs/design/README.md`): the label in the
 * `buttonLabel` type role on a pressed tile of `radius.button`. A mark, such
 * as SLOVO ID's, goes before the label, and VoiceOver skips it. While its
 * request is on the way it takes no press, and dims with a spinner beside the label
 * once the wait is long enough to notice, so a quick one flashes none; disabled, it is dimmed, a primary one on the neutral tile, and takes none either. Its height is the
 * boards' on every screen, a little lower inside a sheet.
 */
export function Button({
  variant = 'primary',
  size = 'large',
  label,
  accessibilityLabel = label,
  accessibilityHint,
  mark,
  icon,
  onPress,
  busy = false,
  disabled = false,
  selected,
  oneLine = false,
  sharedLabels,
  testID,
}: {
  variant?: ButtonVariant;
  /** `small` is as tall as a tap area, for a button in a row or a pair; `medium` a little taller, as on a card; `panel` the answer panel's; `share` the share sheet's; `covers` that of «До колекції», which stays red while disabled (board 14B). */
  size?: keyof typeof buttonHeight;
  label: string;
  /** What VoiceOver reads, where it differs from the label. */
  accessibilityLabel?: string;
  /** What VoiceOver reads after the label, such as why the button is disabled. */
  accessibilityHint?: string | undefined;
  /** What goes before the label; VoiceOver reads the label alone. */
  mark?: ReactNode;
  /** An icon of the set before the label, in the label's colour. */
  icon?: IconName | undefined;
  /** Told the touch, whose `nativeEvent.timestamp` is when the finger lifted. */
  onPress: (event: GestureResponderEvent) => void;
  /** Whether the request of the button is on the way. */
  busy?: boolean | undefined;
  disabled?: boolean | undefined;
  /** Whether the label keeps to one line, its type shrunk to fit a narrow screen, rather than wrapping. */
  oneLine?: boolean;
  /**
   * The labels of every button in its row, its own among them: each keeps to one line,
   * and the widest of them sets the size of all. For buttons of one width with no mark or icon.
   */
  sharedLabels?: readonly string[] | undefined;
  /** For a button that is one of a choice: whether it is the chosen one. */
  selected?: boolean | undefined;
  testID?: string | undefined;
}) {
  const tokens = useTokens();
  const sounds = useInterfaceSounds();
  const keyColors = useSchemeColors('light');
  const { voice } = useEdition();
  const inSheet = useContext(InSheetContext);
  const { fontScale } = useWindowDimensions();
  const labelRole =
    size === 'panel' || size === 'covers' || size === 'share' ? 'buttonLabelPanel' : 'buttonLabel';
  // iOS draws the label's tight line high, so its capitals sat over the tile's middle (owner, 07.12).
  const drop =
    Platform.OS === 'ios' ? tightLineDrop(labelRole) * Math.min(fontScale, fontScaleCap.number) : 0;
  const height = size === 'large' && inSheet ? buttonHeightInSheet : buttonHeight[size];
  // A disabled primary button takes the neutral tile: dimmed, the red one left its
  // label too faint on the cream (app pass 29.11).
  const spinning = useLongWait(busy);
  const look = disabled && variant === 'primary' && size !== 'covers' ? 'neutral' : variant;
  const flatRed = disabled && look === 'primary';
  const labelColor = {
    primary: tokens.colors.onAccent,
    neutral: tokens.colors.ink,
    onAccent: keyColors.background,
    inverse: tokens.colors.background,
    ghost: tokens.colors.ink,
  }[look];
  const labelStyle = [
    styles.label,
    typeStyle(labelRole, tokens),
    { color: labelColor, transform: [{ translateY: drop }] },
  ];
  return (
    <PressedTile
      tone={flatRed ? 'none' : tones[look]}
      radius={tokens.radii.button}
      onPress={(event) => {
        sounds.play('tap');
        onPress(event);
      }}
      disabled={spinning || disabled}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      // Takes no press from the first moment of a wait, though it dims only with the spinner.
      accessibilityState={{ busy, selected, disabled: busy || disabled }}
      faceStyle={[
        styles.face,
        { minHeight: height, paddingHorizontal: buttonSide[size] },
        flatRed && { backgroundColor: tokens.colors.accent },
        look === 'neutral' && {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: tokens.colors.line,
        },
      ]}
      testID={testID}
    >
      <View style={[styles.content, sharedLabels !== undefined && styles.wide]}>
        {spinning && (
          <ActivityIndicator
            color={labelColor}
            testID={testID === undefined ? undefined : `${testID}-spinner`}
          />
        )}
        {mark}
        {icon !== undefined && <Icon name={icon} size={buttonIcon} color={labelColor} />}
        {sharedLabels === undefined ? (
          <Text
            {...roleTextSize(labelRole)}
            {...voice}
            {...(oneLine && { numberOfLines: 1, adjustsFontSizeToFit: true })}
            style={labelStyle}
          >
            {label}
          </Text>
        ) : (
          <View style={styles.room}>
            <WholeWordsText
              {...roleTextSize(labelRole)}
              {...voice}
              testID={testID === undefined ? undefined : `${testID}-label`}
              text={label}
              sharedWords={sharedLabels}
              typeRole={labelRole}
              lines={1}
              style={labelStyle}
            />
          </View>
        )}
      </View>
    </PressedTile>
  );
}

const styles = StyleSheet.create({
  face: { alignItems: 'center', justifyContent: 'center' },
  content: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  wide: { alignSelf: 'stretch' },
  room: { flex: 1 },
  label: { flexShrink: 1, textAlign: 'center' },
});
