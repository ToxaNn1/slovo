'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { HalftoneGround } from '../primitives/HalftoneGround';
import { onboardingLayout, wedges } from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { contentStyles, OnboardingStepContent } from './OnboardingStepContent';
import {
  OnboardingStepArt,
  OnboardingStepBody,
  OnboardingStepFooter,
  OnboardingStepSkipRow,
} from './OnboardingStepParts';
import { useOnboardingStepEntrance } from './use-onboarding-step-entrance';
import { useOnboardingStepIntro } from './use-onboarding-step-intro';
import { useOnboardingStepRoom } from './use-onboarding-step-room';

export { LaterButton } from './OnboardingStepLaterButton';

/**
 * One step of the onboarding over the whole screen, as the design draws it:
 * the red halftone top cut by a wedge, with the step's shout word, the
 * on-red Mascot and «Пропустити»; under it the step dots, the step's content
 * and its buttons. The step slides in from the side and its shout word flies
 * in from the left; with Reduce Motion both only fade in where they are.
 * VoiceOver starts a step at its dots, which say its number. A `framed`
 * step's content never scrolls: it takes the whole room under the red top,
 * kept at its shortest, for a card in its fixed frame that scrolls inside
 * itself. An `intro` step (the first Word's) opens on its red top over the
 * whole screen, its dots under it; after its shout word has flown in and
 * held, or at a tap, the red gives way up to a band with «Пропустити» and
 * the content rises after its edge, its framed card in the room the Feed
 * gives a card, the buttons last. With Reduce Motion it opens at once.
 */
export function OnboardingStep({
  step,
  total,
  shout,
  mascot,
  onSkip,
  onExit,
  children,
  footer,
  framed = false,
  intro: introStep = false,
  testID,
}: {
  /** This step's number, from 1. */
  step: number;
  total: number;
  /** The word the step shouts on its red top. */
  shout: string;
  /** The on-red Mascot in the top's corner, when it shows. */
  mascot?: ReactNode;
  /** «Пропустити»: goes on to the next step, or finishes the onboarding on the last one. */
  onSkip: () => void;
  /** «До слів», the quieter exit beside «Пропустити» that finishes the onboarding at once; none when absent. */
  onExit?: (() => void) | undefined;
  children: ReactNode;
  /** The step's buttons, pinned under the content, or scrolled after it when the room is short. */
  footer: ReactNode;
  /** The content takes the room under the red top and never scrolls, for the first Word's card. */
  framed?: boolean;
  /** Opens on the red top over the whole screen, which gives way to the framed content. */
  intro?: boolean;
  testID?: string;
}) {
  const { colors } = useTokens();
  const room = useOnboardingStepRoom({ framed, intro: introStep });
  const { top, bottom, width, hero, cover, inline } = room;
  const entrance = useOnboardingStepEntrance({ step, intro: introStep });
  const intro = useOnboardingStepIntro({
    intro: introStep,
    known: entrance.known,
    travel: cover.travel,
  });

  const body = (
    <OnboardingStepBody
      step={step}
      total={total}
      dots={entrance.dots}
      reveal={introStep ? intro.reveal : undefined}
    >
      {children}
    </OnboardingStepBody>
  );
  const art = (
    <OnboardingStepArt
      at={introStep ? { ...cover, top: cover.artTop } : hero}
      shout={shout}
      mascot={mascot}
      flyIn={entrance.flyIn}
      onShoutHeight={room.setShoutHeight}
    />
  );
  const skipRow = <OnboardingStepSkipRow top={top} onSkip={onSkip} onExit={onExit} />;
  const footerBar = (
    <OnboardingStepFooter
      bottom={bottom}
      short={room.short}
      underCover={intro.underCover}
      buttons={introStep && intro.buttons}
      onHeight={room.setFooterHeight}
    >
      {footer}
    </OnboardingStepFooter>
  );

  if (introStep)
    return (
      <Animated.View
        testID={testID}
        style={[
          styles.step,
          styles.clipped,
          entrance.slide,
          { backgroundColor: colors.background },
        ]}
      >
        {/* The band the red leaves at the top, which the red itself draws. */}
        <View style={{ height: cover.band }} />
        <Animated.View
          testID="onboarding-content"
          {...intro.underCover}
          style={[contentStyles.content, contentStyles.framed, intro.follow]}
        >
          {body}
        </Animated.View>
        {footerBar}
        <Animated.View
          testID="onboarding-hero"
          style={[styles.hero, styles.cover, { height: cover.cover }, intro.coverStyle]}
        >
          <HalftoneGround
            id="onboarding-top"
            width={width}
            height={cover.cover}
            points={cover.points}
          />
          {art}
        </Animated.View>
        {/* A tap anywhere while the red covers the screen opens the step at once. */}
        {!intro.opened && (
          <Pressable
            testID="onboarding-intro"
            accessible={false}
            onPress={intro.giveWayNow}
            style={StyleSheet.absoluteFill}
          />
        )}
        <View style={styles.cover}>{skipRow}</View>
      </Animated.View>
    );

  return (
    <Animated.View
      testID={testID}
      style={[styles.step, entrance.slide, { backgroundColor: colors.background }]}
    >
      <View testID="onboarding-hero" style={[styles.hero, { height: hero.height }]}>
        <HalftoneGround
          id="onboarding-top"
          width={width}
          height={hero.height}
          points={wedges.cut}
        />
        {art}
        {skipRow}
      </View>
      <OnboardingStepContent
        framed={framed}
        inline={inline}
        footerBar={footerBar}
        onHeight={room.setContent}
      >
        {body}
      </OnboardingStepContent>
      {!inline && footerBar}
    </Animated.View>
  );
}

/** The text every step's content shares: the heading block, its title and its text, in the type roles' sizes. */
export const stepStyles = StyleSheet.create({
  heading: { gap: onboardingLayout.gap },
});

const styles = StyleSheet.create({
  step: { flex: 1 },
  // The intro's content waits under the screen's bottom edge.
  clipped: { overflow: 'hidden' },
  hero: { overflow: 'hidden' },
  // The intro's red and «Пропустити» lie over the step.
  cover: { position: 'absolute', left: 0, right: 0, top: 0 },
});
