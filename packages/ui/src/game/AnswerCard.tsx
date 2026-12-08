import { type ComponentProps, useEffect } from 'react';
import {
  AccessibilityInfo,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useEdition } from '../providers/EditionProvider';
import { Button } from '../primitives/Button';
import {
  capitalMarkRoom,
  type ColorScheme,
  roundLayout,
  space,
  type TypeRole,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { SchemeTokens, useTokens } from '../providers/TokensProvider';

/**
 * The answer card the sheet after an answer shows (board 07, spec #1674),
 * on the accent for a right answer, «Влучно!», or on the ink for a wrong one,
 * «Майже. Наступне вийде.»: the verdict, one line of explanation, the
 * Definition or the Correction's explanation, and «Далі →». It takes the
 * colours of the sheet it is on. The Example and its author live in the
 * expanded Game Review rows. VoiceOver hears the verdict and the line as the
 * card shows. On the accent the line sits on an inset in the Theme's own
 * surface, as ink on red reads poorly in a long text (owner 06.12).
 */
export function AnswerCard({
  right,
  line,
  themeScheme,
  onNext,
}: {
  right: boolean;
  /** The explanation line; none when the Entry has nothing to explain. */
  line: string | undefined;
  /** The Theme's colour scheme under the sheet, which the inset on the accent takes. */
  themeScheme: ColorScheme;
  onNext: () => void;
}) {
  const { strings } = useEdition();
  const card = strings.game.round.answerCard;
  const verdict = right ? card.right : card.wrong;
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(line === undefined ? verdict : `${verdict} ${line}`);
  }, [verdict, line]);
  return (
    <View testID="game-answer-card" style={styles.card}>
      <VerdictTitle testID="game-answer-card-title" typeRole="answerVerdict" text={verdict} />
      {line === undefined ? null : right ? (
        <ExplanationInset line={line} themeScheme={themeScheme} />
      ) : (
        <ExplanationLine line={line} />
      )}
      <NextButton label={card.next} right={right} onPress={onNext} />
    </View>
  );
}

/** The explanation line in the colours of the scheme it is in. */
function ExplanationLine({ line }: { line: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Text
      {...roleTextSize('roundExplanation')}
      testID="game-answer-card-line"
      {...voice}
      style={[typeStyle('roundExplanation', tokens), { color: tokens.colors.ink }]}
    >
      {line}
    </Text>
  );
}

/** The explanation line on an inset in the Theme's own surface and ink (`themeScheme`). */
function ExplanationInset({ line, themeScheme }: { line: string; themeScheme: ColorScheme }) {
  return (
    <SchemeTokens colorScheme={themeScheme}>
      <Inset line={line} />
    </SchemeTokens>
  );
}

function Inset({ line }: { line: string }) {
  const { colors, radii } = useTokens();
  return (
    <View style={[styles.inset, { backgroundColor: colors.surface, borderRadius: radii.tile }]}>
      <ExplanationLine line={line} />
    </View>
  );
}

/** The verdict over an answered Round, the heading of the sheet after the answer. */
export function VerdictTitle({
  testID,
  typeRole,
  text,
}: {
  testID: string;
  typeRole: Extract<TypeRole, 'answerVerdict' | 'roundVerdict'>;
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
        { marginTop: space[3] - capitalMarkRoom(typeRole), color: tokens.colors.ink },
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
  card: { gap: roundLayout.sheetGap, paddingHorizontal: space[1], paddingBottom: space[2] },
  inset: { paddingHorizontal: space[4], paddingVertical: space[3] },
  next: { marginTop: roundLayout.tightGap },
});
