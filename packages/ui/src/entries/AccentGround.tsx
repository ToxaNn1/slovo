import { useState, type ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { HalftoneGround } from '../primitives/HalftoneGround';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { onFill, roleAt, typeStyle, type TypeRole, type Wedge } from '../tokens';
import { OnAccentProvider } from './on-accent';

/**
 * The design's red ground under its halftone raster, with a giant
 * letter overhanging its top right corner, behind the content: in the accent's
 * dark edge under white text, which would vanish on cream, and in cream under
 * the ink of the Colour Sets that write in it. Cut to
 * `points` when given; the letter then stops where the cut starts on the
 * right edge (`letterStopsAt`, a fraction of the height); `letterOpacity` fades it. Everything in it
 * knows it sits on red (`useOnAccent`). VoiceOver skips the ground and the
 * letter.
 */
export function AccentGround({
  id,
  letter,
  letterRole,
  letterAt,
  letterSize,
  points,
  letterStopsAt = 1,
  letterOpacity = 1,
  style,
  testID,
  children,
}: {
  /** Unique on the screen: it names the raster. */
  id: string;
  /** The giant letter, or '' for none. */
  letter: string;
  letterRole: Extract<TypeRole, 'giantLetter' | 'panelLetter' | 'dashboardQuestion'>;
  /** How far the letter overhangs the top right corner. */
  letterAt: { right: number; top: number };
  /** The letter's size where it is not its role's own. */
  letterSize?: number;
  points?: Wedge;
  letterStopsAt?: number;
  /** How opaque the letter is; whole by default. */
  letterOpacity?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}) {
  const tokens = useTokens();
  const cream = useSchemeColors('light').background;
  const letterColor = tokens.colors.onAccent === onFill ? tokens.colors.accentEdge : cream;
  const [size, setSize] = useState<{ width: number; height: number }>();
  const measure = ({ nativeEvent }: LayoutChangeEvent) => {
    const { width, height } = nativeEvent.layout;
    setSize({ width, height });
  };
  return (
    <View testID={testID} onLayout={measure} style={[styles.ground, style]}>
      {size !== undefined && (
        <>
          <HalftoneGround id={id} width={size.width} height={size.height} points={points} />
          <View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.letterBox, { height: size.height * letterStopsAt }]}
          >
            <Text
              testID={`${id}-letter`}
              style={[
                typeStyle(letterRole, tokens),
                letterSize !== undefined && roleAt(letterRole, tokens, letterSize),
                styles.letter,
                {
                  color: letterColor,
                  opacity: letterOpacity,
                  right: letterAt.right,
                  top: letterAt.top,
                },
              ]}
            >
              {letter}
            </Text>
          </View>
        </>
      )}
      <OnAccentProvider value>{children}</OnAccentProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  ground: { overflow: 'hidden' },
  letterBox: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  letter: { position: 'absolute' },
});
