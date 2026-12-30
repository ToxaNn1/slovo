import type { Clock, FeedCard, LocalDate, ReaderPlace } from '@slovo/core';
import type { VerticalPagerHandle } from '@slovo/ui';
import { useIsFocused } from 'expo-router';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from 'react';

import { useComposition } from '../composition';
import { useInForeground } from '../foreground/in-foreground';
import { keep } from '../keep';
import { prefetchAhead } from '../media/shell-media';
import { useSubscribed } from '../opening';
import { useShell } from '../shell-value';
import { wordIdsAhead } from './feed-ahead';

/** The Feed as the pager shows it: a page for each of its cards. */
export interface FeedState {
  readonly cards: readonly FeedCard[];
  /** The local day the Feed's header says: the day the composition turned to last. */
  readonly today: LocalDate;
  /** Whether the Feed is in sight: its tab focused, the app in the foreground and nothing over it. */
  readonly inSight: boolean;
  /** The position of the card the Feed opens on. */
  readonly startPosition: number;
  /** Tells the Feed which card is on screen now. */
  readonly onCardChange: (position: number) => void;
  /**
   * Opens a Correction the Word card at `position` links, as the card right
   * after it, and turns the pager to it once it is drawn.
   */
  readonly openCorrection: (position: number, correctionId: string) => void;
  /** Keeps the option the reader picked on the Quick Question at `position`. */
  readonly answerQuickQuestion: (position: number, option: number) => void;
  /** Keeps the meaning the reader picked first on the Yesterday quiz at `position`. */
  readonly answerYesterday: (position: number, option: number) => void;
  /** Gives the Yesterday that does not fit under the Weekly Recap at `position` a page of its own. */
  readonly splitYesterday: (position: number) => void;
  /** «Готово»: folds the Weekly Recap at `position` away for its week. */
  readonly foldWeeklyRecap: (position: number) => void;
  /** «Повернути»: brings back the Weekly Recap folded this session, also when its page left the Feed. */
  readonly restoreWeeklyRecap: () => void;
}

/**
 * The Feed of the session's Core composition, on the pager that shows it.
 * `place`, the Reader's Place, decides which page the pager shows: the hook
 * only tells it what the renderer knows, the pager laid out and drawn with
 * the Feed's cards and whether it is in sight, the pager gone, and the pages
 * the reader turns to. Out of focus the Feed waits in a hidden Activity,
 * and back in sight its effects tell the place again.
 */
export function useFeed(
  pager: RefObject<VerticalPagerHandle | null>,
  {
    clock,
    place,
    voice,
  }: {
    /** The clock the landing on today's Word of the Day goes by. */
    clock: Clock;
    /** The Reader's Place, which moves the pager and lands on today's Word of the Day. */
    place: ReaderPlace;
    /** The reader's Narrator Voice, which the Feed downloads its media ahead in. */
    voice: string;
  },
): FeedState {
  const { feed, onboarding } = useComposition();
  const shell = useShell();
  const cards = useSubscribed(feed, (open) => open.cards);
  const today = useSubscribed(feed, (open) => open.today);
  const focused = useIsFocused();
  const inForeground = useInForeground();
  const covered = useSubscribed(onboarding, ({ state }) => state.status === 'open');
  const inSight = focused && !covered && inForeground;
  // A turn goes straight to the reader's place: a swipe re-renders the
  // screen only when the Feed's cards change.
  const onCardChange = useCallback(
    (to: number) => {
      place.turn(to);
    },
    [place],
  );
  // Kept from render to render, so the Feed's pages re-render only when their card changes.
  const openCorrection = useCallback(
    (position: number, correctionId: string) => {
      void keep('the Feed state', feed.openLinkedCorrection(position, correctionId)).then(
        (opened) => {
          if (opened !== undefined) place.askTurn(opened);
        },
      );
    },
    [feed, place],
  );

  const answerQuickQuestion = useCallback(
    (position: number, option: number) => {
      void keep('the answer to the Quick Question', feed.answerQuickQuestion(position, option));
    },
    [feed],
  );

  const answerYesterday = useCallback(
    (position: number, option: number) => {
      void keep('the answer to Yesterday', feed.answerYesterday(position, option));
    },
    [feed],
  );

  const splitYesterday = useCallback(
    (position: number) => {
      void keep('the page of Yesterday', feed.splitYesterday(position));
    },
    [feed],
  );
  const foldWeeklyRecap = useCallback(
    (position: number) => {
      void keep('the folded Weekly Recap', feed.foldWeeklyRecap(position));
    },
    [feed],
  );
  const restoreWeeklyRecap = useCallback(() => {
    void keep('the Weekly Recap brought back', feed.restoreWeeklyRecap());
  }, [feed]);

  // Each draw tells the place the pager laid out, before the screen is
  // painted, so a Feed that comes into sight for a landing, such as from the
  // Dashboard's «Ще про слово →», opens on the Word of the Day card, never on
  // the card the reader left with a jump to it after; then the pager drawn.
  // The place keeps the order and tells each change once, so a return from
  // the hidden Activity over the same cards wakes none of its listeners (app
  // pass 06.12). An ask of the place, a turn or a landing, draws again.
  useSyncExternalStore(place.subscribe, place.drawAsked);
  useLayoutEffect(() => {
    place.laidOut({ feed, pager: pager.current }, clock);
  });
  useEffect(() => {
    place.drawn({ feed, cards, pager: pager.current, inSight });
  });
  // Out of focus the Feed waits in a hidden Activity, out of sight.
  useEffect(() => place.left, [place]);
  // The card in front of the reader, a new one the Feed got ready after it,
  // and a Narrator Voice the reader chose download the media of the Words
  // ahead (ADR 0099).
  // A download asked for the same Words again, such as when the Feed comes back
  // in sight and its effects mount again, is skipped.
  const prefetched = useRef<{ readonly shell: typeof shell; readonly ahead: string }>(undefined);
  useEffect(() => {
    const prefetch = () => {
      const position = place.positionInFront();
      if (position === undefined) return;
      const wordIds = wordIdsAhead(feed.cards, position);
      const ahead = `${voice} ${wordIds.join(' ')}`;
      if (prefetched.current?.shell === shell && prefetched.current.ahead === ahead) return;
      prefetched.current = { shell, ahead };
      void keep('the media ahead', prefetchAhead(shell, wordIds, voice));
    };
    prefetch();
    return place.subscribe(prefetch);
  }, [place, feed, shell, voice]);

  return {
    cards,
    today,
    inSight,
    startPosition: feed.startPosition,
    onCardChange,
    openCorrection,
    answerQuickQuestion,
    answerYesterday,
    splitYesterday,
    foldWeeklyRecap,
    restoreWeeklyRecap,
  };
}
