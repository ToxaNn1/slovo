import type { AskableEntry, EligibleOfKind } from '../entries/entries';
import type { Knowledge } from '../knowledge/knowledge';
import type { OwnWord } from '../own-words/own-words';
import type { Random } from '../ports';
import type { History } from '../saved/history';
import { entriesIn, roundsIn, wellFormed } from './answer-forms';
import {
  type GameEdition,
  type GameMode,
  type GameModeRefusal,
  type RoundContent,
} from './game-mode';
import {
  createRarityQueue,
  leastRareFirst,
  placesFor,
  rarityRamp,
  withinTop,
  type RarityQueue,
} from './rarity-ramp';
import { shuffled } from '../shuffled';
import type { TextComparison } from '../text/text-comparison';

/** How many Rounds a Game has, in a Game Mode that sets no Round limit of its own. */
export const GAME_ROUNDS = 15;

/** How many Rounds a Game in the mode has at most; none in a mode with no Round limit. */
export const roundLimitOf = ({ roundLimit = GAME_ROUNDS }: GameMode): number | undefined =>
  roundLimit === 'none' ? undefined : roundLimit;

/**
 * How many Rounds a Game in the mode starts with, and so how many eligible
 * Entries the mode needs: its Round limit, or `GAME_ROUNDS` without one.
 */
const roundsToPlanOf = (mode: GameMode): number => roundLimitOf(mode) ?? GAME_ROUNDS;

/** How many Rounds of a Game, at most, ask about Entries the reader is weak on. */
const WEAK_ROUNDS = 5;

/** A Round of the Game in play, with the Entry it asks about. */
export interface PlannedRound {
  readonly entry: AskableEntry;
  readonly content: RoundContent;
}

/** The Rounds a Game Mode makes, or why it can't make them. */
export type RoundPlan =
  { readonly rounds: readonly PlannedRound[] } | { readonly refusal: GameModeRefusal };

/**
 * Plans `count` Rounds of the mode, each pair of a grid counted, by default
 * the ones a Game in it starts with (`roundsToPlanOf`), each asking about
 * another eligible Entry than the ones `asked` (in a mode with no Round
 * limit, then about them again), the first of them the Game's Round
 * `from`, by default its first; or says why the mode can't make them.
 */
export type RoundPlanner = (
  mode: GameMode,
  ofKind: EligibleOfKind<AskableEntry>,
  count?: number,
  asked?: ReadonlySet<string>,
  from?: number,
) => RoundPlan;

/** The Entries the plan would ask after an answer, in order, and the ids of those asked because the reader is weak on them. */
interface Next {
  readonly next: readonly AskableEntry[];
  readonly weakNext: ReadonlySet<string>;
}

/**
 * The Entries after an answer, worked out only when a mode reads them, and
 * once: most modes never do, so a try of an answer the mode makes no Round
 * of costs no pass over every eligible Entry.
 */
type NextOf = () => Next;

/** The value, made on its first read and kept. */
function once<T>(make: () => T): () => T {
  let made: { readonly value: T } | undefined;
  return () => {
    made ??= { value: make() };
    return made.value;
  };
}

/** Whether at least `count` of the items pass the test, checking no more than it takes: none when there are fewer items. */
function enough<T>(items: readonly T[], test: (item: T) => boolean, count: number): boolean {
  if (items.length < count) return false;
  let passed = 0;
  for (const item of items) {
    if (passed >= count) break;
    if (test(item)) passed += 1;
  }
  return passed >= count;
}

/**
 * The answers with their kinds taking turns, each kind in the order given,
 * the kinds in the order they first come; a kind with none left gives way
 * to the others.
 */
function inTurns(answers: readonly AskableEntry[]): AskableEntry[] {
  const byKind = new Map<string, AskableEntry[]>();
  for (const answer of answers) {
    const ofKind = byKind.get(answer.kind);
    if (ofKind === undefined) byKind.set(answer.kind, [answer]);
    else ofKind.push(answer);
  }
  const turns: AskableEntry[] = [];
  for (let turn = 0; turns.length < answers.length; turn += 1) {
    for (const ofKind of byKind.values()) {
      const answer = ofKind[turn];
      if (answer !== undefined) turns.push(answer);
    }
  }
  return turns;
}

/** A Round as a Game Mode built it, checked to have exactly one right answer in its form and no more than `upTo` Rounds. */
function checkedRound(mode: GameMode, round: RoundContent, upTo: number): RoundContent {
  if (!wellFormed(round)) {
    throw new Error(
      `The Game Mode «${mode.id}» built a «${round.form}» Round without one right answer`,
    );
  }
  if (roundsIn(round) > upTo) {
    throw new Error(`The Game Mode «${mode.id}» built more than the ${String(upTo)} Rounds left`);
  }
  return round;
}

/**
 * Makes the `RoundPlanner` of the Game over History and the Knowledge Marks,
 * for `openGame`. Up to `WEAK_ROUNDS` Rounds of a Game, in every mode, ask
 * about eligible Entries the reader is weak on, marked Unknown or due for
 * Review; the Rounds already `asked` about such Entries
 * count. They take places drawn at random among the first `GAME_ROUNDS`
 * Rounds a plan makes, so no two Games start alike; every Round is
 * built at its own place, and a weak Round the mode cannot build at its
 * place moves to the next one; when the Round that ends the plan would leave
 * such an Entry out, the Round asks about it instead. The others ask first about the pool, the eligible
 * Entries in History when at least `GAME_ROUNDS` of them make a Round (a
 * place name makes none), else every eligible one; should the pool
 * make too few fair Rounds, the other eligible Entries fill in, the weak ones
 * left over last. The Rounds grow harder: the first third of a Game asks
 * Entries of rarity 1 and 2, the second up to 3, the last up to 4 in two
 * Rounds of every five, any at the last Round planned when it is one of them,
 * and up to 3 in the others, and a reader
 * below Level 5 none of rarity 4 or 5 at all, weak ones included; an Entry in
 * the wanted rarity but not in History goes before a rarer one that is in it.
 * Only when too few such Entries are left, the weak ones past their five
 * Rounds included, does a Round ask a rarer one, the least rare first. Each pair of a pairs grid counts as a Round. In a mode with
 * no Round limit, once a Game under way has asked about every eligible Entry,
 * the rest of its Rounds ask about them again, reshuffled. In a mode whose
 * Rounds take turns, the kinds of Entry take turns within the weak Entries
 * and within the rest, the pool first in each kind. Own Words come only beside
 * Entries, in the grids of «Пари». The one place that
 * decides whether a mode can start: its offer and a start both come from it,
 * so they always agree.
 */
export function createRoundPlanner(deps: RoundPlannerDeps): RoundPlanner {
  const planning = createRoundPlanning(deps);
  return (mode, ofKind, count = roundsToPlanOf(mode), asked = new Set(), from = 1) => {
    if ('refusal' in ofKind) return ofKind;
    const rounds: PlannedRound[] = [];
    const steps = planning(mode, ofKind, count, asked, from);
    for (let step = steps.next(); ; step = steps.next()) {
      if (step.done === true) return step.value ? { rounds } : { refusal: 'too-few-entries' };
      rounds.push(step.value);
    }
  };
}

/** Plans as a `RoundPlanner` does, giving the app its turn between the Rounds. */
export type RoundPlannerInTurns = (
  mode: GameMode,
  ofKind: EligibleOfKind<AskableEntry>,
) => Promise<ReturnType<RoundPlanner>>;

/**
 * Makes the `RoundPlannerInTurns` over the same plan as `createRoundPlanner`,
 * for the offers of every mode, planned while the reader uses the app.
 */
export function createRoundPlannerInTurns(
  deps: RoundPlannerDeps,
  takeTurns: () => Promise<void>,
): RoundPlannerInTurns {
  const planning = createRoundPlanning(deps);
  return async (mode, ofKind) => {
    if ('refusal' in ofKind) return ofKind;
    const rounds: PlannedRound[] = [];
    const steps = planning(mode, ofKind, roundsToPlanOf(mode), new Set(), 1);
    for (;;) {
      await takeTurns();
      const step = steps.next();
      if (step.done === true) return step.value ? { rounds } : { refusal: 'too-few-entries' };
      rounds.push(step.value);
    }
  };
}

/**
 * The Rounds of a Game about to start in the mode, as `createRoundPlanner`
 * plans them: the first built at once, every later one only when first read,
 * so a start costs the first Round alone. Nothing when the mode can't make
 * its first Round.
 */
export interface LaterRounds {
  readonly first: PlannedRound;
  /** The planned Round at the place, from 0, built with every one before it on its first read; nothing past the last the mode makes. */
  at(place: number): PlannedRound | undefined;
}

/** Plans the Rounds of a Game about to start, see `LaterRounds`; or says why the mode can't make them. */
export type StartPlanner = (
  mode: GameMode,
  ofKind: EligibleOfKind<AskableEntry>,
) => LaterRounds | { readonly refusal: GameModeRefusal };

/** Makes the `StartPlanner` over the same plan as `createRoundPlanner`. */
export function createStartPlanner(deps: RoundPlannerDeps): StartPlanner {
  const planning = createRoundPlanning(deps);
  return (mode, ofKind) => {
    if ('refusal' in ofKind) return ofKind;
    const steps = planning(mode, ofKind, roundsToPlanOf(mode), new Set(), 1);
    const built: PlannedRound[] = [];
    let ended = false;
    const at = (place: number): PlannedRound | undefined => {
      while (!ended && built.length <= place) {
        const step = steps.next();
        if (step.done === true) ended = true;
        else built.push(step.value);
      }
      return built[place];
    };
    const first = at(0);
    return first === undefined ? { refusal: 'too-few-entries' } : { first, at };
  };
}

/** How many of a list's Entries a List Game needs the mode to ask about, at least. */
export const LIST_GAME_MIN = 5;

/**
 * Whether a Game in the mode can be a List Game: one with a Round limit and
 * no time limit, so it ends once it has asked the list. «Виживання» and «На
 * час» never are.
 */
export const listable = (mode: GameMode): boolean =>
  roundLimitOf(mode) !== undefined && mode.timeLimit === undefined;

/**
 * The Rounds of a List Game in the mode, and the mode as the Game plays it:
 * asking only the list's eligible Entries, its Round limit as many of them as
 * it can ask, `GAME_ROUNDS` at most. Its Distractors still come from every
 * eligible Entry. Or why it can't start: a mode with no Round limit or with a
 * time limit, or one that can ask fewer than `LIST_GAME_MIN` of the list.
 */
export type ListPlan =
  | { readonly mode: GameMode; readonly rounds: readonly PlannedRound[] }
  | { readonly refusal: GameModeRefusal };

/** Plans a List Game, see `ListPlan`. */
export type ListPlanner = (
  mode: GameMode,
  ofKind: EligibleOfKind<AskableEntry>,
  list: ReadonlySet<string>,
) => ListPlan;

/** Whether the mode asks about the Entry in a List Game of the list. */
const asksOfList =
  (mode: GameMode, list: ReadonlySet<string>, edition: GameEdition) => (entry: AskableEntry) =>
    list.has(entry.id) && (mode.asks?.(entry, edition) ?? true);

/** The Rounds the mode makes of the list's eligible Entries, each asked first, one by one as they are read. */
function createListRounds({ random, edition, comparison }: RoundPlannerDeps) {
  return function* listRounds(
    mode: GameMode,
    { entries: eligible, live }: Exclude<EligibleOfKind<AskableEntry>, { refusal: unknown }>,
    list: ReadonlySet<string>,
  ): Generator<RoundContent> {
    const inList = eligible.filter(asksOfList(mode, list, edition));
    for (const answer of inList) {
      const round = mode.buildRound({
        answer,
        eligible,
        live,
        next: inList.filter((entry) => entry !== answer),
        weakNext: new Set(),
        upTo: GAME_ROUNDS,
        round: 1,
        random,
        edition,
        comparison,
      });
      if (round !== undefined) yield round;
    }
  };
}

/** Makes the `ListPlanner` over the same plan as `createRoundPlanner`. */
export function createListPlanner(deps: RoundPlannerDeps): ListPlanner {
  const planRounds = createRoundPlanner(deps);
  const listRounds = createListRounds(deps);
  return (mode, ofKind, list) => {
    if ('refusal' in ofKind) return ofKind;
    if (!listable(mode)) return { refusal: 'too-few-entries' };
    // No more Rounds than `GAME_ROUNDS` are asked, so a long list is not built through to its end.
    let askable = 0;
    for (const _ of listRounds(mode, ofKind, list)) {
      askable += 1;
      if (askable === GAME_ROUNDS) break;
    }
    if (askable < LIST_GAME_MIN) return { refusal: 'too-few-entries' };
    const asked: GameMode = {
      ...mode,
      roundLimit: Math.min(askable, roundLimitOf(mode) ?? GAME_ROUNDS),
      asks: asksOfList(mode, list, deps.edition),
    };
    const plan = planRounds(asked, ofKind);
    return 'rounds' in plan ? { mode: asked, rounds: plan.rounds } : plan;
  };
}

/**
 * Makes the check of whether a List Game in the mode can start, without
 * planning it: the mode makes Rounds of `LIST_GAME_MIN` of the list, one Entry
 * each. A mode whose Round asks several Entries, as a pairs grid, plans the
 * Game, as which of them may share a Round decides it.
 */
export function createListCheck(
  deps: RoundPlannerDeps,
): (...of: Parameters<ListPlanner>) => boolean {
  const planList = createListPlanner(deps);
  const listRounds = createListRounds(deps);
  return (mode, ofKind, list) => {
    if ('refusal' in ofKind || !listable(mode)) return false;
    let askable = 0;
    for (const round of listRounds(mode, ofKind, list)) {
      if (roundsIn(round) > 1) return 'mode' in planList(mode, ofKind, list);
      askable += 1;
      if (askable === LIST_GAME_MIN) return true;
    }
    return false;
  };
}

/** What the planners read: History and the Knowledge Marks, the random source, the Edition and its text comparison. */
export interface RoundPlannerDeps {
  history: Pick<History, 'list'>;
  knowledge: Pick<Knowledge, 'weak'>;
  random: Random;
  edition: GameEdition;
  /** The Edition's text comparison, built once by the composition. */
  comparison: TextComparison;
  /** The reader's Own Words the Games may ask now, read again for each Round built. */
  ownWords: () => readonly OwnWord[];
  /** The reader's Level now; undefined where the Edition has no Levels, which asks every rarity. */
  level: () => number | undefined;
}

/**
 * The plan of both planners, step by step: it gives each Round as it is
 * put at its place, in order, and ends with whether it made all `count`.
 */
function createRoundPlanning({
  history,
  knowledge,
  random,
  edition,
  comparison,
  ownWords,
  level,
}: RoundPlannerDeps) {
  return function* planning(
    mode: GameMode,
    { entries: eligible, live }: Exclude<EligibleOfKind<AskableEntry>, { refusal: unknown }>,
    count: number,
    asked: ReadonlySet<string>,
    from: number,
  ): Generator<PlannedRound, boolean> {
    /** The eligible Entries the mode asks about at all; the others are never tried. */
    const candidates = eligible.filter((entry) => mode.asks?.(entry, edition) ?? true);
    const met = new Set(history.list.map(({ entryId }) => entryId));
    const inHistory = candidates.filter((entry) => met.has(entry.id));
    /** Whether the mode can ask about the Entry: it makes a Round of it, every other eligible Entry free to share it. */
    const askable = (answer: AskableEntry) =>
      mode.buildRound({
        answer,
        eligible,
        live,
        get next() {
          return eligible.filter((entry) => entry !== answer);
        },
        weakNext: new Set(),
        upTo: count,
        round: from,
        random,
        edition,
        comparison,
      }) !== undefined;
    const pool = new Set(enough(inHistory, askable, GAME_ROUNDS) ? inHistory : candidates);
    const weak = new Set(knowledge.weak());
    const unasked = candidates.filter((entry) => !asked.has(entry.id));
    const weakDrawn = shuffled(
      unasked.filter((entry) => weak.has(entry.id)),
      random,
    );
    const others = unasked.filter((entry) => !weak.has(entry.id));
    /** The answers in turns of their kinds in a mode whose Rounds take turns, else as given. */
    const ordered = (answers: readonly AskableEntry[]) =>
      mode.takesTurns === true ? inTurns(answers) : answers;
    const topOf = rarityRamp(candidates, roundsToPlanOf(mode), level());
    /** The highest rarity wanted at the place of the plan, from 0. */
    const topAt = (place: number) => topOf(from + place);
    /** The highest rarity wanted at any place of the plan. */
    const topOfPlan = Array.from({ length: count }, (_, place) => topAt(place)).reduce(
      (one, other) => (other > one ? other : one),
      topAt(0),
    );
    const weakInOrder = ordered(weakDrawn.filter((entry) => withinTop(entry, topOfPlan)));
    /** The Entries not tried yet: one that made no Round is not tried again. */
    let othersLeft = createRarityQueue(
      [
        ...shuffled(
          others.filter((entry) => pool.has(entry)),
          random,
        ),
        ...shuffled(
          others.filter((entry) => !pool.has(entry)),
          random,
        ),
      ],
      { turns: mode.takesTurns === true },
    );
    const built: PlannedRound[] = [];
    /** How many of the Rounds built are given already. */
    let given = 0;
    /** The Rounds put since the last ones given. */
    function* fresh(): Generator<PlannedRound> {
      while (given < built.length) {
        const round = built[given];
        given += 1;
        if (round !== undefined) yield round;
      }
    }
    /** The Rounds built, each pair of a grid counted: the place of the next one, from 0. */
    let planned = 0;
    /** The Entries the Rounds built ask about. */
    const taken = new Set<string>();
    /** How many more Rounds may ask about Entries the reader is weak on. */
    let weakLeft = WEAK_ROUNDS - [...asked].filter((id) => weak.has(id)).length;
    /** How many of the Rounds built ask about Entries the reader is weak on. */
    let weakBuilt = 0;
    /** The places of the weak Rounds, drawn among the first `GAME_ROUNDS` planned; none without a weak Entry to ask. */
    const weakPlaces =
      weakLeft > 0 && weakInOrder.length > 0
        ? placesFor(
            weakInOrder,
            shuffled(
              Array.from({ length: Math.min(count, GAME_ROUNDS) }, (_, place) => place),
              random,
            ),
            Math.min(weakLeft, weakInOrder.length),
            topAt,
          )
        : [];
    /** How many weak Rounds are due by the place and not built: one that could not be built waits here. */
    const weakDue = (place: number, weakAsked: number) =>
      weakPlaces.filter((weakPlace) => weakPlace <= place).length - weakAsked;
    /** The Own Words not asked yet, in an order drawn anew, the ones due for Review first. */
    function ownWordsNext(): OwnWord[] {
      const free = shuffled(
        ownWords().filter(({ ownWordId }) => !asked.has(ownWordId) && !taken.has(ownWordId)),
        random,
      );
      const due = ({ shown }: OwnWord) => shown === 'review';
      return [...free.filter(due), ...free.filter((word) => !due(word))];
    }
    /** The Round the mode makes about the answer at the next place, the answers after it `next`, if it makes one. */
    function make(answer: AskableEntry, nextOf: NextOf): PlannedRound | undefined {
      const upTo = count - planned;
      const round = mode.buildRound({
        answer,
        eligible,
        live,
        get next() {
          return nextOf().next;
        },
        get weakNext() {
          return nextOf().weakNext;
        },
        get ownWords() {
          return ownWordsNext();
        },
        upTo,
        round: from + planned,
        top: topAt(planned),
        random,
        edition,
        comparison,
      });
      return round && { entry: answer, content: checkedRound(mode, round, upTo) };
    }
    /** The Entries a Round asks about. */
    const askedBy = ({ entry, content }: PlannedRound) =>
      new Set([entry.id, ...entriesIn(content)]);
    /**
     * Whether the Round would end the plan with a weak Entry left out whose
     * place has come: a grid's last places went to others, or the Entry may
     * not share a grid with one in it, and no place is left for it to move to.
     */
    function leavesWeakOut(round: PlannedRound): boolean {
      if (planned + roundsIn(round.content) < count) return false;
      const ids = askedBy(round);
      const weakIn = [...ids].filter((id) => weak.has(id)).length;
      return (
        weakLeft > weakIn &&
        weakDue(count - 1, weakBuilt + weakIn) > 0 &&
        weakInOrder.some(({ id }) => !taken.has(id) && !ids.has(id))
      );
    }
    /** Puts the Round at the next place. */
    function put(round: PlannedRound): void {
      for (const id of askedBy(round)) {
        taken.add(id);
        if (!weak.has(id)) continue;
        weakLeft -= 1;
        weakBuilt += 1;
      }
      built.push(round);
      planned += roundsIn(round.content);
    }
    /** Builds the Round about the answer at the next place, the answers after it `next`; whether the mode made one. */
    function build(answer: AskableEntry, next: NextOf): boolean {
      const round = make(answer, next);
      if (round !== undefined) put(round);
      return round !== undefined;
    }
    /** The Entries not asked yet the plan would ask after the answer, in order: the weak ones at their places, then every other. */
    function after(answer: AskableEntry, left: RarityQueue): NextOf {
      return once(() => nextAfter(answer, left.copy()));
    }
    /** The Entries `after` gives, worked out at once: read while the Round about the answer is built, before it is put. */
    function nextAfter(answer: AskableEntry, left: RarityQueue): Next {
      let othersNext = left;
      const free = (entry: AskableEntry) => !taken.has(entry.id) && entry !== answer;
      const weakNext = weakInOrder.filter(free);
      const isWeak = weak.has(answer.id) ? 1 : 0;
      let weakSpare = weakLeft - isWeak;
      let weakAsked = weakBuilt + isWeak;
      const next: AskableEntry[] = [];
      const weakIds = new Set<string>();
      for (let place = planned + 1; place < count; place += 1) {
        const weakAt =
          weakSpare > 0 && weakDue(place, weakAsked) > 0
            ? weakNext.findIndex((entry) => withinTop(entry, topAt(place)))
            : -1;
        const [weakAnswer] = weakAt === -1 ? [] : weakNext.splice(weakAt, 1);
        const untouched = othersNext.copy();
        let nextAnswer = weakAnswer ?? othersNext.take(topAt(place), free);
        if (nextAnswer === undefined) break;
        if (!withinTop(nextAnswer, topAt(place))) {
          // As in the plan itself, a weak Entry left over goes before one rarer than the place wants.
          const spareAt = weakNext.findIndex((entry) => withinTop(entry, topAt(place)));
          const [spare] = spareAt === -1 ? [] : weakNext.splice(spareAt, 1);
          if (spare !== undefined) {
            othersNext = untouched;
            nextAnswer = spare;
          }
        }
        if (weakAnswer !== undefined) {
          weakSpare -= 1;
          weakAsked += 1;
          weakIds.add(weakAnswer.id);
        }
        next.push(nextAnswer);
      }
      for (;;) {
        const spare = othersNext.take(topAt(planned), free);
        if (spare === undefined) return { next, weakNext: weakIds };
        next.push(spare);
      }
    }
    /** Builds a Round about each answer in turn not asked yet, until there are `count`. */
    function* fill(answers: readonly AskableEntry[]): Generator<PlannedRound> {
      for (const [place, answer] of answers.entries()) {
        if (planned >= count) return;
        if (taken.has(answer.id)) continue;
        build(
          answer,
          once(() => ({
            next: answers.slice(place + 1).filter((entry) => !taken.has(entry.id)),
            weakNext: new Set(),
          })),
        );
        yield* fresh();
      }
    }
    while (planned < count) {
      const tried = othersLeft.copy();
      const wantedNow = topAt(planned);
      if (
        weakLeft > 0 &&
        weakDue(planned, weakBuilt) > 0 &&
        weakInOrder.some(
          (answer) =>
            !taken.has(answer.id) &&
            withinTop(answer, wantedNow) &&
            build(answer, after(answer, tried)),
        )
      ) {
        yield* fresh();
        continue;
      }
      let made = false;
      /** Whether the weak Entries left over were tried at this place: none made a Round, so none is tried again. */
      let sparesTried = false;
      while (!made) {
        const untouched = othersLeft.copy();
        const answer = othersLeft.take(wantedNow, ({ id }) => !taken.has(id));
        if (answer === undefined) break;
        // A weak Entry past the weak Rounds goes before one rarer than the place wants.
        if (!sparesTried && !withinTop(answer, wantedNow)) {
          sparesTried = true;
          made = weakInOrder.some(
            (spare) =>
              !taken.has(spare.id) &&
              withinTop(spare, wantedNow) &&
              build(spare, after(spare, untouched)),
          );
          if (made) {
            othersLeft = untouched;
            break;
          }
        }
        const round = make(answer, after(answer, othersLeft));
        if (round === undefined) continue;
        // A weak Entry the last Round would leave out is asked by it instead.
        const about = leavesWeakOut(round)
          ? weakInOrder
              .filter(({ id }) => !taken.has(id))
              .map((weakAnswer) => make(weakAnswer, after(weakAnswer, tried)))
              .find((weakRound) => weakRound !== undefined && !leavesWeakOut(weakRound))
          : undefined;
        // The answer that gave way is tried again, should Rounds be left to plan.
        if (about !== undefined) othersLeft = tried;
        put(about ?? round);
        made = true;
      }
      if (!made) break;
      yield* fresh();
    }
    yield* fill(leastRareFirst(weakDrawn));
    if (planned < count && asked.size > 0 && roundLimitOf(mode) === undefined) {
      yield* fill(
        ordered(
          shuffled(
            candidates.filter((entry) => !taken.has(entry.id)),
            random,
          ),
        ),
      );
    }
    return planned === count;
  };
}
