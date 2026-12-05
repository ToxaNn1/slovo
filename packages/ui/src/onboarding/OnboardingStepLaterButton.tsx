import { Pressable, StyleSheet, Text } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { minTouchTarget, roleTextSize, typeStyle } from '../tokens';
import { useTokens } from '../providers/TokensProvider';

/** The quiet «Пізніше» under a step's main button, which goes on without it. */
export function LaterButton({ testID, onPress }: { testID: string; onPress: () => void }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice, strings } = useEdition();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={strings.onboarding.later}
      {...voice}
      onPress={onPress}
      style={styles.later}
    >
      <Text
        {...roleTextSize('quietAction')}
        style={[typeStyle('quietAction', tokens), { color: colors.muted }]}
      >
        {strings.onboarding.later}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  later: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
