'use no memo';
// Reanimated code: the React Compiler skips this module.

import { type CurrentGame, withoutStress } from '@slovo/core';
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTapHold } from '../primitives/useTapHold';
import { Wedge } from '../primitives/Wedge';
import { bezier, REDUCED_FADE } from '../primitives/timing';
import { fill, useEdition } from '../providers/EditionProvider';
import { InvertedTokens, useTokens } from '../providers/TokensProvider';
import { systemSchedule } from '../providers/system-schedule';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import {
  motion,
  roundBanner,
  roundShort,
  space,
  typeStyle,
  wedges,
  roleTextSize,
  type Wedge as WedgePoints,
} from '../tokens';
import { NextButton, VerdictTitle } from './AnswerCard';
import { useShortRound } from './round-short';

/** What the answer banner shows: the Core's answered state. */
export type AnsweredRound = Extract<CurrentGame, { status: 'answered' }>['answered'];

/** The largest share of the screen's height the banner takes; a longer answer scrolls inside it. */
const BANNER_SHARE = 0.5;

/** How deep the banner's slant drops at its left edge, whatever its height. */
const SLANT_DEPTH = roundBanner.slant;

/**
 * The banner's slab at `height`: the slant keeps its depth, so a tall banner at the
 * largest text sizes never slants over its verdict (app pass 07.12, A-17).
 */
const slanted = (height: number): WedgePoints =>
  height > 0
    ? wedges.answerBanner.map(([x, y]) =>
        y === 0 || y === 1 ? [x, y] : [x, Math.min(y, SLANT_DEPTH / height)],
      )
    : wedges.answerBanner;

/** The banner on its way down, once its Round has moved on. */
const SINK = {
  duration: motion.sinkBanner.duration,
  easing: bezier(motion.sinkBanner.easing),
  reduceMotion: ReduceMotion.Never,
};

/** How long the banner waits at most for VoiceOver to finish reading it, in milliseconds. */
const ANNOUNCEMENT_LIMIT = 5000;

/**
 * The slanted banner after a wrong answer (D1 of spec #1880): it slides
 * in from the bottom, the whole width, on the ink with the right answer,
 * under «ЖИТТЯ ВСЕ» when it took the last Life. That the answer was wrong
 * only VoiceOver says: the Round's own marks show it (owner 27.12).
 * A right answer shows no banner: the Round's own red mark says it, and only
 * VoiceOver reads the praise (owner 26.12).
 * The Game moves on by itself after its delay, or, when the Core gives none
 * (a wrong answer with no time limit), on the banner's «Далі →»,
 * which `onNext` names. A tap anywhere below the header while it shows moves
 * the Game on at once, by `onTap`. With «Менше руху» it shows without
 * sliding. With VoiceOver on it is announced, and `onWaitFor` gets the
 * announcement, so the Game holds the Round until VoiceOver has read it; the
 * screen then takes no tap, so VoiceOver's own taps never move the Game on.
 * A long right answer the options show too stays out of the banner, so it
 * covers none of them (owner 24.12); VoiceOver still reads it. With nothing
 * left to show, neither a head nor «Далі →», no banner shows.
 * Once the Game has moved on (`leaving`), it slides back down over the next
 * Round, which already takes the taps and which VoiceOver already reads, and
 * `onGone` takes it out (owner 27.12); with «Менше руху» it only fades.
 */
export function AnswerBanner({
  answered,
  answerInOptions,
  praise,
  onWaitFor,
  onNext,
  onTap,
  onHeight,
  leaving,
  onGone,
}: {
  answered: AnsweredRound;
  /** Whether the Round's options show the right answer over the banner. */
  answerInOptions: boolean;
  /** Hands the screen the banner's height, so the Round can rise clear of it. */
  onHeight?: ((height: number) => void) | undefined;
  /** Which praise VoiceOver reads for a right answer: the praises go in turn, one per right answer. */
  praise: number;
  /** Hands the Game what it waits for besides the banner's delay: VoiceOver reading the banner. */
  onWaitFor: (done: Promise<unknown>) => void;
  /** «Далі →» on the banner, for a Round that waits for it; left out, the Game moves on by itself. */
  onNext?: (() => void) | undefined;
  /** A tap anywhere below the header while the banner shows: the Game moves on at once. */
  onTap: () => void;
  /** Whether the Game has moved on from its Round. */
  leaving: boolean;
  /** Runs once it has slid away. */
  onGone: () => void;
}) {
  const { strings } = useEdition();
  const texts = strings.game.round.banner;
  /** What VoiceOver says of the answer. */
  const verdict =
    answered.kind === 'right'
      ? (texts.right[praise % texts.right.length] ?? '')
      : answered.lastLife
        ? texts.lastLife
        : texts.wrong;
  // A right answer has its praise alone: no XP line under it (owner 02.12).
  const line =
    answered.kind === 'right' ? undefined : fill(texts.answer, { answer: answered.answer });
  const announcement = line === undefined ? verdict : `${verdict} ${line}`;
  /** The banner's head: a wrong answer has none but for the last Life (owner 27.12). */
  const head = answered.kind === 'wrong' && answered.lastLife ? texts.lastLife : undefined;
  const lineShown = repeatsAnswer(answered, answerInOptions);

  // The banner announces itself once, as it shows; the screen keys it by its Round.
  const [shown] = useState(() => ({ announcement, onWaitFor }));
  useEffect(() => {
    // A check that fails counts as no screen reader, so the Round still moves on.
    shown.onWaitFor(
      AccessibilityInfo.isScreenReaderEnabled()
        .catch(() => false)
        .then((on) => (on ? announced(shown.announcement) : undefined)),
    );
  }, [shown]);

  const tappable = useTapAnywhere();
  // «Далі →» stands where the Round's last option stood: a fast second tap on that option
  // never takes it, nor the tap anywhere, while the banner slides in (app pass 06.12).
  const hold = useTapHold(motion.toast.duration, true, true);
  const tap = () => {
    hold(onTap);
  };

  // Unknown until the system answers: a slide started before then would show in part.
  const reduceMotion = useReduceMotionKnown();
  const { height } = useWindowDimensions();
  // Out of sight until measured; then the slide starts from the banner's own height, so the
  // toast's overshoot stays inside the slab's bleed under the screen's foot.
  const rise = useSharedValue(reduceMotion === true ? 0 : height);
  const [size, setSize] = useState<{ width: number; height: number } | undefined>(undefined);
  // The slide starts once the banner is measured, so its slab rises with its text (27.11 pass),
  // from the height it first measured: a later layout starts no slide again.
  const [measured, setMeasured] = useState<number>();
  useEffect(() => {
    if (reduceMotion === undefined) return;
    if (reduceMotion) {
      rise.value = 0;
      return;
    }
    if (measured === undefined) return;
    rise.value = measured;
    rise.value = withTiming(0, {
      duration: motion.toast.duration,
      easing: bezier(motion.toast.easing),
      reduceMotion: ReduceMotion.Never,
    });
  }, [reduceMotion, rise, measured]);
  /** 1 while it shows, 0 once it has faded away under Reduce Motion. */
  const staying = useSharedValue(1);
  const slide = useAnimatedStyle(() => ({
    opacity: staying.value,
    transform: [{ translateY: rise.value }],
  }));

  const empty = !bannerSeen({ answered, answerInOptions, onNext: onNext !== undefined });
  /** Starts it on its way out and says how long that takes. */
  const leave = useEffectEvent(() => {
    // An empty banner never showed, and one not yet laid out never came in.
    if (empty || size === undefined) return 0;
    if (reduceMotion === true) {
      staying.value = withTiming(0, REDUCED_FADE);
      return REDUCED_FADE.duration;
    }
    rise.value = withTiming(size.height, SINK);
    return SINK.duration;
  });
  const gone = useEffectEvent(onGone);
  useEffect(() => {
    if (!leaving) return;
    return systemSchedule(() => {
      gone();
    }, leave());
  }, [leaving]);

  const insets = useSafeAreaInsets();
  const short = useShortRound();
  const { colors } = useTokens();
  const banner = empty ? null : (
    <Animated.View
      testID="game-answer-banner"
      pointerEvents={leaving || onNext === undefined ? 'none' : 'box-none'}
      accessibilityElementsHidden={leaving}
      importantForAccessibility={leaving ? 'no-hide-descendants' : 'auto'}
      // The slab is drawn at the banner's measured size: an SVG sized in percents comes out short on a phone.
      onLayout={(event) => {
        const { width, height: bannerHeight } = event.nativeEvent.layout;
        setSize({ width, height: bannerHeight });
        setMeasured((first) => first ?? bannerHeight);
        // The room it leaves is the next Round's by now.
        if (!leaving) onHeight?.(bannerHeight);
      }}
      style={[
        styles.banner,
        // At most half the screen, so the Round keeps room for its options over it (app pass 07.12, № 10).
        { paddingBottom: bannerFoot(insets.bottom, short), maxHeight: height * BANNER_SHARE },
        slide,
      ]}
    >
      {size === undefined ? null : (
        <Wedge
          points={slanted(size.height + roundBanner.bleed)}
          color={colors.ink}
          width={size.width}
          height={size.height + roundBanner.bleed}
          style={styles.slab}
        />
      )}
      <InvertedTokens>
        {/* «Далі →» stands beside the verdict and the answer, so the banner stays low (owner 08.12). */}
        <View style={styles.body}>
          <View style={styles.text}>
            {head === undefined ? null : (
              <VerdictTitle testID="game-answer-banner-title" typeRole="roundVerdict" text={head} />
            )}
            {line === undefined || !lineShown ? null : (
              // A right answer too long for the banner scrolls inside it.
              <ScrollView
                testID="game-answer-banner-line-scroll"
                style={styles.lineScroll}
                showsVerticalScrollIndicator={false}
                bounces={false}
              >
                {/* A touch on the answer is the scroll's, not the tap anywhere that moves the Game on. */}
                <View onStartShouldSetResponder={() => true}>
                  <BannerLine text={line} spoken={head === undefined ? announcement : line} />
                </View>
              </ScrollView>
            )}
          </View>
          {onNext === undefined ? null : (
            <NextButton
              label={strings.game.round.answerCard.next}
              right={false}
              size="medium"
              style={styles.next}
              onPress={() => {
                hold(onNext);
              }}
            />
          )}
        </View>
      </InvertedTokens>
    </Animated.View>
  );
  if (!tappable) return banner;
  return (
    // The whole screen moves the Game on; «Далі →» on the banner presses as its own button.
    <Pressable
      testID="game-answer-banner-tap"
      accessible={false}
      pointerEvents={leaving ? 'none' : 'auto'}
      style={StyleSheet.absoluteFill}
      onPress={tap}
    >
      {banner}
    </Pressable>
  );
}

/** Whether the banner says the right answer: not a long one the options show too (owner 24.12). */
const repeatsAnswer = (answered: AnsweredRound, answerInOptions: boolean): boolean =>
  answered.kind === 'wrong' &&
  !(answerInOptions && Array.from(withoutStress(answered.answer)).length > roundBanner.answerMost);

/**
 * Whether the answer has a banner to see, so the Round makes room for one: a right answer has
 * none, nor has a wrong one with nothing left to say or to press (owner 27.12).
 */
export const bannerSeen = ({
  answered,
  answerInOptions,
  onNext,
}: {
  answered: AnsweredRound;
  answerInOptions: boolean;
  onNext: boolean;
}): boolean =>
  answered.kind === 'wrong' &&
  (answered.lastLife || onNext || repeatsAnswer(answered, answerInOptions));

/** The banner's foot: the room under its button, clear of the home indicator. */
export const bannerFoot = (bottomInset: number, short: boolean): number =>
  Math.max(bottomInset, short ? roundShort.bannerBottom : space[8]);

/** A height the banner's room takes with the banner's slide, at once with Reduce Motion. */
const slidTo = (height: number, reduceMotion: boolean | undefined): number =>
  reduceMotion === false
    ? withTiming(height, {
        duration: motion.toast.duration,
        easing: bezier(motion.toast.easing),
        reduceMotion: ReduceMotion.Never,
      })
    : height;

/**
 * The room the answer banner takes at the foot of the Round (owner 06.12: «МИМО»
 * covered the options): it grows with the banner's slide, so the options rise
 * clear of it, at once with Reduce Motion. It stands at its height from its first frame, so the
 * options never drift up at a Game's start.
 */
export function BannerRoom({ height }: { height: number }) {
  const reduceMotion = useReduceMotionKnown();
  const room = useSharedValue(height);
  useEffect(() => {
    room.value = slidTo(height, reduceMotion);
  }, [height, reduceMotion, room]);
  const grown = useAnimatedStyle(() => ({ height: room.value }));
  return <Animated.View testID="game-banner-room" style={grown} />;
}

/** How much sooner the banner's room gives way than the question over it: all of it goes first. */
const ROOM_SHRINK = 1_000_000;

/**
 * The banner's room in a Round that fits the screen, new with each Round: until the answer it gives
 * a question too long for its own room as much as that needs, so a long Definition reads whole
 * (owner 24.12, iPhone SE); once the banner shows, it takes back no more than that banner needs,
 * so a question the banner leaves alone stays as it was (27.12).
 */
export function GivingBannerRoom({
  height,
  shown,
  needed,
}: {
  height: number;
  shown: boolean;
  /** The room the banner shown takes; 0 before it is measured. */
  needed: number;
}) {
  const reduceMotion = useReduceMotionKnown();
  const room = useSharedValue(height);
  const held = useSharedValue(0);
  // The height left to the room, where the slide starts, and whether it has started.
  const left = useRef(0);
  const taken = useRef(false);
  const givenAt = useRef(0);
  useEffect(() => {
    room.value = slidTo(height, reduceMotion);
    if (!shown) return;
    if (!taken.current) {
      givenAt.current = left.current;
      held.value = left.current;
    }
    taken.current = true;
    held.value = slidTo(Math.max(givenAt.current, needed), reduceMotion);
  }, [height, shown, needed, reduceMotion, room, held]);
  const grown = useAnimatedStyle(() => ({ height: room.value, minHeight: held.value }));
  return (
    <Animated.View
      testID="game-banner-room"
      onLayout={({ nativeEvent }) => {
        left.current = nativeEvent.layout.height;
      }}
      style={[styles.givingRoom, grown]}
    />
  );
}

/**
 * The Round's label over its question, and where its foot is in the Round. It
 * fades away while the Round rises past it over the banner, so the scroll's
 * top never cuts it, and is back at once in the next Round.
 */
export function RoundLabel({
  gone,
  onFoot,
  children,
}: {
  gone: boolean;
  onFoot: (foot: number) => void;
  children: ReactNode;
}) {
  const reduceMotion = useReduceMotionKnown();
  const shown = useSharedValue(1);
  useEffect(() => {
    shown.value =
      gone && reduceMotion === false
        ? withTiming(0, { duration: motion.toast.duration, reduceMotion: ReduceMotion.Never })
        : gone
          ? 0
          : 1;
  }, [gone, reduceMotion, shown]);
  const faded = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <Animated.View
      testID="game-round-label"
      style={faded}
      onLayout={({ nativeEvent: { layout } }) => {
        onFoot(layout.y + layout.height);
      }}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Whether a tap anywhere moves the Game on: only with no screen reader on,
 * and not before the system has said so.
 */
function useTapAnywhere(): boolean {
  const [tappable, setTappable] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled().then(
      (on) => {
        if (active) setTappable(!on);
      },
      () => {
        if (active) setTappable(true);
      },
    );
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', (on) => {
      setTappable(!on);
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return tappable;
}

/** The banner's line: the right answer; with no head over it, VoiceOver reads the verdict before it. */
function BannerLine({ text, spoken }: { text: string; spoken: string }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Text
      {...roleTextSize('roundBannerLine')}
      testID="game-answer-banner-line"
      accessibilityLabel={spoken}
      {...voice}
      style={[typeStyle('roundBannerLine', tokens), { color: tokens.colors.ink }]}
    >
      {text}
    </Text>
  );
}

/**
 * Has VoiceOver read `text` after what it is reading, and settles once it has
 * finished reading `text`, not another announcement, or at the latest after
 * `ANNOUNCEMENT_LIMIT`. Only iOS tells when an announcement has finished;
 * elsewhere it settles at once.
 */
function announced(text: string): Promise<void> {
  if (Platform.OS !== 'ios') {
    AccessibilityInfo.announceForAccessibility(text);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const finished = AccessibilityInfo.addEventListener(
      'announcementFinished',
      ({ announcement }) => {
        if (announcement === text) done();
      },
    );
    const limit = setTimeout(done, ANNOUNCEMENT_LIMIT);
    function done() {
      finished.remove();
      clearTimeout(limit);
      resolve();
    }
    AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
  });
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: roundBanner.top,
    paddingHorizontal: space[6],
  },
  slab: { position: 'absolute', top: 0, left: 0 },
  givingRoom: { flexShrink: ROOM_SHRINK },
  body: { flexDirection: 'row', flexShrink: 1, gap: roundBanner.buttonGap },
  text: { flex: 1, justifyContent: 'center', gap: roundBanner.gap },
  next: { alignSelf: 'center' },
  lineScroll: { flexGrow: 0, flexShrink: 1 },
});
