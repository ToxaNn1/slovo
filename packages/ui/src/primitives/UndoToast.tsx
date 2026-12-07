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
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useEdition } from '../providers/EditionProvider';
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
} from '../tokens';
import { systemSchedule } from '../providers/system-schedule';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { useReduceMotionAskedAfresh } from '../providers/useReduceMotion';
import { useFeedPage } from './FeedPage';
import { Wedge } from './Wedge';
import { WholeWordsText } from './WholeWordsText';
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
/** The plate sinks back as it fades out. */
const PLATE_OUT = {
  duration: plateToast.leaves,
  easing: bezier(motion.plateToast.easing),
  reduceMotion: ReduceMotion.Never,
};
/** A toast's height on one line with its undo button: the room a toast below a card's content needs. */
const TOAST_HEIGHT = 2 * (space[3] + 2) + undoToast.undoHeight;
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

/**
 * The views of a card a toast raised over it measures: the card's outline
 * and, on a card without a tab bar, what the reader acts on, such as a Quick
 * Question's options.
 */
interface CardAnchor {
  card: HostInstance | null;
  content: HostInstance | null;
}

/**
 * Where a toast over a card sits on its screen: the card's width, at its
 * foot, or on a card without a tab bar below what the reader acts on.
 */
type OverCardPlace =
  | { readonly left: number; readonly width: number; readonly bottom: number }
  | { readonly left: number; readonly width: number; readonly top: number };

/** Hears which card is on the pager's current page: a toast raised over a card goes over that one. */
type CurrentCard = (anchor: CardAnchor, current: boolean) => void;

const UndoToastContext = createContext<
  ((toast: ToastContent, anchor: CardAnchor | undefined) => void) | undefined
>(undefined);
const CurrentCardContext = createContext<CurrentCard | undefined>(undefined);
const OverCardContext = createContext<CardAnchor | undefined>(undefined);

/**
 * Wraps each page of a `VerticalPager`, the Feed's or a list's Feed's: a
 * toast the actions of the card on it raise spans the card. On an Entry card it sits at the card's foot
 * (owner, 06.12); on a card without one, such as a Quick Question, it sits
 * below what the reader acts on, or over the card's top when there is no
 * room. A toast raised over a card the pager then turns away from, such as a
 * side swipe's, goes over the card on the page the pager stands on. A toast
 * raised elsewhere on that screen, such as by the Weekly Recap's page, keeps
 * the usual place.
 */
export function OverCardToasts({ children }: { children: ReactNode }) {
  const [anchor] = useState(newAnchor);
  const currentCard = useContext(CurrentCardContext);
  const { inPager, phase } = useFeedPage();
  const current = phase === 'current';
  useEffect(() => {
    if (!inPager || currentCard === undefined) return;
    currentCard(anchor, current);
    return () => {
      currentCard(anchor, false);
    };
  }, [anchor, current, currentCard, inPager]);
  return <OverCardContext value={anchor}>{children}</OverCardContext>;
}

/** The anchor, if the card on its page gave its frame (`useOverCardFrameRef`). */
function framed(anchor: CardAnchor | undefined): CardAnchor | undefined {
  return anchor?.card === null ? undefined : anchor;
}

function newAnchor(): CardAnchor {
  return { card: null, content: null };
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
 * The ref for what the reader acts on in a card without a tab bar, such as a
 * Quick Question's options, which a toast over the card stays clear of; none
 * outside a pager's page.
 */
export function useOverCardContentRef(): ((node: HostInstance | null) => void) | undefined {
  const anchor = useContext(OverCardContext);
  return useCallback(
    (node: HostInstance | null) => {
      if (anchor !== undefined) anchor.content = node;
    },
    [anchor],
  );
}

/**
 * Wraps a card with no tab bar whose page it fills, such as a Feed Notice: a
 * toast raised over another card that lands on it keeps clear of all of it
 * and sits over the top of its page. It fills its place as the card it wraps
 * would.
 */
export function ClearOfToasts({ children }: { children: ReactNode }) {
  const frameRef = useOverCardFrameRef();
  const contentRef = useOverCardContentRef();
  return (
    <View
      ref={(node) => {
        frameRef?.(node);
        contentRef?.(node);
      }}
      style={styles.fill}
    >
      {/* A toast the card raises itself, such as the Weekly Recap's, keeps the usual place (review 1128). */}
      <OverCardContext value={undefined}>{children}</OverCardContext>
    </View>
  );
}

/**
 * Measures where a toast over a card goes on the provider's view, by layout,
 * so a page still turning or a card still flying puts it where the card rests:
 * the card's outline across, at the card's foot. On a card without a tab bar
 * it goes below what the reader acts on while it fits above the screen's
 * usual toast room, and over the card's top when it doesn't.
 */
function placeOverCard(
  anchor: CardAnchor,
  host: HostInstance | null,
  hostHeight: number,
  onPlaced: (place: OverCardPlace) => void,
) {
  const { card, content } = anchor;
  if (host === null || card === null) return;
  card.measureLayout(
    host,
    (left, top, width, height) => {
      if (content !== null) {
        const overTop = () => {
          onPlaced({ left, width, top: top + space[2] });
        };
        content.measureLayout(
          host,
          (_x, contentTop, _width, contentHeight) => {
            const below = contentTop + contentHeight + space[2];
            if (below + TOAST_HEIGHT <= hostHeight - styles.place.bottom)
              onPlaced({ left, width, top: below });
            else overTop();
          },
          overTop,
        );
        return;
      }
      onPlaced({ left, width, bottom: hostHeight - (top + height) + space[2] });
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
  /** The card on the pager's current page, once that card gave its frame. */
  const currentCard = useRef<CardAnchor>(undefined);
  const hearCurrentCard = useCallback<CurrentCard>((anchor, current) => {
    if (current) currentCard.current = anchor;
    else if (currentCard.current === anchor) currentCard.current = undefined;
  }, []);
  const show = useCallback((content: ToastContent, raisedOver: CardAnchor | undefined) => {
    lastId.current += 1;
    const id = lastId.current;
    // A side swipe's toast comes once the next card is in: it goes over that card, not the one that left.
    // A page whose card gave no frame, such as the end of the cycle, takes no part.
    const anchor =
      raisedOver === undefined ? undefined : (framed(currentCard.current) ?? raisedOver);
    setToast({ id, content, overCard: anchor?.content === null });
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
      <CurrentCardContext value={hearCurrentCard}>
        <CloseUndoToastContext value={close}>
          <View
            ref={host}
            testID="undo-toast-screen"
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
 * The ink wedge toast from the design, for 4 s: a red mark, the message in
 * the background colour on the ink, the left corners round and the right edge
 * slanting in. It comes in from the left, straightening as it comes. The
 * plate toast of board 09 rises 30 pt from below as it fades in, for 3.2 s,
 * then sinks back as it fades out and keeps its place a moment longer, so a
 * late tap meant for its action never opens the row under it. A toast with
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
  /** Whether the plate is sinking away on time. */
  const [leaving, setLeaving] = useState(false);
  function close() {
    onDismiss(id);
  }
  const closeEvent = useEffectEvent(close);
  // Read when the toast comes in; a later change of Reduce Motion moves nothing.
  const plate = 'look' in content;
  const comeIn = useEffectEvent(() => {
    shown.value = withTiming(1, reduceMotion ? REDUCED_FADE : plate ? PLATE_IN : SLIDE_IN);
  });
  const hasAction = 'onUndo' in content || (plate && content.action !== undefined);
  const lasts = plate ? plateToast.lasts : 'brief' in content ? BRIEF_TOAST_MS : TOAST_MS;
  const timeOut = useEffectEvent(() => {
    if (plate) setLeaving(true);
    else close();
  });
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
    shown.value = withTiming(0, reduceMotion ? REDUCED_FADE : PLATE_OUT);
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
        if (!screenReader || !hasAction) {
          cancel = schedule(() => {
            timeOut();
          }, lasts);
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
    // Its action stays live while it sinks and holds, so a late tap undoes instead of opening what lies under it.
    return schedule(() => {
      closeEvent();
    }, plateToast.leaves + plateToast.holds);
  }, [leaving, schedule]);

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
        place !== undefined &&
          ('top' in place
            ? { ...place, right: undefined, bottom: undefined }
            : { ...place, right: undefined }),
        inStyle,
      ]}
    >
      {plate ? (
        <PlateFace
          content={content}
          messageRef={messageRef}
          onAction={close}
          countdown={countdown}
        />
      ) : (
        <ToastFace message={content.message} messageRef={messageRef} countdown={countdown}>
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
      {countdown !== undefined && (
        <View style={[styles.countdownTrack, { left: round }]}>{countdown}</View>
      )}
      <Wedge points={wedges.band} color={colors.accent} {...undoToast.mark} />
      <Text
        {...roleTextSize('toast')}
        ref={messageRef}
        testID="undo-toast-message"
        {...voice}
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
 * round, the message in the key cream, and the action, if any, in red
 * capitals at the end; the action runs, then the toast closes. On the dark
 * Theme, whose background is near the ink, the plate takes the raised dark
 * surface and a hairline edge, so it never melts into the screen.
 */
function PlateFace({
  content,
  messageRef,
  onAction,
  countdown,
}: {
  content: PlateToastContent;
  messageRef: Ref<HostInstance>;
  onAction: () => void;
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
          text={withQuotesHeld(content.message)}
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
          onPress={() => {
            action.onPress();
            onAction();
          }}
          hitSlop={space[3]}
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
        {...roleTextSize('toastAction')}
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
  // An Entry card's page: the card's inset and outline, at the card's foot.
  overCard: {
    left: space[3],
    right: space[3],
    bottom: space[6] + space[2],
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
    overflow: 'hidden',
  },
  // The countdown runs along the toast's foot; its track places it, the bar inside shrinks to its left end.
  countdownTrack: {
    position: 'absolute',
    bottom: 0,
    right: TAIL,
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
