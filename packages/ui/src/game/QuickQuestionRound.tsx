'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { QuickQuestionAnswer, QuickQuestionRound as AskedRound } from '@slovo/core';
import { askedOutcome, sentences } from '@slovo/core';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type ViewInstance } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { type PageMotion, useFeedPage } from '../primitives/FeedPage';
import { bezier } from '../primitives/timing';
import { useOverCardFrameRef } from '../primitives/UndoToast';
import { PagerScrollView } from '../primitives/VerticalPager';
import { fill, useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import {
  entryCardFrame,
  motion,
  quickQuestionCard,
  roleTextSize,
  swipeStampLayout,
  typeStyle,
} from '../tokens';
import { AnswerSheet, cardLine, unrepeated } from './AnswerSheet';
import { QuickQuestionOptions } from './QuickQuestionOptions';
import { RoundCard } from './RoundCard';
import { useShortRound } from './round-short';
import { askedAs } from './RoundPrompt';
import { useOutcomeFeedback } from './useGameFeedback';

/**
 * A Quick Question in the Feed, one card (board 03): its label on an ink tag,
 * the prompt asked as the Game asks it (a Tip's question under the Tip's
 * label, the non-standard form the Tip replaces under it, «замість «…»»), and
 * the four options with their keys. VoiceOver reads the tag as the card's
 * heading, its label and then the title. Once answered, the options show the
 * right one and the one picked, the card draws up to its content over the
 * answer panel, which explains it, so the question and every option stay in
 * sight, and one too tall for that scrolls inside itself to the right option.
 * «Далі» closes the panel, and so do the system's back gesture and turning to
 * another card.
 */
export function QuickQuestionRound({
  title,
  round,
  label,
  answer,
  onAnswer,
}: {
  title: string;
  /** The Round as the reader sees it before the pick, the right option kept out. */
  round: AskedRound;
  /** The Game Mode's label, over the prompt of a Round asked under the mode's label. */
  label: string;
  /** The pick as the Core judged it; none yet. */
  answer: QuickQuestionAnswer | undefined;
  onAnswer: (option: number) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const asked = askedAs(round, label, strings.game.round);
  const instead =
    round.nonStandardForm === undefined
      ? undefined
      : fill(strings.game.round.prompts.instead, { wrong: round.nonStandardForm });
  // Only the answer given now plays, not one kept from an earlier visit.
  useOutcomeFeedback(answer && askedOutcome(answer));
  // The panel explains the answer picked on this card, not one kept from an earlier visit; a card
  // drawn again while the panel is open shows the same answer, which VoiceOver does not hear again.
  const [picked, setPicked] = useState(false);
  const { phase, motion: pageMotion } = useFeedPage();
  if (picked && phase !== 'current') setPicked(false);
  const explained = picked ? answer : undefined;
  const closePanel = () => {
    setPicked(false);
  };
  // A toast raised over the card spans it, just above the tab bar (owner, 09.12).
  const frameRef = useOverCardFrameRef();
  const layout = quickQuestionCard[useShortRound() ? 'short' : 'regular'];
  const fit = useQuickQuestionFit(explained !== undefined, pageMotion);
  return (
    <Animated.View
      ref={fit.ref}
      testID="quick-question"
      onLayout={({ nativeEvent }) => {
        fit.setOuter(nativeEvent.layout.height);
      }}
      style={[styles.quickQuestion, fit.style]}
    >
      <View
        ref={frameRef}
        testID="quick-question-card"
        style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line }]}
      >
        {/* The card fills its page and a long question scrolls inside it, never the page (owner, 16.11). */}
        <PagerScrollView
          testID="quick-question-scroll"
          contentContainerStyle={[styles.content, { gap: layout.gap, padding: layout.padding }]}
          onLayout={({ nativeEvent }) => {
            fit.setLaidOut(nativeEvent.layout.height > 0);
          }}
          onContentSizeChange={(_, height) => {
            fit.setContent(height);
          }}
          showsTo={
            explained !== undefined && fit.rightFoot !== undefined
              ? fit.rightFoot + layout.padding
              : undefined
          }
        >
          <View
            testID="quick-question-tag"
            accessible
            accessibilityRole="header"
            // The tag's visible label first, so the name VoiceOver reads holds what it shows;
            // a label that is the title itself, the Word Meaning question's, is read once.
            accessibilityLabel={asked.label === title ? title : sentences([asked.label, title])}
            style={[styles.tag, { backgroundColor: colors.ink }]}
          >
            <Text
              {...roleTextSize('quickQuestionTag')}
              {...voice}
              style={[typeStyle('quickQuestionTag', tokens), { color: colors.background }]}
            >
              {asked.label}
            </Text>
          </View>
          <RoundCard
            label={asked.label}
            prompt={asked.prompt}
            highlight={round.highlight}
            gap={round.gap}
            definition={round.definition}
            quickQuestion={{ instead }}
          />
          {/* The options stand at the card's foot; a question too long for that pushes them down (owner 06.12). */}
          <View
            testID="quick-question-room"
            style={[styles.room, { marginTop: -layout.gap }]}
            onLayout={({ nativeEvent }) => {
              fit.setRoom(nativeEvent.layout.height);
            }}
          />
          <QuickQuestionOptions
            options={round.options}
            answer={answer}
            onRightFoot={fit.setRightFoot}
            onPick={(option) => {
              setPicked(true);
              onAnswer(option);
            }}
          />
        </PagerScrollView>
      </View>
      <AnswerSheet
        answer={explained}
        line={
          explained === undefined
            ? undefined
            : unrepeated(cardLine(explained.sheet, explained.entry), explained.right, [
                asked.prompt,
                round.prompt,
                round.definition,
                ...round.options.map(({ text }) => text),
              ])
        }
        onHeight={fit.setPanel}
        onNext={closePanel}
        onBack={closePanel}
      />
    </Animated.View>
  );
}

/** The room a Quick Question's card leaves under it at the Word card's height. */
const QUICK_QUESTION_ROOM = swipeStampLayout.room + entryCardFrame.shadow;

/**
 * The room under a Quick Question's card. At rest it is the one the Word card
 * leaves, so both are one height in the Feed, or none when the question and
 * options would not fit that (owner 09.12). While the answer is `explained`,
 * the card draws up to its content, and clear of the panel at the window's
 * foot, with the panel's rise. By what the content needs, the room over the
 * options left out, so the card never swings between two heights.
 */
function useQuickQuestionFit(explained: boolean, pageMotion: PageMotion | undefined) {
  const ref = useRef<ViewInstance>(null);
  const [outer, setOuter] = useState(0);
  const [laidOut, setLaidOut] = useState(false);
  const [content, setContent] = useState(0);
  const [room, setRoom] = useState(0);
  const [panel, setPanel] = useState(0);
  const [rightFoot, setRightFoot] = useState<number>();
  /**
   * How far the page's foot is over the window's, over the tab bar. An option takes a tap while the
   * page still slides in, so it is measured once the page rests; until then the card leaves the
   * panel's whole height.
   */
  const [under, setUnder] = useState(0);
  const [settled, setSettled] = useState(false);
  useAnimatedReaction(
    () => pageMotion === undefined || pageMotion.towards.value === 'settled',
    (rests, before) => {
      if (rests !== before) scheduleOnRN(setSettled, rests);
    },
    [pageMotion],
  );
  const window = useWindowDimensions();
  useEffect(() => {
    if (!explained || !settled) return;
    ref.current?.measureInWindow((_x, y, _width, height) => {
      setUnder(Math.max(0, window.height - y - height));
    });
  }, [explained, settled, window.height, outer]);
  const needed = content - room + 2 * quickQuestionCard.border;
  const known = outer > 0 && content > 0 && laidOut;
  const rest = known && needed > outer - QUICK_QUESTION_ROOM + 0.5 ? 0 : QUICK_QUESTION_ROOM;
  const lifted = known && explained && panel > 0;
  const target = lifted ? Math.max(rest, panel - under, outer - needed) : rest;

  const reduceMotion = useReduceMotion();
  const height = useSharedValue(target);
  // Only the panel moves the card: one just laid out takes its height at once.
  const wasLifted = useRef(false);
  useEffect(() => {
    const moves = lifted || wasLifted.current;
    wasLifted.current = lifted;
    height.value =
      reduceMotion || !moves
        ? target
        : withTiming(target, {
            duration: motion.answerPanel.duration,
            easing: bezier(motion.answerPanel.easing),
            reduceMotion: ReduceMotion.Never,
          });
  }, [target, lifted, reduceMotion, height]);
  const style = useAnimatedStyle(() => ({ paddingBottom: height.value }));
  return {
    ref,
    style,
    setOuter,
    setLaidOut,
    setContent,
    setRoom,
    setPanel,
    setRightFoot,
    rightFoot,
  };
}

const styles = StyleSheet.create({
  // The Feed's page frames the Quick Question's card as it does a Word card (owner 16.11).
  // Ends where a framed Word card's face ends: over the room it leaves for the swipe stamp
  // and its offset shadow, so both cards in the Feed are the same height (owner 21.11).
  quickQuestion: { flex: 1 },
  card: {
    flex: 1,
    borderRadius: quickQuestionCard.radius,
    borderWidth: quickQuestionCard.border,
    overflow: 'hidden',
  },
  content: { flexGrow: 1 },
  room: { flexGrow: 1 },
  tag: {
    alignSelf: 'flex-start',
    marginLeft: quickQuestionCard.tag.marginLeft,
    paddingVertical: quickQuestionCard.tag.paddingVertical,
    paddingHorizontal: quickQuestionCard.tag.paddingHorizontal,
    transform: [{ skewX: quickQuestionCard.tag.skew }],
  },
});
