import type { AnyEntryCard } from '@slovo/core';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, type HostInstance } from 'react-native';

import { CardRestProvider, type RestHold } from '../primitives/card-rest';
import { useFeedPage } from '../primitives/FeedPage';
import { useSheetOnScreen } from '../primitives/sheets-on-screen';
import { useSwipeDemo } from './swipe-demo';
import { useChipHop } from './use-chip-hop';
import {
  CardTurnContext,
  WordChipsContext,
  type CardTurnState,
  type WordChip,
  type WordChipsOnCard,
  type WordChipsSlot,
} from './word-chips';

/**
 * Holds the Word Chips of the card under it: which one turned the card, which
 * are drawn and which one hops. A card with no chips is drawn as it is. The
 * card is front up again once its page leaves the screen, and when another
 * Entry takes its place.
 */
export function WordChipStage({
  card,
  chips,
  children,
}: {
  card: AnyEntryCard;
  /** None while the switch is off, for a card of another kind and for the closed Word of the Day. */
  chips: WordChipsSlot | undefined;
  children: ReactNode;
}) {
  const { phase } = useFeedPage();
  const [opened, setOpened] = useState<{ readonly entryId: string; readonly chip: WordChip }>();
  if (
    opened !== undefined &&
    (phase === 'waiting' || opened.entryId !== card.entryId || chips === undefined)
  )
    setOpened(undefined);
  const chip = opened?.chip;
  /** From a chip's tap until the turn back is over; off screen the card is front up at once. */
  const [away, setAway] = useState(false);
  if (chip !== undefined && !away) setAway(true);
  if (chip === undefined && away && (phase === 'waiting' || chips === undefined)) setAway(false);

  const [holds, setHolds] = useState<ReadonlySet<RestHold>>(NO_HOLDS);
  const holdRest = useCallback((hold: RestHold, on: boolean) => {
    setHolds((now) => {
      if (now.has(hold) === on) return now;
      const next = new Set(now);
      if (on) next.add(hold);
      else next.delete(hold);
      return next;
    });
  }, []);

  const [drawn, setDrawn] = useState<readonly { readonly chip: WordChip }[]>([]);
  const join = useCallback((one: WordChip) => {
    const joined = { chip: one };
    setDrawn((now) => [...now, joined]);
    return () => {
      setDrawn((now) => now.filter((other) => other !== joined));
    };
  }, []);
  const onCard = useMemo(() => drawn.map(({ chip: one }) => one), [drawn]);

  const sheet = useSheetOnScreen();
  const demo = useSwipeDemo() !== undefined;
  const signalled = useChipHop({
    chips: onCard,
    hop: chips?.hop,
    busy: holds.size > 0 || chip !== undefined || sheet || demo || chips?.hop.held === true,
    phase,
  });

  const opener = useRef<HostInstance>(undefined);
  const { entryId } = card;
  const onOpened = chips?.onOpened;
  const ownWords = chips?.ownWords;
  const renderBack = chips?.renderBack;
  const chipsOnCard = useMemo(
    (): WordChipsOnCard | undefined =>
      ownWords === undefined
        ? undefined
        : {
            ownWords,
            open: (one, from) => {
              opener.current = from;
              setOpened({ entryId, chip: one });
              onOpened?.();
            },
            join,
            signalled,
          },
    [ownWords, onOpened, entryId, join, signalled],
  );
  const turn = useMemo(
    (): CardTurnState | undefined =>
      renderBack === undefined
        ? undefined
        : {
            chip,
            frontUp: !away,
            close: () => {
              setOpened(undefined);
            },
            onTurnedBack: () => {
              setAway(false);
              if (opener.current !== undefined)
                AccessibilityInfo.sendAccessibilityEvent(opener.current, 'focus');
              opener.current = undefined;
            },
            renderBack,
          },
    [renderBack, chip, away],
  );

  return (
    <CardRestProvider value={holdRest}>
      <CardTurnContext value={turn}>
        <WordChipsContext value={chipsOnCard}>{children}</WordChipsContext>
      </CardTurnContext>
    </CardRestProvider>
  );
}

const NO_HOLDS: ReadonlySet<RestHold> = new Set();
