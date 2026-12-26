'use no memo';
// Reanimated code: the React Compiler skips this module.

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { HalftoneGround } from '../primitives/HalftoneGround';
import { onboardingLayout } from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { OnboardingHeroGround, useOnboardingHeroHeight } from './OnboardingHero';
import { artPlaceOn } from './OnboardingStepLayout';
import { contentStyles, OnboardingStepContent } from './OnboardingStepContent';
import {
  OnboardingStepArt,
  OnboardingStepBody,
  OnboardingStepFooter,
  OnboardingStepSkipRow,
} from './OnboardingStepParts';
import { useOnboardingStepEntrance } from './use-onboarding-step-entrance';
import { useOnboardingStepRoom } from './use-onboarding-step-room';

export { LaterButton } from './OnboardingStepLaterButton';

/**
 * One step of the onboarding over the whole screen, as the design draws it:
 * the red halftone top cut by a wedge, with the step's shout word, the
 * on-red Mascot and «Пропустити»; under it the step dots, the step's content
 * and its buttons. On a ground that stands from the first frame, the step's
 * Mascot and content slide in from the side and its shout word flies in from the left over a
 * red top that stands still; with Reduce Motion both only fade in where they are. The red top
 * goes from the step before's height to its own in 400 ms, its art with it, and to each later
 * height of the step the same way (`OnboardingSteps` holds the height between steps); while
 * `waiting` for its content it keeps the height it came with.
 * VoiceOver starts a step at its dots, which say its number. A `framed`
 * step's content never scrolls: it takes the whole room under the red top,
 * kept at its shortest, for a card in its fixed frame that scrolls inside
 * itself. An `intro` step (the first Word's) opens at once under a red band
 * with «Пропустити», no art, its framed card in the room the Feed gives a
 * card: the red over the whole screen that gave way to it jerked (owner, 15.12).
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
  waiting = false,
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
  /** Its content is still on the way: the red top keeps the height it came with. */
  waiting?: boolean | undefined;
  testID?: string;
}) {
  const { colors } = useTokens();
  const room = useOnboardingStepRoom({ framed, intro: introStep });
  const { top, bottom, width, hero, band, inline } = room;
  const entrance = useOnboardingStepEntrance({ step, intro: introStep });
  // The intro's band is the height the step after it starts from.
  const drawn = useOnboardingHeroHeight({
    target: introStep ? band.height : hero.height,
    ready: introStep || (room.measured && !waiting),
  });
  const { skipBottom, shoutRoom } = room;
  const heroStyle = useAnimatedStyle(() => ({ height: drawn.height.value }));
  const artStyle = useAnimatedStyle(() => {
    const { scale, artWidth } = artPlaceOn(drawn.height.value, { width, skipBottom, shoutRoom });
    return { width: artWidth, transform: [{ scale }] };
  });
  const shoutStyle = useAnimatedStyle(() => ({
    top: artPlaceOn(drawn.height.value, { width, skipBottom, shoutRoom }).shoutTop,
  }));

  const body = (
    <OnboardingStepBody step={step} total={total} dots={entrance.dots} reveal={undefined}>
      {children}
    </OnboardingStepBody>
  );
  const art = (
    <OnboardingStepArt
      at={hero}
      shout={shout}
      mascot={mascot}
      flyIn={entrance.flyIn}
      mascotSlide={entrance.slide}
      place={{ art: artStyle, shout: shoutStyle }}
      onShoutHeight={room.setShoutHeight}
    />
  );
  const skipRow = <OnboardingStepSkipRow top={top} onSkip={onSkip} onExit={onExit} />;
  const footerBar = (
    <OnboardingStepFooter
      bottom={bottom}
      short={room.short}
      underCover={{}}
      buttons={false}
      onHeight={room.setFooterHeight}
    >
      {footer}
    </OnboardingStepFooter>
  );

  if (introStep)
    return (
      <Animated.View
        testID={testID}
        style={[styles.step, entrance.slide, { backgroundColor: colors.background }]}
      >
        {/* The room of the red band, which lies over the step. */}
        <View style={{ height: band.height }} />
        <View testID="onboarding-content" style={[contentStyles.content, contentStyles.framed]}>
          {body}
        </View>
        {footerBar}
        <View testID="onboarding-hero" style={[styles.hero, styles.cover, { height: band.height }]}>
          <HalftoneGround
            id="onboarding-top"
            width={width}
            height={band.height}
            points={band.points}
          />
        </View>
        <View style={styles.cover}>{skipRow}</View>
      </Animated.View>
    );

  return (
    // The ground and the red top stand opaque from the first frame and only what is on them
    // slides in: a step coming in from clear let the Feed behind blink through (owner, 15.12).
    <View testID={testID} style={[styles.step, { backgroundColor: colors.background }]}>
      {/* The very first step shows its red top once measured, at its own height. */}
      <Animated.View
        testID="onboarding-hero"
        style={[styles.hero, heroStyle, !drawn.shown && styles.unseen]}
      >
        <OnboardingHeroGround width={width} height={drawn.height} />
        {/* Out of the sliding layer: the shout word flies in over a red top that stands still. */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {art}
        </View>
        {skipRow}
      </Animated.View>
      <Animated.View
        testID={testID === undefined ? undefined : `${testID}-sliding`}
        style={[styles.step, entrance.slide]}
      >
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
    </View>
  );
}

/** The text every step's content shares: the heading block, its title and its text, in the type roles' sizes. */
export const stepStyles = StyleSheet.create({
  heading: { gap: onboardingLayout.gap },
});

const styles = StyleSheet.create({
  step: { flex: 1 },
  hero: { overflow: 'hidden' },
  // The intro's red band and «Пропустити» lie over the step.
  cover: { position: 'absolute', left: 0, right: 0, top: 0 },
  unseen: { opacity: 0 },
});
