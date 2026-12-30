'use no memo';
// Reanimated code: the React Compiler skips this module.

import { STRESS_MARK } from '@slovo/core';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { capitalised } from '../entries/capitalised';
import { cssEase, keyframe } from '../entries/swipe-demo';
import { Button, ButtonsInSheet } from '../primitives/Button';
import { Wedge } from '../primitives/Wedge';
import { useTapHold } from '../primitives/useTapHold';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fill, useEdition } from '../providers/EditionProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import {
  flashcardsGuide as guide,
  minTouchTarget,
  motion,
  roleSize,
  roleTextSize,
  space,
  typeStyle,
  wedges,
  withAlpha,
} from '../tokens';
import { FlashcardsAnswers } from './FlashcardsAnswers';
import { MarkTag } from './FlashcardSwipe';
import { ExitButton } from './GameHeader';
import { useShortRound } from './round-short';

const STEPS = ['flip', 'known', 'unknown'] as const;
type Step = (typeof STEPS)[number];

/**
 * The guide over the first Flashcards on the device (board 07 А): three steps,
 * the tap that flips a card, the swipe right and the swipe left. Each plays in
 * a loop on a picture of a card, over a panel with its title, the steps' marks
 * and «Далі», «Почати» on the last; «Пропустити» closes it from any step. The
 * game's ✕ shows dimmed under the scrim and takes no tap. Under Reduce Motion
 * the picture stands at its finished frame. It fills the whole window, the
 * status bar's room included, so it stands outside a safe area view, under a
 * `SafeAreaProvider`.
 */
export function FlashcardsGuide({ onDone }: { onDone: () => void }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const keyColors = useSchemeColors('light');
  const { strings, voice } = useEdition();
  const texts = strings.game.flashcards.guide;
  const insets = useSafeAreaInsets();
  const short = useShortRound();
  const { side } = short ? guide.short : guide.regular;
  const [at, setAt] = useState(0);
  const step = STEPS[at] ?? 'flip';
  const last = at === STEPS.length - 1;
  const stepLabel = fill(texts.stepLabel, { step: String(at + 1), total: String(STEPS.length) });
  const title = texts.steps[step];
  const titleRole = short ? 'flashcardsGuideTitleShort' : 'flashcardsGuideTitle';
  // A fast second tap on «Далі» never skips a step.
  const hold = useTapHold(motion.tapHold.duration, at);
  const next = () => {
    const to = STEPS[at + 1];
    if (to === undefined) {
      onDone();
      return;
    }
    setAt(at + 1);
    // «Далі» keeps VoiceOver's focus, so the new step is said over it.
    const step = fill(texts.stepLabel, { step: String(at + 2), total: String(STEPS.length) });
    AccessibilityInfo.announceForAccessibilityWithOptions(`${step}. ${texts.steps[to]}`, {
      queue: true,
    });
  };
  return (
    <View
      testID="flashcards-guide"
      accessibilityViewIsModal
      onAccessibilityEscape={onDone}
      style={[styles.screen, { backgroundColor: colors.background, paddingTop: insets.top }]}
    >
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.exit, { paddingLeft: side }]}
      >
        <ExitButton onPress={onDone} />
      </View>
      <View style={styles.scrim} />
      <Pressable
        testID="flashcards-guide-skip"
        accessibilityRole="button"
        accessibilityLabel={texts.skip}
        {...voice}
        onPress={onDone}
        style={[styles.skip, { top: insets.top }]}
      >
        <Text
          {...roleTextSize('flashcardsGuideSkip')}
          style={[typeStyle('flashcardsGuideSkip', tokens), { color: keyColors.background }]}
        >
          {texts.skip}
        </Text>
      </Pressable>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.picture, { paddingHorizontal: side }]}
      >
        <Picture key={step} step={step} short={short} />
      </View>
      <View
        style={[
          styles.panel,
          {
            backgroundColor: colors.surface,
            paddingHorizontal: side,
            paddingBottom: insets.bottom + guide.panel.foot,
          },
        ]}
      >
        <View style={styles.head}>
          <View style={styles.title}>
            <WholeWordsText
              testID="flashcards-guide-title"
              {...roleTextSize(titleRole)}
              {...voice}
              accessibilityRole="header"
              text={title}
              typeRole={titleRole}
              falling={undefined}
              style={[typeStyle(titleRole, tokens), { color: colors.ink }]}
            />
          </View>
          <View
            testID="flashcards-guide-step"
            accessible
            accessibilityLabel={stepLabel}
            {...voice}
            style={styles.steps}
          >
            {STEPS.map((name, place) => (
              <View
                key={name}
                style={[
                  styles.step,
                  { backgroundColor: place <= at ? colors.accent : colors.silhouette },
                ]}
              />
            ))}
          </View>
        </View>
        <ButtonsInSheet>
          <Button
            testID="flashcards-guide-next"
            label={last ? texts.start : texts.next}
            onPress={() => {
              hold(next);
            }}
          />
        </ButtonsInSheet>
      </View>
    </View>
  );
}

/** The step's picture: the card with the finger that taps or drags it, over the buttons a swipe leans to. */
function Picture({ step, short }: { step: Step; short: boolean }) {
  const place = useRound(step === 'flip' ? guide.tapMs : guide.swipeMs);
  const { card } = short ? guide.short : guide.regular;
  const lean = useSharedValue(step === 'flip' ? 0 : step === 'known' ? 1 : -1);
  return (
    <>
      <View style={[styles.cardPlace, { paddingTop: card.top }]}>
        <View style={[styles.card, { width: card.width, maxHeight: card.height }]}>
          {step === 'flip' ? (
            <Tapped place={place} short={short} />
          ) : (
            <Swiped place={place} mark={step} short={short} />
          )}
        </View>
      </View>
      {/* The first step keeps the buttons' room, so the card stands still from step to step. */}
      <View style={step === 'flip' && styles.hidden}>
        <FlashcardsAnswers lean={lean} onAnswer={undefined} />
      </View>
    </>
  );
}

/** The place in the picture's round, from 0 to 1 and over again; its finished frame under Reduce Motion. */
function useRound(duration: number): SharedValue<number> {
  const reduceMotion = useReduceMotion();
  const place = useSharedValue<number>(reduceMotion ? guide.still : 0);
  useEffect(() => {
    if (reduceMotion) {
      place.value = guide.still;
      return;
    }
    place.value = 0;
    place.value = withRepeat(
      withTiming(1, { duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never }),
      -1,
    );
    return () => {
      cancelAnimation(place);
    };
  }, [duration, place, reduceMotion]);
  return place;
}

// The board's keyframes (07 А: gFront, gBack, gTap, gRight, gLeft, gStamp).
const frontStops = [0, 0.38, 0.48, 0.96, 1];
const frontScales = [1, 1, 0, 0, 1];
const backStops = [0, 0.48, 0.58, 0.95, 1];
const backScales = [0, 0, 1, 1, 0];
const tapStops = [0, 0.28, 0.34, 0.42, 1];
const tapAway = [1, 0, 0, 0, 0];
const tapScales = [1, 1, guide.finger.pressed, 1, 1];
const asideStops = [0, 0.2, 0.58, 0.82, 1];
const asides = [0, 0, 1, 1, 0];
const tagStops = [0, 0.3, 0.5, 0.85, 1];
const tagShown = [0, 0, 1, 1, 0];

/** The first step: a tap turns the card from its Lemma to its meaning. */
function Tapped({ place, short }: { place: SharedValue<number>; short: boolean }) {
  const { tap } = short ? guide.short : guide.regular;
  const front = useAnimatedStyle(() => ({
    transform: [{ scaleX: keyframe(place.value, frontStops, frontScales, cssEase) }],
  }));
  const back = useAnimatedStyle(() => ({
    transform: [{ scaleX: keyframe(place.value, backStops, backScales, cssEase) }],
  }));
  const finger = useAnimatedStyle(() => {
    const away = keyframe(place.value, tapStops, tapAway, cssEase);
    return {
      transform: [
        { translateX: away * guide.finger.fromX },
        { translateY: away * guide.finger.fromY },
        { scale: keyframe(place.value, tapStops, tapScales, cssEase) },
      ],
    };
  });
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, back]}>
        <Face side="back" />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, front]}>
        <Face side="front" />
      </Animated.View>
      <Animated.View style={[styles.fingerPlace, tap, finger]}>
        <Finger />
      </Animated.View>
    </>
  );
}

/** The other two: the finger drags the card aside, and its tag shows. */
function Swiped({
  place,
  mark,
  short,
}: {
  place: SharedValue<number>;
  mark: 'known' | 'unknown';
  short: boolean;
}) {
  const known = mark === 'known';
  const way = known ? 1 : -1;
  const { swipeBottom } = short ? guide.short : guide.regular;
  const aside = useAnimatedStyle(() => {
    const share = way * keyframe(place.value, asideStops, asides, cssEase);
    return {
      transform: [
        { translateX: share * guide.aside.x },
        { rotate: `${String(share * guide.aside.tilt)}deg` },
      ],
    };
  });
  const tag = useAnimatedStyle(() => ({
    opacity: keyframe(place.value, tagStops, tagShown, cssEase),
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, aside]}>
      <Face side="back" tagged />
      <Animated.View style={[styles.tag, known ? styles.tagKnown : styles.tagUnknown, tag]}>
        <MarkTag mark={mark} typeRole="flashcardsGuideTag" drawing={guide.tag} />
      </Animated.View>
      <View style={[styles.fingerMiddle, { bottom: swipeBottom }]}>
        <Finger />
      </View>
    </Animated.View>
  );
}

function Finger() {
  const { background, ink } = useSchemeColors('light');
  return (
    <View
      style={[
        styles.finger,
        { backgroundColor: withAlpha(background, guide.finger.opacity), borderColor: ink },
      ]}
    />
  );
}

/** A side of the picture's card, with the Edition's example Word. */
function Face({ side, tagged = false }: { side: 'front' | 'back'; tagged?: boolean }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const { lemma, meaning } = strings.game.flashcards.guide.example;
  const front = side === 'front';
  const role = front ? 'flashcardsGuideFront' : 'flashcardsGuideBack';
  const rule = front ? guide.frontRule : guide.backRule;
  return (
    <View
      style={[
        styles.face,
        front && styles.faceFront,
        // The tag takes the card's top, so the Word starts under it.
        tagged && styles.faceTagged,
        {
          backgroundColor: colors.surface,
          borderColor: colors.ink,
          boxShadow: [
            {
              offsetX: guide.card.shadow,
              offsetY: guide.card.shadow,
              blurRadius: 0,
              color: colors.accent,
            },
          ],
        },
      ]}
    >
      <View style={styles.lemma}>
        <WholeWordsText
          {...roleTextSize(role)}
          text={capitalised(lemma, voice.accessibilityLanguage)}
          size={roleSize(role)}
          typeRole={role}
          testID={`flashcards-guide-${side}`}
          falling={undefined}
          lines={1}
          stressed={{ mark: STRESS_MARK, style: { color: colors.accent } }}
          style={[typeStyle(role, tokens), front && styles.centred, { color: colors.ink }]}
        />
      </View>
      <Wedge points={wedges.slant} color={colors.accent} width={rule.width} height={rule.height} />
      {!front && (
        <Text
          {...roleTextSize('flashcardsGuideMeaning')}
          style={[typeStyle('flashcardsGuideMeaning', tokens), { color: colors.ink }]}
        >
          {meaning}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: StyleSheet.absoluteFill,
  exit: { alignSelf: 'flex-start' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: guide.scrim },
  // Over the scrim, level with the ✕ under it.
  skip: {
    position: 'absolute',
    right: space[2],
    minHeight: minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: space[3],
  },
  picture: { flex: 1, paddingBottom: guide.gap + space[1] },
  cardPlace: { flex: 1, alignItems: 'center', paddingBottom: space[5] },
  card: { flex: 1 },
  hidden: { opacity: 0 },
  face: {
    flex: 1,
    borderWidth: guide.card.outline,
    borderRadius: guide.card.radius,
    padding: guide.card.padding,
    gap: guide.gap,
  },
  faceFront: { alignItems: 'center', justifyContent: 'center' },
  faceTagged: { paddingTop: guide.card.sideTop },
  // The full width: a view that hugs the Lemma narrows as it shrinks, and shrinks it again.
  lemma: { alignSelf: 'stretch' },
  centred: { textAlign: 'center' },
  tag: { position: 'absolute', top: guide.tag.top },
  tagKnown: { left: guide.tag.side },
  tagUnknown: { right: guide.tag.side },
  fingerPlace: { position: 'absolute' },
  fingerMiddle: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  finger: {
    width: guide.finger.side,
    height: guide.finger.side,
    borderRadius: guide.finger.side / 2,
    borderWidth: guide.finger.ring,
  },
  panel: {
    borderTopLeftRadius: guide.panel.radius,
    borderTopRightRadius: guide.panel.radius,
    paddingTop: guide.panel.top,
    gap: guide.panel.gap,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: guide.panel.headGap,
    minHeight: minTouchTarget,
  },
  title: { flex: 1 },
  steps: { flexDirection: 'row', gap: guide.step.gap },
  step: {
    width: guide.step.width,
    height: guide.step.height,
    transform: [{ skewX: guide.step.skew }],
  },
});
