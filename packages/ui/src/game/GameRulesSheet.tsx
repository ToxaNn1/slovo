import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { Button } from '../primitives/Button';
import { SheetTitle } from '../primitives/SheetParts';
import { unwidowed } from '../primitives/unwidowed';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { gameRulesLayout, roleTextSize, roundShort, typeStyle } from '../tokens';
import { GameRulePicture, type GameRulePictureContent } from './GameRulePicture';

/** One rule of a Game Mode: its short line and the picture that shows it, if it has one. */
export interface GameRule {
  readonly text: string;
  readonly picture?: GameRulePictureContent | undefined;
}

/**
 * A Game Mode's rules in a bottom sheet (board 10A), one template for every
 * mode: its title, the mode's short lines in order, each beside its picture,
 * and one button for a Game to start, always in sight while the rules scroll.
 * It closes without starting on a swipe down, a tap outside or VoiceOver's
 * escape gesture. Needs a `SafeAreaProvider` above it.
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
  rules: readonly GameRule[];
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
  const short = useWindowDimensions().height < roundShort.below;
  const lineRole = short ? 'rulesLineShort' : 'rulesLine';
  return (
    <BottomSheet visible={visible} onClose={onClose} onDismissed={onDismissed} testID="game-rules">
      <SheetTitle plate="theme">{title}</SheetTitle>
      <SheetScrollView
        testID="game-rules-content"
        contentContainerStyle={{ gap: gameRulesLayout[short ? 'short' : 'regular'].rowGap }}
      >
        {rules.map(({ text, picture }, index) => (
          <View key={text} style={styles.rule}>
            {picture !== undefined && (
              <GameRulePicture
                picture={picture}
                short={short}
                testID={`game-rule-${String(index)}-picture`}
              />
            )}
            <View style={styles.line}>
              {/* A word too wide for a narrow phone at the largest text shrinks the line, never breaks. */}
              <WholeWordsText
                {...roleTextSize(lineRole)}
                {...voice}
                text={unwidowed(text)}
                typeRole={lineRole}
                style={[typeStyle(lineRole, tokens), { color: colors.ink }]}
              />
            </View>
          </View>
        ))}
      </SheetScrollView>
      <Button label={start} onPress={onStart} testID="game-rules-start" />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  rule: { flexDirection: 'row', alignItems: 'center', gap: gameRulesLayout.gap },
  line: { flex: 1 },
});
