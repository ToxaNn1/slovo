import { z } from 'zod';

import { createInTurn, createSubscribers } from '../in-turn';
import type { DueQuizPicksPort } from '../ports';
import type { MeaningQuiz } from '../knowledge/meaning-quiz';

/**
 * A question of the Due Quiz: a Word due for Review today, its Lemma written
 * with its Stress as a Word card writes it, the stressed vowels VoiceOver
 * names, and its three meanings.
 */
interface DueWordQuestion extends MeaningQuiz {
  readonly kind: 'word';
  readonly wordId: string;
  readonly lemma: string;
  readonly stressedVowels: readonly string[];
}

/** A question of the Due Quiz about an Own Word, written as the reader wrote it: it has no Stress. */
interface DueOwnWordQuestion extends MeaningQuiz {
  readonly kind: 'ownWord';
  readonly ownWordId: string;
  readonly text: string;
}

export type DueQuestion = DueWordQuestion | DueOwnWordQuestion;

/** The id of the Word or the Own Word asked, one of a kind among the questions. */
export const dueQuestionId = (question: DueQuestion): string =>
  question.kind === 'word' ? question.wordId : question.ownWordId;

/** A pick of the reader's not yet marked. */
export interface HeldPick {
  readonly question: DueQuestion;
  readonly option: number;
  /** What Analytics names the meanings by; empty for an Own Word and for a pick an older app held. */
  readonly keys: readonly string[];
}

const quiz = { meanings: z.array(z.string()), right: z.number().int() };

const HeldPicksSchema = z.array(
  z.object({
    question: z.union([
      z.object({ kind: z.literal('ownWord'), ownWordId: z.string(), text: z.string(), ...quiz }),
      z.object({
        // A pick held by an app before Own Words names no kind.
        kind: z.literal('word').default('word'),
        wordId: z.string(),
        lemma: z.string(),
        stressedVowels: z.array(z.string()),
        ...quiz,
      }),
    ]),
    option: z.number().int(),
    keys: z.array(z.string()).default([]),
  }),
);

/** The picks not yet marked, at most one for a Word, in the order picked. */
export interface HeldPicks {
  /** Holds the pick, in place of the one held for its Word. */
  hold(pick: HeldPick): void;
  /** Lets the picks of the ids go. */
  letGo(ids: ReadonlySet<string>): void;
  /**
   * Hands `mark` the picks held at the call, once every earlier call has
   * ended: those still held then, each as it was picked last. `mark` lets go
   * of what it marked; what it leaves stays held for the next call. Nothing
   * runs with nothing held.
   */
  keep(mark: (picks: readonly HeldPick[]) => Promise<void>): Promise<void>;
  /** Whether a `keep` not yet ended has a pick of the Word, so it is as good as answered. */
  isKeeping(id: string): boolean;
  /** Tells as a `keep` begins and ends. */
  subscribe(listener: () => void): () => void;
}

/** The picks not yet marked in memory; another port over what `get` gives is the next app run. */
export function createMemoryDueQuizPicks(kept?: string): DueQuizPicksPort {
  let picks = kept;
  return {
    get: () => picks,
    set(next) {
      picks = next;
    },
  };
}

/** The held picks of each port, shared by every composition over it, so one reopened never marks a pick again that the one before is marking. */
const opened = new WeakMap<DueQuizPicksPort, HeldPicks>();

/** The picks the port holds. */
export function heldPicksOf(port: DueQuizPicksPort): HeldPicks {
  const before = opened.get(port);
  if (before !== undefined) return before;
  const picks = openHeldPicks(port);
  opened.set(port, picks);
  return picks;
}

function openHeldPicks(port: DueQuizPicksPort): HeldPicks {
  const inTurn = createInTurn();
  const subscribers = createSubscribers();
  /** The ids each `keep` not yet ended was called with. */
  const keeping = new Set<ReadonlySet<string>>();

  /** The picks in the port; none when they can't be read. */
  function read(): readonly HeldPick[] {
    const kept = port.get();
    if (kept === undefined) return [];
    try {
      return HeldPicksSchema.safeParse(JSON.parse(kept)).data ?? [];
    } catch {
      return [];
    }
  }
  const without = (ids: ReadonlySet<string>) =>
    read().filter(({ question }) => !ids.has(dueQuestionId(question)));

  return {
    hold(pick) {
      port.set(JSON.stringify([...without(new Set([dueQuestionId(pick.question)])), pick]));
    },
    letGo(ids) {
      port.set(JSON.stringify(without(ids)));
    },
    async keep(mark) {
      const ids = new Set(read().map(({ question }) => dueQuestionId(question)));
      if (ids.size === 0) return;
      keeping.add(ids);
      subscribers.tell();
      try {
        await inTurn(async () => {
          const held = read().filter(({ question }) => ids.has(dueQuestionId(question)));
          if (held.length > 0) await mark(held);
        });
      } finally {
        keeping.delete(ids);
        subscribers.tell();
      }
    },
    isKeeping: (id) => [...keeping].some((ids) => ids.has(id)),
    subscribe: subscribers.subscribe,
  };
}
