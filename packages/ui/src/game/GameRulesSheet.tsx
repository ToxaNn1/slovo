import { StyleSheet, Text, View } from 'react-native';

import { BottomSheet } from '../primitives/BottomSheet';
import { Button, ButtonsInSheet } from '../primitives/Button';
import { SheetTitle } from '../primitives/SheetParts';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { roleTextSize, space, typeStyle } from '../tokens';

/**
 * A Game Mode's rules in a bottom sheet: its title, the mode's short lines
 * in order and one button for a Game to start. It closes without starting
 * on a swipe down, a tap outside or VoiceOver's escape gesture. Needs a
 * `SafeAreaProvider` above it.
 */
export function GameRulesSheet({
  visible,
  title,
  rules,
  start,
  onStart,
  onClose,
  onDismissed,
}: {
  visible: boolean;
  /** The sheet's title, such as «Як грати». */
  title: string;
  /** The mode's rules, one short line each. */
  rules: readonly string[];
  /** The button's label, such as «Почати». */
  start: string;
  onStart: () => void;
  onClose: () => void;
  /** Runs once the sheet has slid away, whatever closed it. */
  onDismissed: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <BottomSheet visible={visible} onClose={onClose} onDismissed={onDismissed} testID="game-rules">
      <SheetTitle>{title}</SheetTitle>
      <View style={styles.rules}>
        {rules.map((line) => (
          <Text
            key={line}
            {...roleTextSize('statsLine')}
            {...voice}
            style={[typeStyle('statsLine', tokens), { color: colors.ink }]}
          >
            {line}
          </Text>
        ))}
      </View>
      <ButtonsInSheet>
        <Button label={start} onPress={onStart} testID="game-rules-start" />
      </ButtonsInSheet>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  rules: { gap: space[3], paddingVertical: space[5] },
});
