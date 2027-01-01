'use no memo';
// Reanimated or gesture code: the React Compiler skips this module.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type HostInstance,
} from 'react-native';
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { Schedule } from '@slovo/core';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useEdition } from '../providers/EditionProvider';
import { useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import {
  minTouchTarget,
  motion,
  plateToast,
  pressedFade,
  space,
  typeStyle,
  undoToast,
  wedges,
  roleTextSize,
  typeRoles,
} from '../tokens';
import { systemSchedule } from '../providers/system-schedule';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotionAskedAfresh } from '../providers/useReduceMotion';
import { useFeedPage } from './FeedPage';
import { Wedge } from './Wedge';
import { WholeWordsText } from './WholeWordsText';
import { bezier, REDUCED_FADE } from './timing';
import { unwidowed } from './unwidowed';
import { useColumnWidth } from './useColumnWidth';

/** How long the toast stays, from the design. */
const TOAST_MS = 4000;

/** How long a toast with an action stays for TalkBack, long enough to hear it and reach its button. */
const TALKBACK_TOAST_MS = 15_000;

/** How long a brief message toast stays, such as one after an item of an Entry's «⋯» sheet (XSwipe). */
const BRIEF_TOAST_MS = 2200;

/** The design's `slToast`: in from the left, straightening as it comes. */
const SLIDE_IN = {
  duration: motion.toast.duration,
  easing: bezier(motion.toast.easing),
  reduceMotion: ReduceMotion.Never,
};
/** The design's `slToast` of board 09: up from below as it fades in. */
const PLATE_IN = {
  duration: motion.plateToast.duration,
  easing: bezier(motion.plateToast.easing),
  reduceMotion: ReduceMotion.Never,
};
/** The ink toast fades out in place, so its undo, if any, stays under the finger. */
const INK_OUT = {
  duration: undoToast.leaves,
  easing: Easing.linear,
  reduceMotion: ReduceMotion.Never,
};
/** The plate sinks back as it fades out. */
const PLATE_OUT = {
  duration: plateToast.leaves,
  easing: bezier(motion.plateToast.easing),
  reduceMotion: ReduceMotion.Never,
};

/** What one undo toast says and what its undo button does. */
export interface UndoToastContent {
  /** What just happened, in the Edition's language. */
  readonly message: string;
  /** The undo button's label, in the Edition's language. */
  readonly undoLabel: string;
  /** Undoes what just happened. */
  readonly onUndo: () => void;
}

/** A toast that only says something, in the Edition's language, such as the thanks for a Mistake Report. */
export interface MessageToastContent {
  readonly message: string;
  /** The toast stays 2.2 s instead of 4 s. */
  readonly brief?: true;
}

/**
 * A toast of board 09 (XSaved), such as «Колекцію видалено.»: the rounded ink
 * plate that rises from below for 3.2 s, with an action after the message
 * when it has one, such as an undo.
 */
export interface PlateToastContent {
  readonly look: 'plate';
  /** What just happened, in the Edition's language. */
  readonly message: string;
  readonly action?: {
    /** The button's label, in the Edition's language. */
    readonly label: string;
    readonly onPress: () => void;
  };
}

/** What one toast says: with an undo, a message alone, or on the plate of board 09. */
export type ToastContent = UndoToastContent | MessageToastContent | PlateToastContent;

/** The view of a card a toast raised over it measures: the card's outline. */
interface CardAnchor {
  card: HostInstance | null;
  /** The buttons at the foot of the card's back while it is turned, which a toast stands above. */
  backFoot: HostInstance | null;
  /** The card's tab bar over a Feed Background, which a toast stands above. */
  tabs: HostInstance | null;
}

/** Where a toast sits on its screen once measured, over its usual place's style. */
type MeasuredPlace =
  /** Over a card on a pager's page: the card's width, just above the tab bar, or above the card's own bar or buttons there. */
  | {
      readonly left: number;
      readonly width: number;
      readonly right: undefined;
      readonly bottom?: number;
    }
  /** On a screen whose card's tab bar stands at its foot: just above that bar. */
  | { readonly bottom: number };

/** Hears which card is on the pager's current page: a toast raised over a card goes over that one. */
type CurrentCard = (anchor: CardAnchor, current: boolean) => void;

const UndoToastContext = createContext<
  ((toast: ToastContent, anchor: CardAnchor | undefined) => void) | undefined
>(undefined);
const CurrentCardContext = createContext<CurrentCard | undefined>(undefined);
const OverCardContext = createContext<CardAnchor | undefined>(undefined);
const ToastFloorContext = createContext<((node: HostInstance | null) => void) | undefined>(
  undefined,
);
const BackFootContext = createContext<((node: HostInstance | null) => void) | undefined>(undefined);

/**
 * Wraps each page of a `VerticalPager`, the Feed's or a list's Feed's: a
 * toast the actions of the card on it raise spans the card and sits just
 * above the tab bar, on every card alike, a Quick Question too (owner,
 * 09.12). Over a Feed Background the card's own tabs lie there, so the toast
 * stands above them (owner, 31.12). A toast raised over a card the pager then turns away from, such as a
 * side swipe's, goes over the card on the page the pager stands on. A toast
 * raised elsewhere on that screen, such as by the Weekly Recap's page, keeps
 * the usual place.
 */
export function OverCardToasts({ children }: { children: ReactNode }) {
  const [anchor] = useState(newAnchor);
  const currentCard = useContext(CurrentCardContext);
  const { inPager, phase } = useFeedPage();
  const current = phase === 'current';
  const onPhoto = useOnFeedPhoto();
  const tabsRef = useCallback(
    (node: HostInstance | null) => {
      anchor.tabs = node;
    },
    [anchor],
  );
  const backFootRef = useCallback(
    (node: HostInstance | null) => {
      anchor.backFoot = node;
    },
    [anchor],
  );
  useEffect(() => {
    if (!inPager || currentCard === undefined) return;
    currentCard(anchor, current);
    return () => {
      currentCard(anchor, false);
    };
  }, [anchor, current, currentCard, inPager]);
  return (
    <OverCardContext value={anchor}>
      {/* A toast over a card keeps to the card's foot, so its tab bar is no floor (owner 09.12),
          but over a Feed Background, where the bar lies at that very foot. */}
      <ToastFloorContext value={onPhoto ? tabsRef : undefined}>
        <BackFootContext value={backFootRef}>{children}</BackFootContext>
      </ToastFloorContext>
    </OverCardContext>
  );
}

/**
 * The ref for the bar at the foot of a screen that a toast must not cover, an
 * Entry card's tab bar on the Entry screen: a toast stands just above it.
 * None on a pager's page with no Feed Background, where a toast keeps to the
 * card's foot.
 */
export function useToastFloorRef(): ((node: HostInstance | null) => void) | undefined {
  return useContext(ToastFloorContext);
}

/**
 * The ref for the buttons at the foot of a Card back: a toast stands just
 * above them, so it never covers the one that raised it.
 */
export function useToastBackFootRef(): ((node: HostInstance | null) => void) | undefined {
  return useContext(BackFootContext);
}

/** The anchor, if the card on its page gave its frame (`useOverCardFrameRef`). */
function framed(anchor: CardAnchor | undefined): CardAnchor | undefined {
  return anchor?.card === null ? undefined : anchor;
}

function newAnchor(): CardAnchor {
  return { card: null, backFoot: null, tabs: null };
}

/** The ref for an Entry card's outlined frame, which a toast over the card spans; none outside a pager's page. */
export function useOverCardFrameRef(): ((node: HostInstance | null) => void) | undefined {
  const anchor = useContext(OverCardContext);
  return useCallback(
    (node: HostInstance | null) => {
      if (anchor !== undefined) anchor.card = node;
    },
    [anchor],
  );
}

/**
 * Wraps a card with no outlined frame whose page it fills, such as a Feed
 * Notice: a toast raised over another card that lands on it spans it. It
 * fills its place as the card it wraps would.
 */
export function ClearOfToasts({ children }: { children: ReactNode }) {
  const frameRef = useOverCardFrameRef();
  return (
    <View ref={frameRef} style={styles.fill}>
      {/* A toast the card raises itself, such as the Weekly Recap's, keeps the usual place (review 1128). */}
      <OverCardContext value={undefined}>{children}</OverCardContext>
    </View>
  );
}

/**
 * Measures the card a toast goes over on the provider's view, by layout, so a
 * page still turning or a card still flying puts it where the card rests: the
 * card's outline across, just above the tab bar, or above the buttons of the
 * card's back while it is turned, or above its own tabs over a Feed Background.
 */
function placeOverCard(
  anchor: CardAnchor,
  host: HostInstance | null,
  hostHeight: number | undefined,
  onPlaced: (place: MeasuredPlace) => void,
) {
  const { card, backFoot, tabs } = anchor;
  if (host === null || card === null) return;
  card.measureLayout(
    host,
    (left, _top, width) => {
      const across = { left, width, right: undefined };
      onPlaced(across);
      placeAboveFloor(backFoot ?? tabs, host, hostHeight, ({ bottom }) => {
        onPlaced({ ...across, bottom });
      });
    },
    noPlace,
  );
}

/** Measures the bar a toast stands above, by layout, on the provider's view, `hostHeight` high. */
function placeAboveFloor(
  floor: HostInstance | null,
  host: HostInstance | null,
  hostHeight: number | undefined,
  onPlaced: (place: { readonly bottom: number }) => void,
) {
  if (host === null || floor === null || hostHeight === undefined) return;
  floor.measureLayout(
    host,
    (_left, top) => {
      onPlaced({ bottom: hostHeight - top + space[2] });
    },
    noPlace,
  );
}

function noPlace() {
  // A card or a bar that can't be measured keeps the toast in its usual place.
}
const CloseUndoToastContext = createContext<(() => void) | undefined>(undefined);

/**
 * Shows toasts at the bottom of the screen it wraps, clear above the tab bar
 * of an Entry card that stands there (`useToastFloorRef`), one at a time: a new
 * toast takes the place of the one before. The toasts live here, not in what
 * opened them, so a toast stays when the card it came from leaves. Each hides
 * by the `schedule` it is given, the system clock unless a test injects one.
 */
export function UndoToastProvider({
  children,
  schedule = systemSchedule,
}: {
  children: ReactNode;
  schedule?: Schedule;
}) {
  const [toast, setToast] = useState<{
    readonly id: number;
    readonly content: ToastContent;
    readonly overCard: boolean;
    readonly place?: MeasuredPlace;
    /** The room between the foot of this screen and the window's: a tab bar's, or none. */
    readonly under?: number;
  }>();
  const windowHeight = useContext(SafeAreaFrameContext)?.height;
  const lastId = useRef(0);
  const host = useRef<HostInstance>(null);
  const hostHeight = useRef<number>(undefined);
  /** The bar at the screen's foot a toast stands above, while one is drawn. */
  const floor = useRef<HostInstance>(null);
  const floorRef = useCallback((node: HostInstance | null) => {
    floor.current = node;
  }, []);
  /** The buttons of a turned card's back on a screen with no pager, which stand over that bar. */
  const backFoot = useRef<HostInstance>(null);
  const backFootRef = useCallback((node: HostInstance | null) => {
    backFoot.current = node;
  }, []);
  /** The card on the pager's current page, once that card gave its frame. */
  const currentCard = useRef<CardAnchor>(undefined);
  const hearCurrentCard = useCallback<CurrentCard>((anchor, current) => {
    if (current) currentCard.current = anchor;
    else if (currentCard.current === anchor) currentCard.current = undefined;
  }, []);
  const show = useCallback(
    (content: ToastContent, raisedOver: CardAnchor | undefined) => {
      lastId.current += 1;
      const id = lastId.current;
      // A side swipe's toast comes once the next card is in: it goes over that card, not the one that left.
      // A page whose card gave no frame, such as the end of the cycle, takes no part.
      // The card that left keeps the toast's width then, but its tabs are gone with it.
      const anchor =
        raisedOver === undefined
          ? undefined
          : (framed(currentCard.current) ?? { ...raisedOver, tabs: null });
      setToast({ id, content, overCard: anchor !== undefined });
      // Measured before the toast comes in, which waits for the system's Reduce Motion.
      if (Platform.OS === 'android' && windowHeight !== undefined)
        host.current?.measureInWindow((_left, top, _width, height) => {
          const under = Math.max(0, windowHeight - top - height);
          setToast((shown) => (shown?.id === id ? { ...shown, under } : shown));
        });
      const onPlaced = (place: MeasuredPlace) => {
        setToast((shown) => (shown?.id === id ? { ...shown, place } : shown));
      };
      if (anchor === undefined)
        placeAboveFloor(
          backFoot.current ?? floor.current,
          host.current,
          hostHeight.current,
          onPlaced,
        );
      else placeOverCard(anchor, host.current, hostHeight.current, onPlaced);
    },
    [windowHeight],
  );
  const dismiss = useCallback((id: number) => {
    setToast((shown) => (shown?.id === id ? undefined : shown));
  }, []);
  const close = useCallback(() => {
    setToast(undefined);
  }, []);
  return (
    <UndoToastContext value={show}>
      <CurrentCardContext value={hearCurrentCard}>
        <CloseUndoToastContext value={close}>
          <View
            ref={host}
            testID="undo-toast-screen"
            onLayout={({ nativeEvent }) => {
              hostHeight.current = nativeEvent.layout.height;
            }}
            style={styles.fill}
          >
            <ToastFloorContext value={floorRef}>
              <BackFootContext value={backFootRef}>{children}</BackFootContext>
            </ToastFloorContext>
            {toast !== undefined && (
              <UndoToast
                key={toast.id}
                id={toast.id}
                content={toast.content}
                onDismiss={dismiss}
                schedule={schedule}
                overCard={toast.overCard}
                place={toast.place}
                under={toast.under ?? 0}
              />
            )}
          </View>
        </CloseUndoToastContext>
      </CurrentCardContext>
    </UndoToastContext>
  );
}

/**
 * Shows a toast, with an undo or without, on the screen of the nearest
 * `UndoToastProvider`, over the card when raised on a pager's page.
 */
export function useUndoToast(): (toast: ToastContent) => void {
  const show = useContext(UndoToastContext);
  const anchor = useContext(OverCardContext);
  const showHere = useCallback(
    (toast: ToastContent) => {
      show?.(toast, anchor);
    },
    [show, anchor],
  );
  if (show === undefined) throw new Error('useUndoToast needs an UndoToastProvider above it');
  return showHere;
}

/**
 * Closes the toast shown on the screen of the nearest `UndoToastProvider`, if
 * any, such as when the reader swipes on to the next Entry; nothing outside one.
 */
export function useCloseUndoToast(): () => void {
  return useContext(CloseUndoToastContext) ?? noClose;
}

function noClose() {
  // No toast to close outside an UndoToastProvider.
}

/**
 * The ink toast from the design, for 4 s: a red mark and the message in
 * the background colour on an even ink plate, every corner round. It comes in from the
 * left, straightening as it comes. The
 * plate toast of board 09 rises 30 pt from below as it fades in, for 3.2 s,
 * then sinks back as it fades out and keeps its place a moment longer, so a
 * late tap meant for its action never opens the row under it; the ink toast
 * fades out in place, and holds the same way when it has an undo. While a finger is
 * down on its action, it waits for the finger to lift. A toast with
 * an action shows a bar along its foot that runs down while it stays. With
 * Reduce Motion either fades in place and out, with no bar. With VoiceOver on, VoiceOver moves to it and reads it, and a toast with
 * an undo or an action stays until the reader takes it or dismisses the toast with the
 * escape gesture, so the action is always in reach; one without leaves on time.
 */
function UndoToast({
  id,
  content,
  onDismiss,
  schedule,
  overCard,
  place,
  under,
}: {
  id: number;
  content: ToastContent;
  onDismiss: (id: number) => void;
  schedule: Schedule;
  overCard: boolean;
  /** Where the card it was raised over, or the bar it stands above, puts it, once measured. */
  place: MeasuredPlace | undefined;
  /** The room between the foot of the toast's screen and the window's. */
  under: number;
}) {
  const columnWidth = useColumnWidth();
  // Each toast mounts afresh, so it waits for the system's answer before it comes in.
  const reduceMotionKnown = useReduceMotionAskedAfresh();
  const reduceMotion = reduceMotionKnown === true;
  const ready = reduceMotionKnown !== undefined;
  const messageRef = useRef<HostInstance>(null);
  /** 0 before it shows, 1 once it is in place. */
  const shown = useSharedValue(0);
  /** The countdown bar's share of its full width: 1 as the toast comes in, 0 as it leaves. */
  const left = useSharedValue(1);
  /** Whether the bar runs: not with VoiceOver, which keeps an action's toast until it is taken. */
  const [counting, setCounting] = useState(false);
  /** Whether the toast is fading or sinking away on time. */
  const [leaving, setLeaving] = useState(false);
  /** 1 while it shows, 0 once an ink toast has faded away. */
  const staying = useSharedValue(1);
  /** Whether a finger is down on its action, and whether its time ran out meanwhile. */
  const held = useRef({ down: false, due: false });
  function close() {
    onDismiss(id);
  }
  /** Closes on time, or once the finger held on its action lifts. */
  function closeOnTime() {
    if (held.current.down) held.current.due = true;
    else close();
  }
  const closeEvent = useEffectEvent(closeOnTime);
  const hold = () => {
    held.current.down = true;
  };
  // The press, if the finger lifted on the action, comes right after; the close waits a turn for it.
  const lift = () => {
    held.current.down = false;
    if (held.current.due) schedule(close, 0);
  };
  // Read when the toast comes in; a later change of Reduce Motion moves nothing.
  const plate = 'look' in content;
  const comeIn = useEffectEvent(() => {
    shown.value = withTiming(1, reduceMotion ? REDUCED_FADE : plate ? PLATE_IN : SLIDE_IN);
  });
  const hasAction = 'onUndo' in content || (plate && content.action !== undefined);
  const lasts = plate ? plateToast.lasts : 'brief' in content ? BRIEF_TOAST_MS : TOAST_MS;
  const startCountdown = useEffectEvent(() => {
    if (!hasAction || reduceMotion) return;
    setCounting(true);
    left.value = withTiming(0, {
      duration: lasts,
      easing: Easing.linear,
      reduceMotion: ReduceMotion.Never,
    });
  });
  const sinkAway = useEffectEvent(() => {
    if (plate) shown.value = withTiming(0, reduceMotion ? REDUCED_FADE : PLATE_OUT);
    else staying.value = withTiming(0, reduceMotion ? REDUCED_FADE : INK_OUT);
  });

  useEffect(() => {
    if (!ready) return;
    let active = true;
    let cancel: (() => void) | undefined;
    // A check that fails counts as no screen reader, so the toast still comes in and leaves.
    void AccessibilityInfo.isScreenReaderEnabled()
      .catch(() => false)
      .then((screenReader) => {
        if (!active) return;
        // VoiceOver closes a toast that waits for its action with the escape gesture. TalkBack has
        // none, so there the toast leaves by itself, after a time long enough to reach the button.
        const waits = screenReader && hasAction;
        if (!waits || Platform.OS === 'android') {
          cancel = schedule(
            () => {
              setLeaving(true);
            },
            waits ? TALKBACK_TOAST_MS : lasts,
          );
        }
        if (!screenReader) {
          comeIn();
          startCountdown();
          return;
        }
        // VoiceOver skips a view that is still coming in, so the toast shows at once.
        shown.value = 1;
        if (messageRef.current !== null)
          AccessibilityInfo.sendAccessibilityEvent(messageRef.current, 'focus');
      });
    return () => {
      active = false;
      cancel?.();
    };
  }, [ready, shown, hasAction, lasts, schedule]);

  useEffect(() => {
    if (!leaving) return;
    sinkAway();
    // Its action stays live while it leaves and holds, so a late tap undoes instead of opening what lies under it.
    return schedule(
      () => {
        closeEvent();
      },
      plate
        ? plateToast.leaves + plateToast.holds
        : undoToast.leaves + (hasAction ? undoToast.holds : 0),
    );
  }, [leaving, plate, hasAction, schedule]);

  const tokens = useTokens();
  const key = useSchemeColors('light');
  const countdownStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: left.value }] }));
  const countdown = counting ? (
    <Animated.View
      testID="undo-toast-countdown"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.countdown,
        { backgroundColor: plate ? key.accent : tokens.colors.accent },
        countdownStyle,
      ]}
    />
  ) : undefined;

  // Android's bar of three buttons is taller than the room under the toast, and covered its foot
  // on a screen that reaches under it.
  const bar = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const usual = overCard ? styles.overCard.bottom : styles.place.bottom;
  const overBar = Platform.OS === 'android' && {
    bottom: Math.max(usual, bar - under + space[2]),
  };

  const inStyle = useAnimatedStyle(() => {
    // Under Reduce Motion it fades in place; otherwise it slides, fully opaque,
    // or, on the plate, rises as it fades in.
    const away = reduceMotion ? 0 : 1 - shown.value;
    if (plate) {
      return { opacity: shown.value, transform: [{ translateY: away * plateToast.rise }] };
    }
    return {
      opacity: (reduceMotion ? shown.value : 1) * staying.value,
      transform: [
        { translateX: away * undoToast.start.across * columnWidth },
        { skewX: `${String(away * undoToast.start.lean)}deg` },
      ],
    };
  });

  return (
    <Animated.View
      testID="undo-toast"
      onAccessibilityEscape={close}
      style={[styles.place, overCard && styles.overCard, overBar, place, inStyle]}
    >
      {plate ? (
        <PlateFace
          content={content}
          messageRef={messageRef}
          onAction={close}
          onHold={hold}
          onLift={lift}
          countdown={countdown}
        />
      ) : (
        <ToastFace message={content.message} messageRef={messageRef} countdown={countdown}>
          {'onUndo' in content && (
            <UndoButton {...content} onPress={close} onHold={hold} onLift={lift} />
          )}
        </ToastFace>
      )}
    </Animated.View>
  );
}

/**
 * The look of a toast, wherever it is placed: an even ink plate with every
 * corner round and no slanted end (owner, 27.12), a red mark, the message in
 * the background colour, and what follows it, such as an undo button.
 */
export function ToastFace({
  message,
  messageRef,
  countdown,
  children,
}: {
  message: string;
  messageRef?: Ref<HostInstance> | undefined;
  /** The bar that runs down along its foot while a toast with an undo stays. */
  countdown?: ReactNode;
  children?: ReactNode;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  const round = radii.chip + space[1];
  return (
    <View
      testID="toast-face"
      style={[styles.face, { backgroundColor: colors.ink, borderRadius: round }]}
    >
      {countdown !== undefined && (
        <View style={[styles.countdownTrack, { left: round, right: round }]}>{countdown}</View>
      )}
      <Wedge points={wedges.band} color={colors.accent} {...undoToast.mark} />
      {/* A long Word shrinks to its line rather than break inside it on the iPhone SE (QA 10.12). */}
      <View
        ref={messageRef}
        accessible
        accessibilityLabel={message}
        {...voice}
        style={styles.message}
      >
        <WholeWordsText
          {...roleTextSize('toast')}
          testID="undo-toast-message"
          text={unwidowed(message)}
          typeRole="toast"
          style={[typeStyle('toast', tokens), { color: colors.background }]}
        />
      </View>
      {children}
    </View>
  );
}

/**
 * The face of the plate toast (XSaved): the key ink plate with its corners
 * round, the message in the key cream, and the action, if any, in red
 * capitals at the end; the action runs, then the toast closes. On the dark
 * Theme, whose background is near the ink, the plate takes the raised dark
 * surface and a hairline edge, so it never melts into the screen.
 */
function PlateFace({
  content,
  messageRef,
  onAction,
  onHold,
  onLift,
  countdown,
}: {
  content: PlateToastContent;
  messageRef: Ref<HostInstance>;
  onAction: () => void;
  /** A finger came down on the action, and lifted from it. */
  onHold: () => void;
  onLift: () => void;
  countdown: ReactNode;
}) {
  const tokens = useTokens();
  const key = useSchemeColors('light');
  const { voice } = useEdition();
  const { action } = content;
  const dark = tokens.colorScheme === 'dark';
  return (
    <View
      style={[
        styles.plate,
        dark
          ? {
              backgroundColor: tokens.colors.surfaceSunken,
              borderColor: tokens.colors.line,
              borderWidth: StyleSheet.hairlineWidth,
            }
          : { backgroundColor: key.ink },
      ]}
    >
      {countdown !== undefined && (
        <View style={[styles.countdownTrack, styles.plateTrack]}>{countdown}</View>
      )}
      {/* A long name in «» shrinks to its line rather than break or leave its closing mark alone (A-04). */}
      <View
        ref={messageRef}
        accessible
        accessibilityLabel={content.message}
        {...voice}
        style={styles.message}
      >
        <WholeWordsText
          {...roleTextSize('toast')}
          testID="undo-toast-message"
          text={withQuotesHeld(unwidowed(content.message))}
          typeRole="toast"
          style={[typeStyle('toast', tokens), { color: key.background }]}
        />
      </View>
      {action !== undefined && (
        <Pressable
          testID="undo-toast-action"
          accessibilityRole="button"
          accessibilityLabel={action.label}
          {...voice}
          onPressIn={onHold}
          onPressOut={onLift}
          onPress={() => {
            action.onPress();
            onAction();
          }}
          hitSlop={(minTouchTarget - typeRoles.toastAction.lineHeight) / 2}
          style={({ pressed }) => ({ opacity: pressed ? pressedFade : 1 })}
        >
          <Text
            {...roleTextSize('toastAction')}
            style={[typeStyle('toastAction', tokens), { color: key.accent }]}
          >
            {action.label}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

/** No line may break between a word and a quotation mark it is held in, so «» never stand alone (A-04). */
const WORD_JOINER = '\u2060';

/** The message with each «» joined to the word it opens or closes. */
function withQuotesHeld(message: string): string {
  return message.replace(/«(\S)/g, `«${WORD_JOINER}$1`).replace(/(\S)»/g, `$1${WORD_JOINER}»`);
}

/** The toast's undo button: undoes what just happened, then closes the toast. */
function UndoButton({
  undoLabel,
  onUndo,
  onPress,
  onHold,
  onLift,
}: UndoToastContent & { onPress: () => void; onHold: () => void; onLift: () => void }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <Pressable
      testID="undo-toast-undo"
      accessibilityRole="button"
      accessibilityLabel={undoLabel}
      {...voice}
      onPressIn={onHold}
      onPressOut={onLift}
      onPress={() => {
        onUndo();
        onPress();
      }}
      hitSlop={(minTouchTarget - undoToast.undoHeight) / 2}
      style={({ pressed }) => [
        styles.undo,
        {
          backgroundColor: tokens.colors.accent,
          borderRadius: tokens.radii.chip,
          opacity: pressed ? pressedFade : 1,
        },
      ]}
    >
      <Text
        {...roleTextSize('toastAction')}
        style={[typeStyle('toastAction', tokens), { color: tokens.colors.onAccent }]}
      >
        {undoLabel}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  place: {
    position: 'absolute',
    left: space[3] + 2,
    right: space[3] + 2,
    bottom: space[8] + space[2],
  },
  // A card's page in a pager: the card's inset and outline, just above the tab bar.
  overCard: {
    left: space[3],
    right: space[3],
    bottom: space[2],
  },
  face: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingHorizontal: space[3] + 2,
    paddingVertical: space[3] + 2,
  },
  message: { flex: 1 },
  plate: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
    paddingHorizontal: space[4],
    paddingVertical: space[3] + 2,
    borderRadius: plateToast.radius,
    overflow: 'hidden',
  },
  // The countdown runs along the toast's foot; its track places it, the bar inside shrinks to its left end.
  countdownTrack: {
    position: 'absolute',
    bottom: 0,
    height: plateToast.countdown,
  },
  plateTrack: { left: 0, right: 0 },
  countdown: { flex: 1, transformOrigin: 'left' },
  undo: {
    height: undoToast.undoHeight,
    paddingLeft: space[3],
    paddingRight: space[4] + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
