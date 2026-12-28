import type { TrackedUserState, WordChipKind } from '@slovo/core';
import { createWordChipsOpened, type AnyEntryCard } from '@slovo/core';
import type { WordChipsSlot } from '@slovo/ui';
import { useIsFocused } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { logError } from '../diagnostics/log';
import { useEditionInEffect } from '../edition/remote-switches';
import { useInForeground } from '../foreground/in-foreground';
import { keep } from '../keep';
import { useShell } from '../shell-value';
import { useIsPronounced } from './pronunciation-button';
import { CardBackOf } from './word-chip-back';

/** The kind of the chip that hopped last in this app run, for every card together. */
const lastHopped: { current: WordChipKind | undefined } = { current: undefined };

const roll = () => Math.random();

/** The count of opened Word Chips as every card on the device reads it. */
interface OpenedCount {
  readonly read: () => number | undefined;
  readonly subscribe: (listener: () => void) => () => void;
  readonly add: () => void;
}

function createOpenedCount(userState: TrackedUserState): OpenedCount {
  const opened = createWordChipsOpened({ userState });
  const listeners = new Set<() => void>();
  let count: number | undefined;
  const refresh = async () => {
    count = await opened.count();
    for (const listener of listeners) listener();
  };
  refresh().catch((error: unknown) => {
    logError('Could not read the opened Word Chips', error);
  });
  return {
    read: () => count,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add: () => {
      void keep('the opened Word Chips', opened.markOpened().then(refresh));
    },
  };
}

const counts = new WeakMap<TrackedUserState, OpenedCount>();

/** One count per open user state, so a chip opened on one card tells the next ones. */
function openedCountOf(userState: TrackedUserState): OpenedCount {
  const known = counts.get(userState);
  if (known !== undefined) return known;
  const made = createOpenedCount(userState);
  counts.set(userState, made);
  return made;
}

const noSubscription = () => () => undefined;

/** How many Word Chips were opened here, once read, and how to count one more; not read while `on` is false. */
function useOpenedCount(on: boolean) {
  const { userState } = useShell();
  const [count, setCount] = useState<OpenedCount>();
  useEffect(() => {
    if (!on) return;
    let active = true;
    userState
      .opened()
      .then((opened) => {
        if (active) setCount(openedCountOf(opened));
      })
      .catch((error: unknown) => {
        logError('Could not read the opened Word Chips', error);
      });
    return () => {
      active = false;
    };
  }, [on, userState]);
  const opened = useSyncExternalStore(count?.subscribe ?? noSubscription, () => count?.read());
  return { opened, add: count?.add };
}

/**
 * The Word Chips of a Word's card, wherever the card appears, while
 * `wordChips` is on in effect: the Card back of each, from what the phone
 * holds, and what the Chip hop goes by.
 */
export function useWordChipsSlot(card: AnyEntryCard): WordChipsSlot | undefined {
  const edition = useEditionInEffect();
  const on = card.kind === 'word' && edition.isFeatureEnabled('wordChips');
  const { opened, add } = useOpenedCount(on);
  const focused = useIsFocused();
  const inForeground = useInForeground();
  const pronounced = useIsPronounced(card.entryId);
  if (!on) return undefined;
  const { model } = card;
  return {
    renderBack: (chip, calls) => <CardBackOf card={model} chip={chip} {...calls} />,
    onOpened: () => add?.(),
    ownWords: edition.isFeatureEnabled('ownWords'),
    hop: { opened, held: !focused || !inForeground || pronounced, last: lastHopped, roll },
  };
}
