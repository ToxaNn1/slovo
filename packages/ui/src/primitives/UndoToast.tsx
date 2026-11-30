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
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type HostInstance,
} from 'react-native';
import type { Schedule } from '@slovo/core';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useEdition } from '../providers/EditionProvider';
import {
  entryCardFrame,
  fontScaleCap,
  minTouchTarget,
  motion,
  plateToast,
  pressedFade,
  space,
  typeStyle,
  undoToast,
  wedges,
} from '../tokens';
import { systemSchedule } from '../providers/system-schedule';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotionKnown } from '../providers/useReduceMotion';
import { Wedge } from './Wedge';
import { bezier, REDUCED_FADE } from './timing';

/** How long the toast stays, from the design. */
const TOAST_MS = 4000;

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
/** The share of its width the toast's right edge slants in by at the bottom. */
const TAIL = '4%';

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

/** The views of an Entry card a toast raised over it measures: the card's outline and its tab bar. */
interface CardAnchor {
  card: HostInstance | null;
  tabs: HostInstance | null;
}

/** Where a toast over a card sits on its screen: the card's width, above its tab bar. */
interface OverCardPlace {
  readonly left: number;
  readonly width: number;
  readonly bottom: number;
}

const UndoToastContext = createContext<
  ((toast: ToastContent, anchor: CardAnchor | undefined) => void) | undefined
>(undefined);
const OverCardContext = createContext<CardAnchor | undefined>(undefined);

/**
 * Wraps an Entry card on a page of the Feed or a list's Feed: a toast its
 * actions raise spans the card and sits above its tab bar, which stays in
 * reach. A toast raised elsewhere on that screen, such as by the Weekly
 * Recap's page, keeps the usual place.
 */
export function OverCardToasts({ children }: { children: ReactNode }) {
  const [anchor] = useState(newAnchor);
  return <OverCardContext value={anchor}>{children}</OverCardContext>;
}

function newAnchor(): CardAnchor {
  return { card: null, tabs: null };
}

/** The ref for an Entry card's outlined frame, which a toast over the card spans; none outside `OverCardToasts`. */
export function useOverCardFrameRef(): ((node: HostInstance | null) => void) | undefined {
  const anchor = useContext(OverCardContext);
  return useCallback(
    (node: HostInstance | null) => {
      if (anchor !== undefined) anchor.card = node;
    },
    [anchor],
  );
}

/** The ref for an Entry card's tab bar, which a toast over the card sits above; none outside `OverCardToasts`. */
export function useOverCardTabsRef(): ((node: HostInstance | null) => void) | undefined {
  const anchor = useContext(OverCardContext);
  return useCallback(
    (node: HostInstance | null) => {
      if (anchor !== undefined) anchor.tabs = node;
    },
    [anchor],
  );
}

/**
 * Measures where a toast over a card goes on the provider's view, by layout,
 * so a page still turning or a card still flying puts it where the card rests:
 * the card's outline across, its bottom clear above the tab bar, or above the
 * card's bottom padding on a card with one tab.
 */
function placeOverCard(
  anchor: CardAnchor,
  host: HostInstance | null,
  hostHeight: number,
  onPlaced: (place: OverCardPlace) => void,
) {
  const { card, tabs } = anchor;
  if (host === null || card === null) return;
  card.measureLayout(
    host,
    (left, top, width, height) => {
      const place = (line: number) => {
        onPlaced({ left, width, bottom: hostHeight - line + space[2] });
      };
      const overPadding = top + height - entryCardFrame.padding.bottom;
      if (tabs === null) {
        place(overPadding);
        return;
      }
      tabs.measureLayout(
        host,
        (_x, tabsTop) => {
          place(tabsTop);
        },
        () => {
          place(overPadding);
        },
      );
    },
    noPlace,
  );
}

function noPlace() {
  // A card that can't be measured keeps the toast in its usual place over the card.
}
const CloseUndoToastContext = createContext<(() => void) | undefined>(undefined);

/**
 * Shows toasts at the bottom of the screen it wraps, one at a time: a new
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
    readonly place?: OverCardPlace;
  }>();
  const lastId = useRef(0);
  const host = useRef<HostInstance>(null);
  const hostHeight = useRef(0);
  const show = useCallback((content: ToastContent, anchor: CardAnchor | undefined) => {
    lastId.current += 1;
    const id = lastId.current;
    setToast({ id, content, overCard: anchor !== undefined });
    if (anchor === undefined) return;
    placeOverCard(anchor, host.current, hostHeight.current, (place) => {
      setToast((shown) => (shown?.id === id ? { ...shown, place } : shown));
    });
  }, []);
  const dismiss = useCallback((id: number) => {
    setToast((shown) => (shown?.id === id ? undefined : shown));
  }, []);
  const close = useCallback(() => {
    setToast(undefined);
  }, []);
  return (
    <UndoToastContext value={show}>
      <CloseUndoToastContext value={close}>
        <View
          ref={host}
          style={styles.fill}
          onLayout={(event) => {
            hostHeight.current = event.nativeEvent.layout.height;
          }}
        >
          {children}
          {toast !== undefined && (
            <UndoToast
              key={toast.id}
              id={toast.id}
              content={toast.content}
              onDismiss={dismiss}
              schedule={schedule}
              overCard={toast.overCard}
              place={toast.place}
            />
          )}
        </View>
      </CloseUndoToastContext>
    </UndoToastContext>
  );
}

/**
 * Shows a toast, with an undo or without, on the screen of the nearest
 * `UndoToastProvider`, over the card when raised inside `OverCardToasts`.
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
 * The ink wedge toast from the design, for 4 s: a red mark, the message in
 * the background colour on the ink, the left corners round and the right edge
 * slanting in. It comes in from the left, straightening as it comes. The
 * plate toast of board 09 rises 30 pt from below as it fades in, for 3.2 s.
 * With Reduce Motion either fades in place. With VoiceOver on, VoiceOver moves to it and reads it, and a toast with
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
}: {
  id: number;
  content: ToastContent;
  onDismiss: (id: number) => void;
  schedule: Schedule;
  overCard: boolean;
  /** Where the card it was raised over sits, once measured. */
  place: OverCardPlace | undefined;
}) {
  const { width: windowWidth } = useWindowDimensions();
  // Each toast mounts afresh, so it waits for the system's answer before it comes in.
  const reduceMotionKnown = useReduceMotionKnown();
  const reduceMotion = reduceMotionKnown === true;
  const ready = reduceMotionKnown !== undefined;
  const messageRef = useRef<HostInstance>(null);
  /** 0 before it shows, 1 once it is in place. */
  const shown = useSharedValue(0);
  function close() {
    onDismiss(id);
  }
  const timeOut = useEffectEvent(close);
  // Read when the toast comes in; a later change of Reduce Motion moves nothing.
  const plate = 'look' in content;
  const comeIn = useEffectEvent(() => {
    shown.value = withTiming(1, reduceMotion ? REDUCED_FADE : plate ? PLATE_IN : SLIDE_IN);
  });
  const hasAction = 'onUndo' in content || (plate && content.action !== undefined);
  const lasts = plate ? plateToast.lasts : 'brief' in content ? BRIEF_TOAST_MS : TOAST_MS;

  useEffect(() => {
    if (!ready) return;
    let active = true;
    let cancel: (() => void) | undefined;
    // A check that fails counts as no screen reader, so the toast still comes in and leaves.
    void AccessibilityInfo.isScreenReaderEnabled()
      .catch(() => false)
      .then((screenReader) => {
        if (!active) return;
        if (!screenReader || !hasAction) {
          cancel = schedule(() => {
            timeOut();
          }, lasts);
        }
        if (!screenReader) {
          comeIn();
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

  const inStyle = useAnimatedStyle(() => {
    // Under Reduce Motion it fades in place; otherwise it slides, fully opaque,
    // or, on the plate, rises as it fades in.
    const away = reduceMotion ? 0 : 1 - shown.value;
    if (plate) {
      return { opacity: shown.value, transform: [{ translateY: away * plateToast.rise }] };
    }
    return {
      opacity: reduceMotion ? shown.value : 1,
      transform: [
        { translateX: away * undoToast.start.across * windowWidth },
        { skewX: `${String(away * undoToast.start.lean)}deg` },
      ],
    };
  });

  return (
    <Animated.View
      testID="undo-toast"
      onAccessibilityEscape={close}
      style={[
        styles.place,
        overCard && styles.overCard,
        place !== undefined && { ...place, right: undefined },
        inStyle,
      ]}
    >
      {plate ? (
        <PlateFace content={content} messageRef={messageRef} onAction={close} />
      ) : (
        <ToastFace message={content.message} messageRef={messageRef}>
          {'onUndo' in content && <UndoButton {...content} onPress={close} />}
        </ToastFace>
      )}
    </Animated.View>
  );
}

/**
 * The look of a toast, wherever it is placed: the ink with its left corners
 * round and its right edge slanting in, a red mark, the message in the
 * background colour, and what follows it, such as an undo button.
 */
export function ToastFace({
  message,
  messageRef,
  children,
}: {
  message: string;
  messageRef?: Ref<HostInstance> | undefined;
  children?: ReactNode;
}) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { voice } = useEdition();
  const round = radii.chip + space[1];
  return (
    <View style={styles.face}>
      <View
        style={[
          styles.body,
          {
            backgroundColor: colors.ink,
            borderTopLeftRadius: round,
            borderBottomLeftRadius: round,
          },
        ]}
      />
      <Wedge
        points={TAIL_SHAPE}
        color={colors.ink}
        width={TAIL}
        height="100%"
        style={styles.tail}
      />
      <Wedge points={wedges.band} color={colors.accent} {...undoToast.mark} />
      <Text
        ref={messageRef}
        testID="undo-toast-message"
        {...voice}
        maxFontSizeMultiplier={fontScaleCap.number}
        style={[styles.message, typeStyle('toast', tokens), { color: colors.background }]}
      >
        {message}
      </Text>
      {children}
    </View>
  );
}

/**
 * The face of the plate toast (XSaved): the key ink plate with its corners
 * round in both Themes, the message in the key cream, and the action, if any,
 * in red capitals at the end; the action runs, then the toast closes.
 */
function PlateFace({
  content,
  messageRef,
  onAction,
}: {
  content: PlateToastContent;
  messageRef: Ref<HostInstance>;
  onAction: () => void;
}) {
  const tokens = useTokens();
  const key = useSchemeColors('light');
  const { voice } = useEdition();
  const { action } = content;
  return (
    <View style={[styles.plate, { backgroundColor: key.ink }]}>
      <Text
        ref={messageRef}
        testID="undo-toast-message"
        {...voice}
        maxFontSizeMultiplier={fontScaleCap.number}
        style={[styles.message, typeStyle('toast', tokens), { color: key.background }]}
      >
        {content.message}
      </Text>
      {action !== undefined && (
        <Pressable
          testID="undo-toast-action"
          accessibilityRole="button"
          accessibilityLabel={action.label}
          {...voice}
          onPress={() => {
            action.onPress();
            onAction();
          }}
          hitSlop={space[3]}
          style={({ pressed }) => ({ opacity: pressed ? pressedFade : 1 })}
        >
          <Text
            maxFontSizeMultiplier={fontScaleCap.number}
            style={[typeStyle('toastAction', tokens), { color: key.accent }]}
          >
            {action.label}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

/** The toast's undo button: undoes what just happened, then closes the toast. */
function UndoButton({ undoLabel, onUndo, onPress }: UndoToastContent & { onPress: () => void }) {
  const tokens = useTokens();
  const key = useSchemeColors('light');
  const { voice } = useEdition();
  return (
    <Pressable
      testID="undo-toast-undo"
      accessibilityRole="button"
      accessibilityLabel={undoLabel}
      {...voice}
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
        maxFontSizeMultiplier={fontScaleCap.number}
        style={[typeStyle('toastAction', tokens), { color: key.ink }]}
      >
        {undoLabel}
      </Text>
    </Pressable>
  );
}

/** The ink's right edge: from the top right corner in to the bottom. */
const TAIL_SHAPE = [
  [0, 0],
  [1, 0],
  [0, 1],
] as const;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  place: {
    position: 'absolute',
    left: space[3] + 2,
    right: space[3] + 2,
    bottom: space[8] + space[2],
  },
  // An Entry card's page: the card's inset and outline, clear above its bottom padding and tab bar.
  overCard: {
    left: space[3],
    right: space[3],
    bottom: space[6] + entryCardFrame.padding.bottom + entryCardFrame.tabBar.height + space[2],
  },
  face: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingLeft: space[3] + 2,
    paddingRight: space[5] + 2,
    paddingVertical: space[3] + 2,
  },
  body: { position: 'absolute', top: 0, bottom: 0, left: 0, right: TAIL },
  tail: { position: 'absolute', top: 0, right: 0 },
  message: { flex: 1 },
  plate: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
    paddingHorizontal: space[4],
    paddingVertical: space[3] + 2,
    borderRadius: plateToast.radius,
  },
  undo: {
    height: undoToast.undoHeight,
    paddingLeft: space[3],
    paddingRight: space[4] + 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
