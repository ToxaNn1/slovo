import { StyleSheet, Text, View } from 'react-native';

import { PressedTile } from '../primitives/PressedTile';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { profileCards, roleTextSize, typeStyle } from '../tokens';
import { DayGlyph } from './DayGlyph';
import { EmphasisedText } from './EmphasisedText';
import { useRaised } from './raised';
import { SlantedBar } from './SlantedBar';

/** The Streak freezes held as one row (`Userie`): the frozen day's mark, «Заморозка» and «1 в запасі». */
export function FreezeRow({
  title,
  held,
  onPress,
}: {
  title: string;
  held: string;
  onPress: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const raised = useRaised();
  return (
    <PressedTile
      testID="profile-freeze-row"
      radius={profileCards.radius}
      accessibilityLabel={`${title}, ${held}`}
      onPress={onPress}
      faceStyle={styles.freeze}
    >
      <View style={[styles.icon, { backgroundColor: raised }]}>
        <DayGlyph name="snow" size={profileCards.freeze.icon.glyph} color={colors.ink} />
      </View>
      <View style={styles.freezeWords}>
        <Text
          {...roleTextSize('profileCardTitle')}
          {...voice}
          style={[typeStyle('profileCardTitle', tokens), { color: colors.ink }]}
        >
          {title}
        </Text>
        <Text
          {...roleTextSize('profileNote')}
          {...voice}
          style={[typeStyle('profileNote', tokens), { color: colors.muted }]}
        >
          {held}
        </Text>
      </View>
    </PressedTile>
  );
}

/** The Daily or Weekly Goal's card (`Userie`): its title, «142 з 350 слів» and the slanted bar. */
export function GoalCard({
  title,
  words,
  seen,
  goal,
  onPress,
}: {
  title: string;
  /** «142 з 350 слів», whose `seen` is set large. */
  words: string;
  seen: number;
  goal: number;
  onPress: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <PressedTile
      testID="profile-goal"
      radius={profileCards.radius}
      accessibilityLabel={`${title}, ${words}`}
      onPress={onPress}
      faceStyle={styles.goal}
    >
      <View style={styles.goalHead}>
        <Text
          {...roleTextSize('profileCardTitle')}
          {...voice}
          style={[typeStyle('profileCardTitle', tokens), { color: colors.ink }]}
        >
          {title}
        </Text>
        <EmphasisedText
          testID="profile-goal-words"
          text={words}
          emphasis={String(seen)}
          typeRole="profileNote"
          emphasisRole="goalSeen"
        />
      </View>
      <SlantedBar testID="profile-goal-bar" fraction={Math.min(1, seen / goal)} />
    </PressedTile>
  );
}

const styles = StyleSheet.create({
  freeze: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: profileCards.freeze.gap,
    paddingHorizontal: profileCards.freeze.paddingX,
    paddingVertical: profileCards.freeze.paddingY,
  },
  icon: {
    width: profileCards.freeze.icon.width,
    height: profileCards.freeze.icon.height,
    borderRadius: profileCards.freeze.icon.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // At a large text size the note goes under the title rather than break a word.
  freezeWords: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: profileCards.freeze.gap,
  },
  goal: { padding: profileCards.goal.padding, gap: profileCards.goal.gap },
  goalHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: profileCards.goal.headGap,
  },
});
