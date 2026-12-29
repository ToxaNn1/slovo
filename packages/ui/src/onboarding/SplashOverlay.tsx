'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import { useEffect, useEffectEvent, useRef } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path, Polygon } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { useEdition } from '../providers/EditionProvider';
import { useMascotShown } from '../decor/MascotShown';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import { Mascot } from '../primitives/Mascot';
import { bezierFn } from '../primitives/timing';
import {
  capitalMarkRoom,
  roleAt,
  space,
  splashMotion,
  typeRoles,
  typeStyle,
  type SplashStop,
  roleTextSize,
} from '../tokens';

export interface SplashOverlayProps {
  /** The app's name, whose letters pop up. */
  wordmark: string;
  /** The Edition's tagline under the wordmark. */
  tagline: string;
  /** Called once the splash is on screen, when the native splash can go. */
  onShown?: () => void;
  /** Called once the cut has played, when the app takes over. */
  onDone: () => void;
}

const {
  frame,
  logo,
  wedge,
  s,
  letters,
  tagline: taglineMotion,
  mascot,
  shout,
  wipe,
} = splashMotion;

/** The point of the cut where the wipe's wedge stands still over the whole screen. */
const wipeCovers = wipe.x[1][0];

const AnimatedPath = Animated.createAnimatedComponent(Path);

type Ease = (x: number) => number;

/** Each track's easing, built once rather than on every render. */
const eases = {
  tagline: bezierFn(taglineMotion.easing),
  logo: bezierFn(logo.easing),
  wedge: bezierFn(wedge.easing),
  s: bezierFn(s.easing),
  letters: bezierFn(letters.easing),
  mascot: bezierFn(mascot.easing),
  shout: bezierFn(shout.easing),
  wipe: bezierFn(wipe.easing),
};

/** A track's value at `t` of the cut, eased segment by segment between its keyframes. */
function track(t: number, stops: readonly SplashStop[], ease: Ease): number {
  'worklet';
  let [at, value] = stops[0] ?? [0, 0];
  if (t <= at) return value;
  for (const [nextAt, nextValue] of stops) {
    if (t <= nextAt) return value + (nextValue - value) * ease((t - at) / (nextAt - at));
    at = nextAt;
    value = nextValue;
  }
  return value;
}

/** How the cut's 390 × 844 frame lands on the screen: scaled to fit, around the middle. */
interface Fit {
  readonly scale: number;
  readonly width: number;
  readonly height: number;
  /** The screen's y of the frame's `y`. */
  readonly y: (y: number) => number;
  /** The screen's x of the frame's `x`. */
  readonly x: (x: number) => number;
}

/**
 * The design's splash cut: on the Theme's background the red wedge
 * unfolds, the S is drawn, the wordmark's letters pop up, the tagline rises,
 * the Mascot jumps in shouting, and a red wedge wipes the screen to the app.
 * It plays once, whole, on every launch.
 * Under Reduce Motion nothing moves: the cut's still frame holds a moment.
 */
export function SplashOverlay({ wordmark, tagline, onShown, onDone }: SplashOverlayProps) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const mascotShown = useMascotShown();
  // Code points, not graphemes: Hermes has no Intl.Segmenter.
  const letterChars = Array.from(wordmark);
  const reduceMotion = useReduceMotionKnown();
  const { width, height } = useWindowDimensions();
  const scale = Math.min(width / frame.width, height / frame.height);
  const fit: Fit = {
    scale,
    width,
    height,
    x: (x) => width / 2 + (x - frame.width / 2) * scale,
    y: (y) => height / 2 + (y - frame.height / 2) * scale,
  };
  const { duration, reduceMotionHold } = splashMotion;
  const shown = useRef(false);
  const progress = useSharedValue(0);

  const done = useEffectEvent(onDone);
  // Starts the cut once the system has answered and gives how long it lasts.
  // A moving cut ends on its own last frame, not on a JS timer beside it, which
  // fires late while the app opens (27.11 pass); the still frame holds on a timer.
  const play = useEffectEvent((still: boolean): number | undefined => {
    if (still) {
      progress.value = splashMotion.still;
      return reduceMotionHold;
    }
    progress.value = withTiming(
      1,
      { duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
      (finished) => {
        'worklet';
        if (finished === true) scheduleOnRN(done);
      },
    );
    return undefined;
  });

  useEffect(() => {
    // The cut waits for the system to say whether it may move, then plays once.
    if (reduceMotion === undefined) return;
    const hold = play(reduceMotion);
    if (hold === undefined) return;
    const timer = setTimeout(() => {
      done();
    }, hold);
    return () => {
      clearTimeout(timer);
    };
  }, [reduceMotion]);

  const taglineEase = eases.tagline;
  const taglineStyle = useAnimatedStyle(() => ({
    opacity: track(progress.value, taglineMotion.opacity, taglineEase),
    transform: [{ translateY: track(progress.value, taglineMotion.rise, taglineEase) * scale }],
  }));
  const taglineSize = typeRoles.splashTagline.size * scale;
  // The ground goes the moment the wipe covers the whole screen, so the wipe's
  // tail uncovers the app already drawn beneath, not an empty ground.
  const groundStyle = useAnimatedStyle(() => ({
    opacity: progress.value < wipeCovers ? 1 : 0,
  }));
  // From that moment the app shows beneath and takes the touches itself: the splash
  // lets them through on the UI thread, since it goes on the JS thread, which is busy
  // at a launch, and a tap on a button the reader sees would die on the splash meanwhile.
  const touchProps = useAnimatedProps(() => ({
    pointerEvents: progress.value < wipeCovers ? ('auto' as const) : ('none' as const),
  }));

  return (
    <Animated.View
      testID="splash"
      animatedProps={touchProps}
      // One element, so VoiceOver reads the wordmark its letters draw, and the tagline after it.
      accessible
      accessibilityLabel={`${wordmark}, ${tagline}`}
      onLayout={() => {
        if (shown.current) return;
        shown.current = true;
        onShown?.();
      }}
      style={[StyleSheet.absoluteFill, styles.clip]}
    >
      <Animated.View
        testID="splash-ground"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }, groundStyle]}
      >
        <Logo progress={progress} fit={fit} />
        <LetterRow chars={letterChars} progress={progress} fit={fit} />
        <Animated.View style={[styles.row, { top: fit.y(taglineMotion.top) }, taglineStyle]}>
          <Text
            {...roleTextSize('splashTagline')}
            {...voice}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[
              typeStyle('splashTagline', tokens),
              roleAt('splashTagline', tokens, taglineSize),
              { color: colors.tagline },
            ]}
          >
            {tagline}
          </Text>
        </Animated.View>
        {mascotShown && <MascotJump progress={progress} fit={fit} />}
      </Animated.View>
      {reduceMotion === false && <Wipe progress={progress} fit={fit} />}
    </Animated.View>
  );
}

/** The mark: the red wedge unfolding from its left edge, and the S drawn over it. */
function Logo({ progress, fit }: { progress: SharedValue<number>; fit: Fit }) {
  const { colors } = useTokens();
  // The S is cream in both Themes: the light Theme's background.
  const cream = useSchemeColors('light').background;
  const size = logo.size * fit.scale;
  // The wedge turns about its left edge, not its middle.
  const shift = ((wedge.originX - 50) / 100) * size;
  const logoEase = eases.logo;
  const wedgeEase = eases.wedge;
  const sEase = eases.s;
  const logoStyle = useAnimatedStyle(() => ({
    opacity: track(progress.value, logo.opacity, logoEase),
    transform: [
      { scale: track(progress.value, logo.scale, logoEase) },
      { rotate: `${String(track(progress.value, logo.turn, logoEase))}deg` },
    ],
  }));
  const wedgeStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shift },
      { scaleX: track(progress.value, wedge.scaleX, wedgeEase) },
      { translateX: -shift },
    ],
  }));
  const sProps = useAnimatedProps(() => ({
    strokeDashoffset: track(progress.value, s.offset, sEase),
  }));
  return (
    <Animated.View
      style={[
        styles.logo,
        {
          left: fit.x(frame.width / 2) - size / 2,
          top: fit.y(logo.top),
          width: size,
          height: size,
        },
        logoStyle,
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, wedgeStyle]}>
        <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
          <Polygon points={wedge.points} fill={colors.accent} />
        </Svg>
      </Animated.View>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        accessible={false}
        style={StyleSheet.absoluteFill}
      >
        <AnimatedPath
          d={s.path}
          fill="none"
          stroke={cream}
          strokeWidth={s.stroke}
          strokeDasharray={s.dash}
          animatedProps={sProps}
        />
      </Svg>
    </Animated.View>
  );
}

/** The wordmark's row, which clips each letter until it pops up into place. */
function LetterRow({
  chars,
  progress,
  fit,
}: {
  chars: readonly string[];
  progress: SharedValue<number>;
  fit: Fit;
}) {
  const tokens = useTokens();
  const drawn = roleAt('splashLetter', tokens, typeRoles.splashLetter.size * fit.scale);
  // The row's clip leaves room for a capital's marks, such as Й's breve.
  const room = capitalMarkRoom('splashLetter', tokens, drawn);
  const pad = letters.pad * fit.scale;
  return (
    <View
      style={[
        styles.row,
        styles.letters,
        { top: fit.y(letters.top) - room, paddingTop: pad + room, paddingBottom: pad },
      ]}
    >
      {chars.map((char, index) => (
        <Letter
          // The wordmark never changes while the splash is up.
          key={index}
          char={char}
          index={index}
          progress={progress}
          fit={fit}
          // iOS draws a capital higher in its line than the board's browser:
          // 105% of the line alone leaves its top showing under the row.
          rise={drawn.lineHeight + room}
        />
      ))}
    </View>
  );
}

/** One letter of the wordmark, popping up from under its row on its own beat. */
function Letter({
  char,
  index,
  progress,
  fit,
  rise,
}: {
  char: string;
  index: number;
  progress: SharedValue<number>;
  fit: Fit;
  rise: number;
}) {
  const tokens = useTokens();
  const { size, letterSpacing } = typeRoles.splashLetter;
  const ease = eases.letters;
  const delay = index * letters.stagger;
  const style = useAnimatedStyle(() => {
    const t = progress.value - delay;
    return {
      opacity: track(t, letters.opacity, ease),
      transform: [{ translateY: track(t, letters.rise, ease) * rise }],
    };
  });
  return (
    <Animated.Text
      {...roleTextSize('splashLetter')}
      accessible={false}
      style={[
        typeStyle('splashLetter', tokens),
        {
          color: tokens.colors.ink,
          ...roleAt('splashLetter', tokens, size * fit.scale),
          letterSpacing: letterSpacing * fit.scale,
        },
        style,
      ]}
    >
      {char}
    </Animated.Text>
  );
}

/** The Mascot jumping in from under the screen, landing with a squash, and its shout lines. */
function MascotJump({ progress, fit }: { progress: SharedValue<number>; fit: Fit }) {
  const { colors } = useTokens();
  const ease = eases.mascot;
  const shoutEase = eases.shout;
  const { scale } = fit;
  const jumpStyle = useAnimatedStyle(() => {
    const t = progress.value;
    return {
      opacity: track(t, mascot.opacity, ease),
      transform: [
        { translateY: track(t, mascot.rise, ease) * scale },
        { rotate: `${String(track(t, mascot.turn, ease))}deg` },
        { scaleX: track(t, mascot.scaleX, ease) },
        { scaleY: track(t, mascot.scaleY, ease) },
      ],
    };
  });
  const shoutStyle = useAnimatedStyle(() => ({
    opacity: track(progress.value, shout.opacity, shoutEase),
    transform: [{ scale: track(progress.value, shout.scale, shoutEase) }],
  }));
  return (
    <Animated.View
      testID="splash-mascot"
      style={[
        styles.mascot,
        {
          left: fit.x(mascot.left),
          bottom: fit.height - fit.y(frame.height - mascot.bottom),
          width: mascot.box * fit.scale,
        },
        jumpStyle,
      ]}
    >
      {/* The board's box holds the figure alone: the Mascot's own padding cancelled. */}
      <View style={styles.figure}>
        <Mascot state="shouts" width={mascot.width * fit.scale} />
      </View>
      <Animated.View
        style={[
          styles.shout,
          { right: shout.right * fit.scale, top: shout.top * fit.scale },
          shoutStyle,
        ]}
      >
        <Svg
          width={shout.width * fit.scale}
          height={shout.height * fit.scale}
          viewBox={`0 0 ${String(shout.width)} ${String(shout.height)}`}
          accessible={false}
        >
          {shout.red.map((points) => (
            <Polygon key={points} points={points} fill={colors.accent} />
          ))}
          <Polygon points={shout.ink} fill={colors.ink} />
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

/** The red wedge that wipes the screen at the end of the cut. */
function Wipe({ progress, fit }: { progress: SharedValue<number>; fit: Fit }) {
  const { colors } = useTokens();
  const ease = eases.wipe;
  const wipeWidth = wipe.width * fit.width;
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: track(progress.value, wipe.x, ease) * wipeWidth },
      { skewX: `${String(wipe.skew)}deg` },
    ],
  }));
  return (
    <Animated.View
      testID="splash-wipe"
      style={[
        styles.wipe,
        {
          top: -wipe.bleed * fit.scale,
          bottom: -wipe.bleed * fit.scale,
          left: wipe.left * fit.width,
          width: wipeWidth,
          backgroundColor: colors.accent,
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  logo: { position: 'absolute' },
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  letters: { overflow: 'hidden' },
  mascot: { position: 'absolute', alignItems: 'center', transformOrigin: 'bottom' },
  figure: { margin: -space[4] },
  shout: { position: 'absolute', transformOrigin: 'left' },
  wipe: { position: 'absolute' },
});
