'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  ScrollView,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
  type ComposedGesture,
  type PanGestureConfig,
  type TapGestureConfig,
} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  type AnimatedStyle,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { motion, scrim, sheetLayout, space, type Wedge as WedgePoints } from '../tokens';
import { InvertedTokens, SchemeTokens, useTokens } from '../providers/TokensProvider';
import { useRouteOnScreen } from '../providers/RouteProvider';
import { useReduceMotion } from '../providers/useReduceMotion';
import { ButtonsInSheet } from './Button';
import { bezier, REDUCED_FADE } from './timing';
import { Wedge } from './Wedge';

/** The slant over the sheet's top: the left edge lower than the right. */
const SLANT: WedgePoints = [
  [0, 1],
  [1, 0],
  [1, 1],
];

/** `ReduceMotion.Never` on every timing: under Reduce Motion the sheet fades instead, and the system setting would skip the fade too. */
const never = { reduceMotion: ReduceMotion.Never };
/** The design's `slSheet`: up in 450 ms, a little past its place, then back. */
const SLIDE_IN = { duration: motion.sheet.duration, easing: bezier(motion.sheet.easing), ...never };
/**
 * When what an open sheet shows changes, as on «Теми виправлень» › «← Типи», its
 * top eases to the new height rather than jumping in a frame (owner, 30.11).
 */
const RESIZE = { duration: motion.sheet.resize, easing: bezier(motion.sheet.easing), ...never };
/** Leaving is quicker than arriving. */
const SLIDE_OUT = { duration: 220, easing: Easing.in(Easing.quad), ...never };

/**
 * What follows a drag: a critically damped spring that settles in about
 * 300 ms, so the sheet neither bounces nor stops dead. It takes
 * the release velocity.
 */
const DRAG_SPRING = {
  dampingRatio: 1,
  duration: 300,
  overshootClamping: true,
  reduceMotion: ReduceMotion.Never,
};

/** The colour role a sheet is drawn on. */
export type SheetTone = 'surface' | 'ink' | 'accent';

/**
 * A bottom sheet of the design over a scrim: a top edge that slants up to the
 * right, and a slide up that rises a little past its place (with Reduce Motion
 * a fade). A tap on the scrim or its top strip, a downward drag or flick on that strip or
 * on a `SheetScrollView` body at its top, and VoiceOver's escape gesture ask `onClose`; the sheet leaves when `visible`
 * turns false. Without `onClose` only its content closes it: its top takes no
 * drag, and no scrim dims the screen, which takes no taps meanwhile. The sheet
 * is drawn in its `tone`: the Theme's `surface`, its `ink` with the content in
 * the other colour scheme, or its `accent` with the content in the light one,
 * as the design draws ink on red. It belongs to the route it opened on
 * (`RouteProvider`): when another route comes on screen it asks `onClose`, and
 * without `onClose` it leaves until its route is back. The
 * `onDismissed` runs once the sheet has slid away and its Modal is off the
 * screen (on iOS once the Modal says so), for what must wait until no modal is
 * on screen: another modal asked for earlier is not presented, or is dismissed
 * with it. The
 * content is mounted only while the sheet is open, so its state starts fresh
 * each time. It rises above the keyboard and grows no taller than the screen
 * allows, so a long content should scroll.
 */
export function BottomSheet({
  visible,
  onClose,
  onDismissed,
  children,
  testID,
  tone = 'surface',
}: {
  visible: boolean;
  onClose?: () => void;
  onDismissed?: (() => void) | undefined;
  children: ReactNode;
  testID?: string | undefined;
  tone?: SheetTone;
}) {
  const route = useRouteOnScreen();
  /** The route the sheet opened on, while it is open. */
  const [openedOn, setOpenedOn] = useState<{ route: string | undefined }>();
  if (visible && openedOn === undefined) setOpenedOn({ route });
  if (!visible && openedOn !== undefined) setOpenedOn(undefined);
  const away = visible && openedOn !== undefined && openedOn.route !== route;
  const shown = visible && !away;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (away) onCloseRef.current?.();
  }, [away]);
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  /**
   * Whether the Modal is on screen: `'leaving'` once the sheet has slid away
   * while iOS still takes its Modal off the screen.
   */
  const [mounted, setMounted] = useState<boolean | 'leaving'>(shown);
  /** 0 while away, 1 while open. */
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const height = useSharedValue(windowHeight);
  /** How far the panel still sits from where its new height puts it, easing to 0. */
  const resize = useSharedValue(0);
  const { colors } = useTokens();
  const wasVisible = useRef(false);
  /** The velocity a drag that closed the sheet let go at, until the sheet leaves. */
  const flick = useRef<number | undefined>(undefined);
  // Read through a ref, so a new callback each render does not restart the slide.
  const onDismissedRef = useRef(onDismissed);
  onDismissedRef.current = onDismissed;
  const dismissed = () => {
    onDismissedRef.current?.();
  };

  /** Whether the panel of this mount has laid out, so its height is known. */
  const laidOut = useRef(false);
  /** Whether an open waits for the panel's first layout to start its slide. */
  const slidePending = useRef(false);
  const slideIn = useCallback(() => {
    progress.value = reduceMotion
      ? withTiming(1, REDUCED_FADE)
      : withSequence(
          withTiming(1 + motion.sheet.overshoot.distance / height.value, {
            ...SLIDE_IN,
            duration: SLIDE_IN.duration * motion.sheet.overshoot.share,
          }),
          withTiming(1, {
            ...SLIDE_IN,
            duration: SLIDE_IN.duration * (1 - motion.sheet.overshoot.share),
          }),
        );
  }, [progress, height, reduceMotion]);
  /** The sheet has slid away: its Modal leaves, and `onDismissed` runs once it is gone. */
  const slidAway = () => {
    laidOut.current = false;
    slidePending.current = false;
    // iOS takes a Modal off the screen after React lets it go, and a modal it
    // is asked to present meanwhile is dismissed with it (TestFlight 29.11:
    // the system share sheet of a Collection flashed and died). Its
    // `onDismiss` says when the Modal is gone; Android has none and needs none.
    if (Platform.OS === 'ios') {
      setMounted('leaving');
      return;
    }
    setMounted(false);
    onDismissedRef.current?.();
  };
  const gone = () => {
    // A sheet opened again while its Modal was leaving keeps it.
    setMounted((was) => (was === 'leaving' ? false : was));
  };

  useEffect(() => {
    if (shown) {
      setMounted(true);
      flick.current = undefined;
      drag.value = 0;
      // A sheet that opens anew slides once its panel is on screen and
      // measured, not while the Modal still mounts (27.11 pass: the first
      // frames ran unseen, so the sheet showed up partway, its overshoot cut).
      if (laidOut.current) slideIn();
      else slidePending.current = true;
      wasVisible.current = true;
    } else {
      // A sheet closed before its panel laid out has no slide in to start.
      slidePending.current = false;
      // Nothing to slide out unless it was open: a slide-out started on mount
      // would unmount a sheet that opens before it ends.
      if (!wasVisible.current) return;
      wasVisible.current = false;
      const velocity = flick.current;
      flick.current = undefined;
      const gone = (finished?: boolean) => {
        'worklet';
        if (finished !== true) return;
        scheduleOnRN(slidAway);
      };
      // A drag that closed it carries on down from where the finger left it,
      // and leaves it away, so the next open slides up again.
      if (velocity !== undefined && !reduceMotion) {
        drag.value = withSpring(height.value, { ...DRAG_SPRING, velocity }, (finished) => {
          'worklet';
          if (finished === true) progress.value = 0;
          gone(finished);
        });
      } else {
        progress.value = withTiming(0, SLIDE_OUT, gone);
      }
    }
    // The shared values are stable, so only `shown` starts a slide; a change
    // of Reduce Motion runs it again towards the same end, which moves nothing.
  }, [shown, reduceMotion, drag, progress, height, slideIn]);

  const closable = onClose !== undefined;
  // Stable, so the memoised configs below change only with what they draw on.
  /** Counts the drags that asked to close, so the render after each can tell whether the owner refused. */
  const [closeAsks, setCloseAsks] = useState(0);
  const closeByDrag = useCallback((velocity: number) => {
    flick.current = velocity;
    setCloseAsks((asks) => asks + 1);
    onCloseRef.current?.();
  }, []);
  // An owner that agrees closes in the same render; one that keeps the sheet
  // open leaves it where the finger left it, so it springs back in place.
  // Reads `shown` and Reduce Motion as they are, so only a new ask checks again.
  const keptOpen = useEffectEvent(() => {
    if (!shown || flick.current === undefined) return;
    const velocity = flick.current;
    flick.current = undefined;
    drag.value = reduceMotion ? 0 : withSpring(0, { ...DRAG_SPRING, velocity });
  });
  useEffect(() => {
    if (closeAsks > 0) keptOpen();
  }, [closeAsks]);
  const close = useCallback(() => {
    onCloseRef.current?.();
  }, []);

  // How the sheet follows a drag down, on its top strip or its body's `SheetScrollView`,
  // and closes or springs back once it is let go.
  const pull = useMemo(
    (): SheetPull => ({
      follow: (translationY) => {
        'worklet';
        drag.value = Math.max(translationY, 0);
      },
      release: (translationY, velocityY) => {
        'worklet';
        if (
          closable &&
          (translationY > motion.sheet.close.distance || velocityY > motion.sheet.close.velocity)
        ) {
          scheduleOnRN(closeByDrag, velocityY);
        } else if (reduceMotion) {
          // Under Reduce Motion the sheet is simply back in place.
          drag.value = 0;
        } else {
          drag.value = withSpring(0, { ...DRAG_SPRING, velocity: velocityY });
        }
      },
    }),
    [closable, reduceMotion, drag, closeByDrag],
  );
  // Only a sheet with `onClose` has the top strip that takes the drag.
  // Memoised configs, as Gesture Handler asks; each callback says it is a worklet.
  const panConfig = useMemo(
    (): PanGestureConfig => ({
      onUpdate: ({ translationY }) => {
        'worklet';
        pull.follow(translationY);
      },
      onDeactivate: ({ translationY, velocityY }) => {
        'worklet';
        pull.release(translationY, velocityY);
      },
      testID: testID === undefined ? undefined : `${testID}-drag`,
    }),
    [pull, testID],
  );
  const pan = usePanGesture(panConfig);
  // A tall sheet leaves the scrim little more than the corner over its slant,
  // which the strip covers: a tap there closes the sheet, as on the scrim.
  const tapConfig = useMemo(
    (): TapGestureConfig => ({
      onDeactivate: ({ canceled }) => {
        'worklet';
        if (!canceled && closable) scheduleOnRN(close);
      },
      testID: testID === undefined ? undefined : `${testID}-tap`,
    }),
    [closable, testID, close],
  );
  const tap = useTapGesture(tapConfig);
  const strip = useCompetingGestures(pan, tap);

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY:
          (reduceMotion ? 0 : (1 - progress.value) * height.value) + drag.value + resize.value,
      },
    ],
    opacity: reduceMotion ? Math.min(progress.value, 1) : 1,
  }));
  // The scrim lightens as the sheet goes down, so it fades with a drag that closes it too.
  // A sheet that shrank sits higher while it eases down: its fill covers the gap under it.
  const underStyle = useAnimatedStyle(() => ({ height: Math.max(-resize.value, 0) }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: Math.min(progress.value, 1) * (1 - Math.min(drag.value / height.value, 1)),
  }));

  if (mounted === false) return null;
  if (mounted === 'leaving') {
    return (
      <Modal
        transparent
        visible={false}
        animationType="none"
        onDismiss={() => {
          gone();
          dismissed();
        }}
        supportedOrientations={['portrait']}
      />
    );
  }
  const panel = (
    <SheetPanel
      onClose={onClose}
      testID={testID}
      onHeight={(measured) => {
        // An open sheet whose content changed keeps its top where it was for a
        // frame and eases it to the new height. A Reanimated `layout` did not
        // run inside the Modal.
        if (laidOut.current && !slidePending.current && !reduceMotion && wasVisible.current) {
          resize.value = measured - height.value + resize.value;
          resize.value = withTiming(0, RESIZE);
        }
        height.value = measured;
        laidOut.current = true;
        if (!slidePending.current) return;
        slidePending.current = false;
        slideIn();
      }}
      sheetStyle={sheetStyle}
      strip={strip}
      tone={tone}
    >
      <SheetPullContext value={closable ? pull : undefined}>
        <ButtonsInSheet>{children}</ButtonsInSheet>
      </SheetPullContext>
    </SheetPanel>
  );
  return (
    <Modal
      transparent
      animationType="none"
      onRequestClose={onClose ?? (() => undefined)}
      supportedOrientations={['portrait']}
    >
      <View style={styles.root} testID={testID}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: onClose === undefined ? 'transparent' : scrim },
            scrimStyle,
          ]}
        >
          {/* The scrim is no control for VoiceOver: the sheet closes with «Готово». */}
          <Pressable
            accessible={false}
            onPress={onClose}
            style={StyleSheet.absoluteFill}
            testID={testID === undefined ? undefined : `${testID}-scrim`}
          />
        </Animated.View>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.avoiding, { paddingTop: insets.top + space[2] }]}
        >
          {panel}
        </KeyboardAvoidingView>
        <Animated.View style={[styles.under, { backgroundColor: colors[tone] }, underStyle]} />
      </View>
    </Modal>
  );
}

/** How a sheet that can close follows a drag down (`follow`) and takes it once let go (`release`); both run on the UI thread. */
interface SheetPull {
  readonly follow: (translationY: number) => void;
  readonly release: (translationY: number, velocityY: number) => void;
}

const SheetPullContext = createContext<SheetPull | undefined>(undefined);

/** How far a finger moves down before a pull on the body takes the sheet, or sideways before it gives up. */
const PULL_START = 10;
const PULL_SIDEWAYS = 20;

/**
 * The scrolling body of a `BottomSheet`. A pull down that starts while its
 * content is at the top drags the sheet as its top strip does, and closes it
 * past the same distance or flick (owner checks 30.11); a pull that starts
 * lower scrolls the content alone. The content never bounces past its ends.
 * A sideways drag, as on a range picker in it, stays its own.
 */
export function SheetScrollView({
  testID,
  style,
  contentContainerStyle,
  children,
}: {
  testID?: string | undefined;
  style?: ViewStyle | undefined;
  contentContainerStyle?: ViewStyle | undefined;
  children: ReactNode;
}) {
  const sheet = useContext(SheetPullContext);
  const offset = useSharedValue(0);
  /** Whether the pull under way started with the content at its top, and so moves the sheet. */
  const pulling = useSharedValue(false);
  const config = useMemo(
    (): PanGestureConfig => ({
      enabled: sheet !== undefined,
      activeOffsetY: PULL_START,
      failOffsetX: [-PULL_SIDEWAYS, PULL_SIDEWAYS],
      onActivate: () => {
        'worklet';
        pulling.value = offset.value <= 0;
      },
      onUpdate: ({ translationY }) => {
        'worklet';
        if (pulling.value) sheet?.follow(translationY);
      },
      onDeactivate: ({ translationY, velocityY }) => {
        'worklet';
        if (pulling.value) sheet?.release(translationY, velocityY);
        pulling.value = false;
      },
      testID: testID === undefined ? undefined : `${testID}-pull`,
    }),
    [sheet, offset, pulling, testID],
  );
  const pan = usePanGesture(config);
  return (
    // A Modal is its own native root, so the pull needs a root of its own.
    <GestureHandlerRootView style={[styles.scrollRoot, style]}>
      <GestureDetector gesture={pan}>
        <ScrollView
          testID={testID}
          simultaneousWith={pan}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          bounces={false}
          scrollEventThrottle={16}
          onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
            offset.value = event.nativeEvent.contentOffset.y;
          }}
          contentContainerStyle={contentContainerStyle}
        >
          {children}
        </ScrollView>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

/** The sheet itself, in the tokens in effect where it is drawn, with the strip that drags it away when it can be. */
function SheetPanel({
  onClose,
  testID,
  onHeight,
  sheetStyle,
  strip,
  tone,
  children,
}: {
  onClose: (() => void) | undefined;
  testID: string | undefined;
  onHeight: (height: number) => void;
  sheetStyle: AnimatedStyle<ViewStyle>;
  strip: ComposedGesture;
  tone: SheetTone;
  children: ReactNode;
}) {
  const { colors } = useTokens();
  const fill = colors[tone];
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
      testID={testID === undefined ? undefined : `${testID}-panel`}
      onLayout={({ nativeEvent }) => {
        onHeight(nativeEvent.layout.height);
      }}
      style={[
        styles.sheet,
        // The last control stays inside the safe area, clear of the home indicator: the inset
        // less its padding left a pinned button touching the edge (#2257).
        { paddingBottom: Math.max(insets.bottom, space[4]) },
        sheetStyle,
      ]}
    >
      <View style={styles.slant}>
        <Wedge points={SLANT} color={fill} width="100%" height={sheetLayout.slant} />
      </View>
      <View
        style={[styles.body, { backgroundColor: fill }]}
        testID={testID === undefined ? undefined : `${testID}-fill`}
      />
      {tone === 'ink' ? (
        <InvertedTokens>{children}</InvertedTokens>
      ) : tone === 'accent' ? (
        <SchemeTokens colorScheme="light">{children}</SchemeTokens>
      ) : (
        children
      )}
      {onClose === undefined ? null : (
        // A Modal is its own native root, so the gestures need a root of their own; a local one keeps the rest of the sheet out of the gesture system.
        <GestureHandlerRootView style={styles.dragStrip}>
          <GestureDetector gesture={strip}>
            <View
              style={styles.fill}
              testID={testID === undefined ? undefined : `${testID}-drag-strip`}
            />
          </GestureDetector>
        </GestureHandlerRootView>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // Over the scrim, which takes the taps beside the sheet.
  avoiding: { flex: 1, justifyContent: 'flex-end', pointerEvents: 'box-none' },
  sheet: {
    maxHeight: '100%',
    // A little air between the slanted top and the title (owner 16.11).
    paddingTop: sheetLayout.slant + space[2],
    paddingHorizontal: space[5],
    gap: sheetLayout.gap,
  },
  // Edge to edge: an absolute child's percentage width counts without the sheet's side padding.
  slant: { position: 'absolute', top: 0, left: 0, right: 0, height: sheetLayout.slant },
  body: { position: 'absolute', top: sheetLayout.slant, left: 0, right: 0, bottom: 0 },
  // Under a sheet that shrank and still sits higher for a moment.
  under: { position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
  // The slanted top, above the content, takes the drag and the tap.
  dragStrip: { position: 'absolute', top: 0, left: 0, right: 0, height: sheetLayout.slant },
  fill: { flex: 1 },
  // A scroll body takes the content's height, up to what the sheet leaves it.
  scrollRoot: { flexGrow: 0, flexShrink: 1 },
});
