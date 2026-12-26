'use no memo';
// Reanimated code: the React Compiler skips this module.

import { stressLabel, type WordCardModel, type YesterdayQuiz } from '@slovo/core';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { capitalised } from '../entries/capitalised';
import { useGameHaptics } from '../game/useGameHaptics';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { QuizOption, type QuizOptionLook } from '../primitives/QuizOption';
import { useCascade } from '../primitives/useCascade';
import { useFeedPage } from '../primitives/FeedPage';
import {
  entryCardFrame,
  feedShort,
  swipeStampLayout,
  typeStyle,
  yesterdayCard,
  roleTextSize,
} from '../tokens';
import { FeedNoticeCard } from './FeedNoticeCard';
import { useShortFeed } from './feed-short';

/**
 * Yesterday «Памʼятаєш учорашнє слово?» (board f5): the day before's Word of
 * the Day, its Lemma in red, and three meanings to pick its own from. A right pick lights its option red with a check and pops it,
 * «Влучно!» under the options; a wrong one turns its option ink, struck
 * through with a cross, sunk and shaken, the right one lights a moment
 * later, the rest fade, «Майже. Наступне вийде.». A second tap on the picked
 * option clears the pick, and another option can be picked, as on the board;
 * only the first pick goes to `onAnswer`, the rest change the look alone.
 * It rises in; under Reduce Motion it fades in and nothing pops or shakes.
 * Filled, the question sits at the top of the card and the options with the
 * verdict at its bottom, the free room between them.
 */
export function YesterdayCard({
  word,
  quiz,
  onAnswer,
  fill = false,
}: {
  word: WordCardModel;
  quiz: YesterdayQuiz;
  /** Told the reader's first pick, the place of the meaning among `quiz.meanings`. */
  onAnswer: (option: number) => void;
  /**
   * The card fills what its page leaves it, on a page of its own or under the
   * Weekly Recap, and ends where a framed Word card ends (owner 15.11, 23.11, 30.11).
   */
  fill?: boolean;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const turnActions = useFeedPage().turnActions;
  // On iPhone SE tighter, so its options fit under «Твій тиждень» (app pass 06.12).
  const short = useShortFeed();
  const gap = short ? feedShort.yesterday.gap : yesterdayCard.gap;
  const gameHaptics = useGameHaptics();
  const entered = useCascade(0, {
    variant: 'rise',
    stagger: 0,
    duration: yesterdayCard.enter.duration,
    delay: yesterdayCard.enter.delay,
  });
  const [chosen, setChosen] = useState(quiz.answered);
  // The wrong pick the right option has lit for, a moment after it.
  const [litFor, setLitFor] = useState(quiz.answered);
  const answered = useRef(quiz.answered !== undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  const choose = (place: number) => {
    const next = chosen === place ? undefined : place;
    setChosen(next);
    // Each pick lights the right one afresh, a moment after it.
    setLitFor(undefined);
    clearTimeout(timer.current);
    if (next === undefined) return;
    if (next === quiz.right) gameHaptics.rightAnswer();
    else {
      gameHaptics.wrongAnswer();
      timer.current = setTimeout(() => {
        setLitFor(next);
      }, yesterdayCard.lightDelay);
    }
    if (answered.current) return;
    answered.current = true;
    onAnswer(next);
  };
  const lookOf = (place: number): QuizOptionLook => {
    if (chosen === undefined) return 'rest';
    if (place === quiz.right) return chosen === quiz.right || litFor === chosen ? 'right' : 'rest';
    return place === chosen ? 'wrong' : 'dimmed';
  };
  const optionLabel = (meaning: string, look: QuizOptionLook) =>
    [
      meaning,
      look === 'right'
        ? strings.game.round.correct
        : look === 'wrong'
          ? strings.game.round.chosen
          : undefined,
    ]
      .filter(Boolean)
      .join(', ');
  const title = strings.feedNotices.yesterday.title;
  const verdictColor = chosen === quiz.right ? colors.accentText : colors.ink;
  const verdict =
    chosen === undefined
      ? ''
      : chosen === quiz.right
        ? strings.feedNotices.yesterday.right
        : strings.feedNotices.yesterday.wrong;
  const verdictUp = short && verdict !== '';
  return (
    <Animated.View testID="yesterday" style={[entered, fill && styles.fill]}>
      <FeedNoticeCard
        notice="yesterday"
        gap={gap}
        fill={fill}
        {...(short ? { padding: feedShort.padding } : {})}
      >
        <View style={{ gap }}>
          {/* On the SE the verdict takes the question's place once answered, so the options keep
              their room under «Твій тиждень» (app pass 07.12, B-29). */}
          <Text
            {...roleTextSize('yesterdayTitle')}
            accessibilityRole="header"
            {...(verdictUp
              ? { testID: 'yesterday-verdict', accessibilityLiveRegion: 'polite' }
              : {})}
            {...voice}
            {...turnActions}
            style={[
              typeStyle('yesterdayTitle', tokens),
              { color: verdictUp ? verdictColor : colors.ink },
            ]}
          >
            {verdictUp ? verdict : title}
          </Text>
          <Text
            {...roleTextSize('yesterdayLemma')}
            {...voice}
            accessibilityLabel={stressLabel(strings.wordCard, word.lemma, word.stressedVowels)}
            style={[typeStyle('yesterdayLemma', tokens), { color: colors.accent }]}
          >
            {capitalised(word.lemma, voice.accessibilityLanguage)}
          </Text>
        </View>
        <View testID="yesterday-answers" style={[{ gap }, fill && styles.bottom]}>
          <View
            testID="yesterday-options"
            style={{ gap: short ? feedShort.yesterday.optionGap : yesterdayCard.optionGap }}
          >
            {quiz.meanings.map((meaning, place) => (
              <QuizOption
                key={String(place)}
                testID={`yesterday-option-${String(place)}`}
                meaning={meaning}
                look={lookOf(place)}
                accessibilityLabel={optionLabel(meaning, lookOf(place))}
                picked={place === chosen}
                onPress={() => {
                  choose(place);
                }}
              />
            ))}
          </View>
          {!short && (
            <Text
              {...roleTextSize('yesterdayVerdict')}
              testID="yesterday-verdict"
              accessibilityLiveRegion="polite"
              {...voice}
              style={[
                typeStyle('yesterdayVerdict', tokens),
                styles.verdict,
                { color: verdictColor },
              ]}
            >
              {verdict}
            </Text>
          )}
        </View>
      </FeedNoticeCard>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Ends where a framed Word card's face ends: over the room it leaves for the swipe stamp
  // and its offset shadow, as the Quick Question does (owner, 23.11).
  fill: { flex: 1, paddingBottom: swipeStampLayout.room + entryCardFrame.shadow },
  // The auto margin takes the free room, so the answers sit at the card's bottom (owner, 23.11).
  bottom: { marginTop: 'auto' },
  verdict: { minHeight: yesterdayCard.verdictHeight },
});
