import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { AccessibilityActionEvent, AccessibilityActionInfo } from 'react-native';

/**
 * Where a page of the Feed stands in its life: `waiting` drawn off screen
 * beside the one in view; `current` the page the pager stands on, or the one
 * a turn heads for from its start; `leaving` the page a turn takes away,
 * still on screen until its motion ends.
 */
export type PagePhase = 'waiting' | 'current' | 'leaving';

/** The props that give an accessible element the page's VoiceOver actions. */
export interface TurnActions {
  readonly accessibilityActions: readonly AccessibilityActionInfo[];
  readonly onAccessibilityAction: (event: AccessibilityActionEvent) => void;
}

/**
 * A value the pager keeps on the UI thread, as a Reanimated shared value; this
 * module holds no Reanimated code, so the React Compiler keeps it.
 */
interface OnUI<T> {
  readonly value: T;
}

/** Where the pager stands towards the page, on the UI thread, so a page can start its motion there without a render. */
export interface PageMotion {
  /** Whether the page is in view: resting on screen, or partly there as a swipe moves it. */
  readonly inView: OnUI<boolean>;
  /** Resting on the page, heading for it after a swipe or turn, or away from it. */
  readonly towards: OnUI<'settled' | 'heading' | 'away'>;
}

/**
 * A page of the Feed, as the cards on it read it: one `VerticalPager` page,
 * or the one card of a screen with no pager, such as the Entry screen.
 */
export interface FeedPageState {
  readonly phase: PagePhase;
  /**
   * How the page's content came: by a `turn`, or `inPlace`, taking the place
   * of what the page showed while the pager stood on it, as a card that takes
   * the place of one the Feed dropped.
   */
  readonly came: 'turn' | 'inPlace';
  /** Whether the page is one of a pager's, current or not: a card's button that turns to the next card is only drawn there. */
  readonly inPager: boolean;
  /**
   * The VoiceOver actions that turn the page as a swipe would ("next",
   * "previous"), with a card's own ahead of them (`FeedPageActions`), as props
   * for an accessible element. None on a page that isn't current.
   */
  readonly turnActions: Partial<TurnActions>;
  /** Turns from the current page to the next in 300 ms. None on another page or the last. */
  readonly turnToNext: (() => void) | undefined;
  /** `turnToNext` as a worklet, for a gesture that turns the page on the UI thread in the frame its own motion starts. */
  readonly turnToNextOnUI: (() => void) | undefined;
  /** Turns the pager back to this page in 300 ms, from whichever page is current, as an undo does. None outside a pager. */
  readonly turnBackHere: (() => void) | undefined;
  /** None outside a pager. */
  readonly motion: PageMotion | undefined;
}

const NO_TURN_ACTIONS: Partial<TurnActions> = {};

/** The one card of a screen with no pager: current, and nothing to turn to. */
const ALONE: FeedPageState = {
  phase: 'current',
  came: 'turn',
  inPager: false,
  turnActions: NO_TURN_ACTIONS,
  turnToNext: undefined,
  turnToNextOnUI: undefined,
  turnBackHere: undefined,
  motion: undefined,
};

const FeedPageContext = createContext<FeedPageState>(ALONE);

/** The page the element is on. */
export function useFeedPage(): FeedPageState {
  return useContext(FeedPageContext);
}

/**
 * Puts the elements under it on a page in the given state: what the pager
 * does for each of its pages, and what a card's test does to set its phase.
 * What `page` leaves out is as on a screen with no pager.
 */
export function FeedPage({
  page,
  children,
}: {
  page: { readonly [K in keyof FeedPageState]?: FeedPageState[K] | undefined };
  children: ReactNode;
}) {
  const { phase, came, inPager, turnActions, turnToNext, turnToNextOnUI, turnBackHere, motion } =
    page;
  const value = useMemo(
    (): FeedPageState => ({
      phase: phase ?? ALONE.phase,
      came: came ?? ALONE.came,
      inPager: inPager ?? ALONE.inPager,
      turnActions: turnActions ?? ALONE.turnActions,
      turnToNext,
      turnToNextOnUI,
      turnBackHere,
      motion,
    }),
    [phase, came, inPager, turnActions, turnToNext, turnToNextOnUI, turnBackHere, motion],
  );
  return <FeedPageContext value={value}>{children}</FeedPageContext>;
}

/**
 * Adds a card's own VoiceOver actions, such as its Knowledge Marks, to the
 * page's `turnActions` under it, ahead of "next" and "previous". Outside a
 * pager the card's actions stand alone.
 */
export function FeedPageActions({
  actions,
  onAction,
  children,
}: {
  actions: readonly AccessibilityActionInfo[];
  onAction: (name: string) => void;
  children: ReactNode;
}) {
  const outer = useContext(FeedPageContext);
  const merged = useMemo((): FeedPageState => {
    if (actions.length === 0) return outer;
    const turns = outer.turnActions;
    return {
      ...outer,
      turnActions: {
        accessibilityActions: [...actions, ...(turns.accessibilityActions ?? [])],
        onAccessibilityAction(event) {
          const { actionName } = event.nativeEvent;
          if (actions.some((action) => action.name === actionName)) onAction(actionName);
          else turns.onAccessibilityAction?.(event);
        },
      },
    };
  }, [actions, onAction, outer]);
  return <FeedPageContext value={merged}>{children}</FeedPageContext>;
}
