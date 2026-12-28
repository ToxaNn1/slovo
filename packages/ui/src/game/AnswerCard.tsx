import { type ComponentProps, useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  ScrollView,
  type ScrollViewInstance,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';

import { useMascotShown } from '../decor/MascotShown';
import { Button } from '../primitives/Button';
import { Mascot } from '../primitives/Mascot';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fill, useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import {
  answerPanel,
  capitalMarkRoom,
  fontScaleCap,
  offsetShadow,
  roleTextSize,
  roundLayout,
  space,
  type TypeRole,
  typeRoles,
  typeStyle,
} from '../tokens';
import { useShortRound } from './round-short';

/**
 * What the answer panel says (board 03): the Mascot, «Влучно!» or «Мимо!»
 * with «Тепер знатимеш.» under it, «Далі →» beside them, and the explanation
 * under all, which scrolls past `answerPanel.lines` lines. VoiceOver hears
 * the verdict, the right answer and the explanation as the card shows.
 */
export function AnswerCard({
  right,
  rightAnswer,
  line,
  onNext,
}: {
  right: boolean;
  /** The right answer, which VoiceOver says after the verdict; none to say. */
  rightAnswer?: string | undefined;
  /** The explanation; none when there is nothing to explain, or it is in sight already. */
  line: string | undefined;
  onNext: () => void;
}) {
  const { strings, voice } = useEdition();
  const tokens = useTokens();
  const { colors } = tokens;
  const short = useShortRound();
  const mascotShown = useMascotShown();
  const { answerCard: card, banner } = strings.game.round;
  const verdict = right ? card.right : card.wrong;
  const answer =
    rightAnswer === undefined ? undefined : fill(banner.answer, { answer: rightAnswer });
  const spoken = [verdict, answer === undefined ? undefined : `${answer}.`, line]
    .filter((part) => part !== undefined)
    .join(' ');
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);
  const titleRole = short ? 'answerVerdictShort' : 'answerVerdict';
  return (
    <View testID="game-answer-card" style={styles.card}>
      <View style={styles.head}>
        {mascotShown && (
          <View style={styles.mascot}>
            <Mascot
              state={right ? 'happy' : 'waits'}
              width={answerPanel[short ? 'short' : 'regular'].mascot}
            />
          </View>
        )}
        <View style={styles.titles}>
          <WholeWordsText
            testID="game-answer-card-title"
            accessibilityRole="header"
            {...voice}
            text={verdict}
            typeRole={titleRole}
            style={[typeStyle(titleRole, tokens), { color: colors.ink }]}
          />
          {!right && (
            <Text
              {...roleTextSize('answerNote')}
              {...voice}
              testID="game-answer-card-note"
              style={[typeStyle('answerNote', tokens), { color: colors.muted }]}
            >
              {card.wrongNote}
            </Text>
          )}
        </View>
        <View style={styles.button}>
          <Button testID="game-next" label={card.next} size="panel" onPress={onNext} />
        </View>
      </View>
      {line !== undefined && <Explanation line={line} short={short} />}
    </View>
  );
}

/**
 * The explanation, as tall as its text up to four lines; a longer one scrolls in its place, cut
 * mid-line (`answerPanel.lines`), so it never looks as if it ended there.
 */
function Explanation({ line, short }: { line: string; short: boolean }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const { fontScale } = useWindowDimensions();
  const scroll = useRef<ScrollViewInstance>(null);
  const role = short ? 'answerExplanationShort' : 'answerExplanation';
  const most =
    answerPanel.lines * typeRoles[role].lineHeight * Math.min(fontScale, fontScaleCap.text);
  return (
    <ScrollView
      ref={scroll}
      testID="game-answer-card-scroll"
      style={[styles.explanation, { maxHeight: Math.ceil(most) }]}
      bounces={false}
      onContentSizeChange={(_, height) => {
        // More than it shows: the indicator says so once.
        if (height > Math.ceil(most) + 1) scroll.current?.flashScrollIndicators();
      }}
    >
      <Text
        {...roleTextSize(role)}
        testID="game-answer-card-line"
        {...voice}
        style={[typeStyle(role, tokens), { color: tokens.colors.ink }]}
      >
        {line}
      </Text>
    </ScrollView>
  );
}

/** The verdict over an answered Round, the heading of the sheet after the answer. */
export function VerdictTitle({
  testID,
  typeRole,
  text,
}: {
  testID: string;
  typeRole: Extract<TypeRole, 'roundVerdict'>;
  text: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Text
      testID={testID}
      accessibilityRole="header"
      {...roleTextSize(typeRole)}
      {...voice}
      style={[
        typeStyle(typeRole, tokens),
        // The board's banner title sits clear of the slant over the sheet, not on its low edge.
        { marginTop: space[3] - capitalMarkRoom(typeRole, tokens), color: tokens.colors.ink },
      ]}
    >
      {text}
    </Text>
  );
}

/** «Далі →» under an answered Round, on the accent for a right answer, on the ink for a wrong one. */
export function NextButton({
  label,
  right,
  onPress,
  size = 'large',
  style = styles.next,
}: {
  label: string;
  right: boolean;
  onPress: () => void;
  /** The button's height: a lower one beside the answer banner's text. */
  size?: ComponentProps<typeof Button>['size'];
  /** Where it stands; under the answer card's text by default. */
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={style}>
      <Button
        testID="game-next"
        label={label}
        size={size}
        variant={right ? 'onAccent' : 'primary'}
        onPress={onPress}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: answerPanel.gap },
  head: { flexDirection: 'row', alignItems: 'center', gap: answerPanel.headGap },
  // Takes back the room the Mascot keeps around its figure.
  mascot: { margin: -space[4] },
  titles: { flex: 1, gap: answerPanel.titleGap },
  // The button's edge hangs under its place, as the board draws it.
  button: { marginBottom: -offsetShadow.rest.depth },
  explanation: { flexGrow: 0 },
  next: { marginTop: roundLayout.tightGap },
});
