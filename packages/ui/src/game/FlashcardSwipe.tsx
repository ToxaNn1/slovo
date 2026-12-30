'use no memo';
// Reanimated and gesture code: the React Compiler skips this module.

import type { KnowledgeMark } from '@slovo/core';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  type ReactNode,
  type Ref,
} from 'react';
import { StyleSheet, Text } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  ReduceMotion,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { flyFrom, MARK_SHARE } from '../entries/SwipeMarksMotion';
import { useSwipeMarksCard } from '../entries/use-swipe-marks-card';
import { useSwipeMarksPan } from '../entries/use-swipe-marks-pan';
import { FeedPageActions } from '../primitives/FeedPage';
import { useEdition } from '../providers/EditionProvider';
import { useHaptics } from '../providers/HapticsProvider';
import { useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { flashcard, roleTextSize, swipeMarkLayout, typeStyle, type TypeRole } from '../tokens';
import { useShortRound } from './round-short';

const FADE = { duration: flashcard.fadeMs, reduceMotion: ReduceMotion.Never };

/** The screen deals the next card itself, so the fly turns no page. */
const noTurn = () => {
  'worklet';
};

/** Answers the card as a swipe to the mark's side would; «Не знаю» on the front turns it over. */
export interface FlashcardSwipeHandle {
  readonly answer: (mark: KnowledgeMark) => void;
}

/**
 * One Flashcard that goes aside to its answer, right «Знаю» and left «Не
 * знаю», by the Feed's swipe or by a button through its handle: it follows the
 * finger, tilts up to 4° and takes the mark's tag as it nears the threshold,
 * then flies off. On its front only «Знаю» is an answer: «Не знаю» turns it to
 * its meaning, and a swipe that way brings it back to its place. It tells `lean`, from -1 to 1, where it heads, and brings it
 * back to rest as it comes in. Under Reduce Motion it stays in place and fades
 * in after the card before it.
 */
export function FlashcardSwipe({
  ref,
  lean,
  flipped,
  fadesIn,
  onTurn,
  onAnswer,
  children,
}: {
  ref: Ref<FlashcardSwipeHandle>;
  lean: SharedValue<number>;
  flipped: boolean;
  /** Whether another card stood here before, which this one fades in after under Reduce Motion. */
  fadesIn: boolean;
  /** «Не знаю» on the front: shows the meaning. */
  onTurn: () => void;
  onAnswer: (mark: KnowledgeMark) => void;
  children: ReactNode;
}) {
  const { strings } = useEdition();
  const texts = strings.knowledge.swipe.edges;
  const haptics = useHaptics();
  const reduceMotion = useReduceMotion();
  const card = useSwipeMarksCard(true);
  const { offset, drag, markDistance, flying } = card;
  /** A card takes one answer, from whichever comes first: the swipe, a button or VoiceOver. */
  const answered = useRef(false);

  const release = useCallback(
    (mark: KnowledgeMark) => {
      if (answered.current) return;
      if (mark === 'unknown' && !flipped) {
        haptics.selection();
        onTurn();
        return;
      }
      answered.current = true;
      haptics.selection();
      drag.value = withTiming((mark === 'known' ? 1 : -1) * markDistance.value, FADE);
      onAnswer(mark);
    },
    [drag, flipped, haptics, markDistance, onAnswer, onTurn],
  );
  const answer = useCallback(
    (mark: KnowledgeMark) => {
      if (answered.current) return;
      if (!reduceMotion && (mark === 'known' || flipped)) {
        flying.value = true;
        const side = mark === 'known' ? 1 : -1;
        offset.value = withTiming(
          side * swipeMarkLayout.offScreen,
          flyFrom(swipeMarkLayout.offScreen, 0, flashcard.flyMs),
        );
      }
      release(mark);
    },
    [flipped, flying, offset, reduceMotion, release],
  );
  useImperativeHandle(ref, () => ({ answer }), [answer]);

  const marking = useMemo(() => ({ release, showToastAfterTurn: () => undefined }), [release]);
  const pan = useSwipeMarksPan({
    concealed: false,
    reduceMotion,
    turnToNextOnUI: noTurn,
    card,
    marking,
    longestFly: flashcard.flyMs,
    springsBack: flipped ? undefined : 'unknown',
  });

  const { most, pointsPerDegree } = flashcard.tilt;
  const place = useAnimatedStyle(() => {
    const tilt = Math.max(-most, Math.min(most, offset.value / pointsPerDegree));
    return { transform: [{ translateX: offset.value }, { rotate: `${String(tilt)}deg` }] };
  });
  useAnimatedReaction(
    () => Math.max(-1, Math.min(1, drag.value / markDistance.value)),
    (now, before) => {
      if (before === null) lean.value = withTiming(0, FADE);
      else if (now !== before) lean.value = now;
    },
  );
  const shown = useSharedValue(reduceMotion && fadesIn ? 0 : 1);
  useEffect(() => {
    shown.value = withTiming(1, FADE);
  }, [shown]);
  const entrance = useAnimatedStyle(() => ({ opacity: shown.value }));

  const known = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, drag.value / markDistance.value)),
  }));
  const unknown = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, -drag.value / markDistance.value)),
  }));

  const actions = useMemo(
    () =>
      flipped
        ? [
            { name: 'known', label: texts.known },
            { name: 'unknown', label: texts.unknown },
          ]
        : [{ name: 'known', label: texts.known }],
    [flipped, texts],
  );
  const onAction = useCallback(
    (name: string) => {
      if (name === 'known' || name === 'unknown') answer(name);
    },
    [answer],
  );
  const top = (useShortRound() ? flashcard.short : flashcard.regular).tagTop;

  return (
    <FeedPageActions actions={actions} onAction={onAction}>
      <GestureDetector gesture={pan}>
        <Animated.View
          testID="flashcards-card"
          onLayout={({ nativeEvent }) => {
            const { width } = nativeEvent.layout;
            if (width > 0) markDistance.value = width * MARK_SHARE;
          }}
          style={[styles.fill, place, entrance]}
        >
          {children}
          <Animated.View pointerEvents="none" style={[styles.known, { top }, known]}>
            <MarkTag mark="known" typeRole="flashcardsTag" drawing={flashcard.tag} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.unknown, { top }, unknown]}>
            <MarkTag mark="unknown" typeRole="flashcardsTag" drawing={flashcard.tag} />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </FeedPageActions>
  );
}

/** The slanted tag of a mark on a card that goes aside: «ЗНАЮ» on the red, «НЕ ЗНАЮ» on the Theme's ink. */
export function MarkTag({
  mark,
  typeRole,
  drawing,
}: {
  mark: KnowledgeMark;
  typeRole: Extract<TypeRole, 'flashcardsTag' | 'flashcardsGuideTag'>;
  drawing: { paddingVertical: number; paddingHorizontal: number; turn: number };
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings } = useEdition();
  const known = mark === 'known';
  const { paddingVertical, paddingHorizontal, turn } = drawing;
  return (
    <Text
      {...roleTextSize(typeRole)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        typeStyle(typeRole, tokens),
        {
          paddingVertical,
          paddingHorizontal,
          backgroundColor: known ? colors.accent : colors.ink,
          color: known ? colors.onAccent : colors.background,
          transform: [{ rotate: `${String(known ? -turn : turn)}deg` }],
        },
      ]}
    >
      {strings.knowledge.swipe.edges[mark]}
    </Text>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  known: { position: 'absolute', left: flashcard.tag.side },
  unknown: { position: 'absolute', right: flashcard.tag.side },
});
