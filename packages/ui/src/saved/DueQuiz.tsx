import { stressLabel, type DueQuestion } from '@slovo/core';
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { capitalised } from '../entries/capitalised';
import { useGameHaptics } from '../game/useGameHaptics';
import { fill, useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { Button } from '../primitives/Button';
import { QuizOption, type QuizOptionLook } from '../primitives/QuizOption';
import { TitledSheet } from '../primitives/TitledSheet';
import { useTapHold } from '../primitives/useTapHold';
import { dueQuiz, roleAt, space, typeStyle, roleTextSize } from '../tokens';
import { DigitText } from '../primitives/DigitText';
import { WholeWordsText } from '../primitives/WholeWordsText';

/**
 * The Due Quiz card «Перевір себе» over the «Вчу» list (board 09, screen
 * 73): red, how many Words it asks today with the ink «Почати» under it,
 * which presses down and opens the sheet, and the number of Words large at
 * the right, clear of both.
 */
export function DueQuizCard({ count, onStart }: { count: number; onStart: () => void }) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const keyColors = useSchemeColors('light');
  const { strings, voice, count: countOf } = useEdition();
  const texts = strings.learning.dueQuiz;
  const line = countOf(texts.count, count);
  return (
    <View
      testID="due-quiz-card"
      style={[styles.card, { borderRadius: radii.card, backgroundColor: colors.accent }]}
    >
      <View pointerEvents="none" style={styles.countPlace}>
        <DigitText
          {...roleTextSize('dueQuizCount')}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          numberOfLines={1}
          style={[
            typeStyle('dueQuizCount', tokens),
            roleAt(
              'dueQuizCount',
              String(count).length > 2 ? dueQuiz.count.longSize : dueQuiz.count.size,
            ),
            { color: keyColors.background, opacity: dueQuiz.count.opacity },
          ]}
        >
          {String(count)}
        </DigitText>
      </View>
      <View
        accessible
        accessibilityLabel={fill(texts.cardLabel, { count: line })}
        style={styles.text}
      >
        {/* Beside the count and the button the column is narrow at the largest text size: the title
            shrinks to fit its widest word rather than break inside it (#2257). */}
        <WholeWordsText
          {...roleTextSize('dueQuizTitle')}
          {...voice}
          text={texts.title}
          typeRole="dueQuizTitle"
          style={[typeStyle('dueQuizTitle', tokens), { color: keyColors.ink }]}
        />
        <Text
          {...roleTextSize('dueQuizLine')}
          {...voice}
          style={[typeStyle('dueQuizLine', tokens), { color: keyColors.ink }]}
        >
          {line}
        </Text>
      </View>
      <View style={styles.start}>
        <Button
          variant="onAccent"
          size="medium"
          label={texts.start}
          onPress={onStart}
          testID="due-quiz-start"
        />
      </View>
    </View>
  );
}

/** How long a new Word's meanings, or «Далі» once it shows, take no tap, in milliseconds. */
const QUIZ_HOLD = 400;

/** What the toast says once the reader taps «Готово»: every answer right, or how many were. */
function useResultText(): (known: number, count: number) => string {
  const { strings, count: countOf } = useEdition();
  const { result } = strings.learning.dueQuiz;
  return (known, count) => {
    if (known < count) return fill(result.partial, { known: String(known), count: String(count) });
    if (count === 1) return result.allRight.single;
    if (count === 2) return result.allRight.both;
    return countOf(result.allRight.many, count);
  };
}

/**
 * The Due Quiz sheet (board 09): «1 з N» and a segment per Word,
 * the Lemma, «Що це означає?» and its three meanings marked «А», «Б», «В».
 * The first pick is the answer, told to `onAnswer`: the right meaning lights
 * red and pops, a wrong pick turns ink, struck through, and shakes, the
 * right one lit too; then «Далі», or «Готово» after the last Word, which
 * hands `onDone` the toast's text. «Скасувати» asks `onClose`; the answers
 * given stay. It asks `questions` as they were when it opened.
 */
export function DueQuizSheet({
  visible,
  questions,
  onAnswer,
  onDone,
  onClose,
  onDismissed,
}: {
  visible: boolean;
  questions: readonly DueQuestion[];
  /** Told the reader's pick, the place of the meaning among the question's `meanings`. */
  onAnswer: (question: DueQuestion, option: number) => void;
  /** Told the toast's text on «Готово». */
  onDone: (result: string) => void;
  onClose: () => void;
  onDismissed?: (() => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const texts = strings.learning.dueQuiz;
  const gameHaptics = useGameHaptics();
  const resultText = useResultText();
  const [place, setPlace] = useState(0);
  const [picked, setPicked] = useState<number | undefined>(undefined);
  const [known, setKnown] = useState(0);
  // «Готово» tells `onDone` once, however fast it is tapped again.
  const done = useRef(false);
  const question = questions[Math.min(place, questions.length - 1)];
  const last = place >= questions.length - 1;
  const marks = [texts.options.first, texts.options.second, texts.options.third];
  // A fast second tap on «Далі» never answers the next Word, nor a fast second tap on a
  // meaning takes «Далі» as it shows up (app pass 06.12).
  const holdOptions = useTapHold(QUIZ_HOLD, place);
  const holdNext = useTapHold(QUIZ_HOLD, picked === undefined);
  // When the finger lifted off «Далі», on the touches' own clock: a busy phone can take a tap made
  // 180 ms later only after the hold above has run out (final recheck 07.12).
  const nextTouchedAt = useRef(-Infinity);

  const pick = (option: number) => {
    if (question === undefined || picked !== undefined) return;
    setPicked(option);
    const right = option === question.right;
    if (right) {
      setKnown((was) => was + 1);
      gameHaptics.rightAnswer();
    } else gameHaptics.wrongAnswer();
    AccessibilityInfo.announceForAccessibility(right ? texts.answered.right : texts.answered.wrong);
    onAnswer(question, option);
  };
  const next = () => {
    if (last) {
      if (done.current) return;
      done.current = true;
      onDone(resultText(known, questions.length));
      return;
    }
    setPlace(place + 1);
    setPicked(undefined);
  };
  /** An option as VoiceOver reads it, with the right one and the pick told once answered. */
  const optionLabel = (label: string, look: QuizOptionLook) =>
    look === 'right'
      ? `${label}, ${strings.game.round.correct}`
      : look === 'wrong'
        ? `${label}, ${strings.game.round.chosen}`
        : label;
  const lookOf = (option: number): QuizOptionLook => {
    if (question === undefined || picked === undefined) return 'rest';
    if (option === question.right) return 'right';
    return option === picked ? 'wrong' : 'dimmed';
  };
  const lemma = capitalised(question?.lemma ?? '', voice.accessibilityLanguage);

  return (
    <TitledSheet
      visible={visible}
      title={texts.title}
      cancelLabel={texts.cancel}
      onClose={onClose}
      onDismissed={onDismissed}
      testID="due-quiz"
      topKey={place}
      aside={
        question === undefined ? undefined : (
          <DigitText
            {...roleTextSize('dueQuizProgress')}
            {...voice}
            testID="due-quiz-progress"
            style={[typeStyle('dueQuizProgress', tokens), { color: colors.muted }]}
          >
            {fill(texts.progress, {
              index: String(place + 1),
              count: String(questions.length),
            })}
          </DigitText>
        )
      }
    >
      {question !== undefined && (
        <>
          <View style={styles.segments} importantForAccessibility="no-hide-descendants">
            {questions.map((each, at) => (
              <View
                key={each.wordId}
                style={[
                  styles.segment,
                  {
                    backgroundColor:
                      at < place ? colors.accent : at === place ? colors.ink : colors.line,
                  },
                ]}
              />
            ))}
          </View>
          <Text
            {...roleTextSize('dueQuizLemma')}
            {...voice}
            accessibilityRole="header"
            testID="due-quiz-lemma"
            accessibilityLabel={stressLabel(strings.wordCard, lemma, question.stressedVowels)}
            style={[typeStyle('dueQuizLemma', tokens), { color: colors.ink }]}
          >
            {lemma}
          </Text>
          <Text
            {...roleTextSize('dueQuizQuestion')}
            {...voice}
            style={[typeStyle('dueQuizQuestion', tokens), { color: colors.muted }]}
          >
            {texts.question}
          </Text>
          <View style={styles.options}>
            {question.meanings.map((meaning, option) => (
              <QuizOption
                key={`${question.wordId}-${String(option)}`}
                testID={`due-quiz-option-${String(option)}`}
                meaning={meaning}
                look={lookOf(option)}
                picked={option === picked}
                mark={marks[option]}
                minHeight={dueQuiz.optionHeight}
                inert={picked !== undefined}
                accessibilityLabel={optionLabel(
                  fill(texts.optionLabel, { option: marks[option] ?? '', meaning }),
                  lookOf(option),
                )}
                onPress={(event) => {
                  if (event.nativeEvent.timestamp - nextTouchedAt.current < QUIZ_HOLD) return;
                  holdOptions(() => {
                    pick(option);
                  });
                }}
              />
            ))}
          </View>
          {/* «Далі» keeps its room before the answer too, so the sheet never grows under the finger (owner, 07.12). */}
          <View
            style={picked === undefined && styles.waiting}
            pointerEvents={picked === undefined ? 'none' : 'auto'}
            accessibilityElementsHidden={picked === undefined}
            importantForAccessibility={picked === undefined ? 'no-hide-descendants' : 'auto'}
          >
            <Button
              variant="inverse"
              label={last ? texts.done : texts.next}
              onPress={(event) => {
                holdNext(() => {
                  nextTouchedAt.current = event.nativeEvent.timestamp;
                  next();
                });
              }}
              testID="due-quiz-next"
            />
          </View>
        </>
      )}
    </TitledSheet>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: dueQuiz.card.gap,
    padding: dueQuiz.card.padding,
    paddingLeft: dueQuiz.card.paddingLeft,
    paddingRight: dueQuiz.count.room,
    overflow: 'hidden',
  },
  // The count stands at the card's right, centred on its height, clear of the text and the button.
  countPlace: {
    ...StyleSheet.absoluteFill,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: dueQuiz.count.right,
    // The font draws digits above the middle of their line: the drop sets them on the card's middle.
    paddingTop: dueQuiz.count.drop,
  },
  text: { gap: dueQuiz.card.textGap },
  start: { alignItems: 'flex-start' },
  // One segment per Word across the sheet's width: many Words make them narrower, never wider.
  segments: { flexDirection: 'row', gap: dueQuiz.segment.gap },
  segment: {
    flex: 1,
    maxWidth: dueQuiz.segment.width,
    height: dueQuiz.segment.height,
    transform: [{ skewX: dueQuiz.segment.skew }],
  },
  options: { gap: space[2] },
  waiting: { opacity: 0 },
});
