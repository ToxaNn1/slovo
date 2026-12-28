import { useState } from 'react';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';

import { capitalMarkRoom, minTouchTarget, onboardingLayout, roleSize } from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { introBand, onboardingHero } from './OnboardingStepLayout';

/**
 * The room a step's parts take on the screen: the red top's height and its
 * art, the intro's cover, and whether the buttons scroll under the content.
 * It measures the content, the buttons and the shout word as they are laid out;
 * `measured` says the red top's height counts them all, not a guess before.
 */
export function useOnboardingStepRoom({ framed, intro }: { framed: boolean; intro: boolean }) {
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useSafeAreaFrame();
  // The content's and the buttons' own heights, once laid out: a taller content gets a shorter red top.
  const [contentLaid, setContent] = useState<number>();
  const [footerLaid, setFooterHeight] = useState<number>();
  const content = contentLaid ?? 0;
  const footerHeight = footerLaid ?? 0;
  // A framed step's content takes whatever room there is, so only its buttons count.
  const measured = footerLaid !== undefined && (framed || contentLaid !== undefined);
  // How far the shout word is shrunk to fit across the top, from its height as drawn (a word
  // that wraps counts as unshrunk): the marks over its capitals rise above it in proportion.
  const shoutSize = roleSize('stepShout');
  const [shoutHeight, setShoutHeight] = useState(shoutSize.lineHeight);
  const shoutRatio = Math.min(1, shoutHeight / shoutSize.lineHeight);
  const shoutRoom = capitalMarkRoom('stepShout', useTokens(), {
    fontSize: shoutSize.fontSize * shoutRatio,
    lineHeight: shoutSize.lineHeight * shoutRatio,
  });
  // A short window (iPhone SE) lets the red top get shorter still and packs the buttons closer.
  const short = height < onboardingLayout.short.below;
  const minHeroHeight = short
    ? onboardingLayout.short.minHeroHeight
    : onboardingLayout.minHeroHeight;
  // The buttons go into the scroll under the question when, pinned, they leave the dots and the
  // question less than their least room under the shortest red top (a small phone at the largest
  // text sizes). Their height is the same either way, so the choice never flips back and forth.
  const inline =
    !framed &&
    !intro &&
    height - bottom - minHeroHeight - footerHeight < onboardingLayout.minContentRoom;
  const hero = onboardingHero({
    width,
    height,
    bottom,
    skipBottom: top + minTouchTarget,
    shoutRoom,
    // A framed step's content takes whatever room there is: the red top stays its shortest.
    content: framed ? Number.POSITIVE_INFINITY : content,
    // Inline, the buttons are part of the scrolled content's height.
    footer: inline ? 0 : footerHeight,
    minHeight: minHeroHeight,
  });
  // The intro: its red band.
  const band = introBand({ top });
  return {
    top,
    bottom,
    width,
    hero,
    band,
    inline,
    short,
    measured,
    skipBottom: top + minTouchTarget,
    shoutRoom,
    shoutHeight,
    setContent,
    setFooterHeight,
    setShoutHeight,
  };
}
