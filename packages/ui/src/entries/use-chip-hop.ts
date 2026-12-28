import { chipHop } from '@slovo/core';
import { useEffect, useRef, useState } from 'react';

import { useReduceMotionKnown } from '../providers/useReduceMotion';
import { wordChipSignal } from '../tokens';
import {
  chipKey,
  chipKindOf,
  type WordChip,
  type WordChipsOnCard,
  type WordChipsSlot,
} from './word-chips';

/**
 * The Chip hop of a card: the one chip that hops, or lights up under Reduce
 * Motion, once in a visit after a second of rest (the Core's `chipHop`). A
 * visit lasts from when the card comes on screen until its page leaves it.
 * What makes the card `busy` stops the hop and starts the rest again.
 */
export function useChipHop({
  chips,
  hop,
  busy,
  phase,
}: {
  /** The chips drawn now, in their order on the card. */
  chips: readonly WordChip[];
  hop: WordChipsSlot['hop'] | undefined;
  busy: boolean;
  phase: 'waiting' | 'current' | 'leaving';
}): WordChipsOnCard['signalled'] {
  const [signalled, setSignalled] = useState<WordChipsOnCard['signalled']>();
  const hopped = useRef(false);
  const roll = useRef<number>(undefined);
  const reduceMotion = useReduceMotionKnown();
  if (signalled !== undefined && (busy || phase !== 'current')) setSignalled(undefined);

  useEffect(() => {
    if (phase !== 'waiting') return;
    hopped.current = false;
    roll.current = undefined;
  }, [phase]);

  const opened = hop?.opened;
  const ready = hop !== undefined && !busy && phase === 'current' && reduceMotion !== undefined;
  const last = hop?.last;
  const draw = hop?.roll;
  useEffect(() => {
    if (!ready || opened === undefined || last === undefined || draw === undefined) return;
    roll.current ??= draw();
    const drawn = roll.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = (restedMs: number) => {
      const next = chipHop({
        chips: chips.map(chipKindOf),
        last: last.current,
        opened,
        restedMs,
        busy: false,
        hoppedThisVisit: hopped.current,
        roll: drawn,
      });
      if (next.kind === 'none') return;
      if (next.kind === 'wait') {
        timer = setTimeout(() => {
          look(restedMs + next.ms);
        }, next.ms);
        return;
      }
      const chip = chips.find((one) => chipKindOf(one) === next.chip);
      if (chip === undefined) return;
      hopped.current = true;
      last.current = next.chip;
      setSignalled({ key: chipKey(chip), signal: reduceMotion ? 'glow' : 'hop' });
    };
    look(0);
    return () => {
      clearTimeout(timer);
    };
  }, [ready, opened, last, draw, chips, reduceMotion]);

  // Over, it is forgotten, so a chip drawn again on another tab does not play it again.
  useEffect(() => {
    if (signalled === undefined) return;
    const timer = setTimeout(() => {
      setSignalled(undefined);
    }, wordChipSignal.lasts);
    return () => {
      clearTimeout(timer);
    };
  }, [signalled]);
  return signalled;
}
