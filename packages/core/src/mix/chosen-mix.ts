import type { MixKind, MixKindWeight, QuickQuestionEvery } from '@slovo/contracts';

import {
  categoriesInMix,
  categoryPlace,
  categoryStanding,
  shareOf,
  subcategoryPlace,
  type CategoryPlace,
  type CategoryShare,
  type CategoryStanding,
  type Mix,
  type MixChip,
  type MixScreen,
  type SubcategoryPlace,
} from '../entries/mix';
import { tableOfMixKinds, type CategoryKind } from '../entries/entry-kinds';
import { createSubscribers } from '../in-turn';
import type { Schedule } from '../ports';

/** A kind of Entry's whole choice on «Теми»: out of the Mix, in, or in at a Mix kind weight. */
export type KindChoice = 'off' | 'on' | MixKindWeight;

/**
 * How long the Categories of Words chosen on «Теми» wait after the last tap
 * before the Mix keeps them. Each change of the Mix writes the user state and,
 * once followed, has the Cycle, the Feed, the plan and the Game read
 * eligibility again, which held the JS thread at every tap: a cover turned on
 * and quickly off froze the screen (owner, iPhone, build 1.0 (9)). Taps inside
 * the wait cost one change, and a choice taken back costs none.
 */
const CATEGORY_TAPS_SETTLE_MS = 600;

/**
 * The Mix as the reader chose it now on «Теми», against the Mix as kept and
 * followed. A choice stands at once in `screen`; the Mix keeps it after: the
 * Categories of Words in one change once the taps settle, in before out, a
 * choice taken back with no write; every other choice at once. A choice shows
 * until its change and every change chosen after it are done, so the last tap
 * wins and a change that could not be kept goes back. While the reader is on
 * «Теми» (`enter`), the Cycle, the plan, the Feed and the Game, none of them on
 * screen, follow the Mix only once the reader leaves.
 *
 * Each choice resolves once the Mix kept it, and rejects when it could not;
 * of the Categories of Words kept in one change, only the first tap rejects.
 */
export interface ChosenMix {
  /** What «Теми» draws: the Mix's screen with every choice standing; one object per change. */
  readonly screen: MixScreen;
  /** Calls the listener after each change of `screen`. */
  subscribe(listener: () => void): () => void;
  /** Puts the Categories of Words in the Mix (`inMix`) or takes them out. */
  chooseCategories(categoryIds: readonly string[], inMix: boolean): Promise<void>;
  /** Puts the Category of Corrections in the Mix (`inMix`) or takes it out, kept at once. */
  chooseCorrectionCategory(categoryId: string, inMix: boolean): Promise<void>;
  /**
   * Puts the Category of the kind's list in the Mix (`inMix`) or takes it
   * out, as a Category's own screen toggles it: one of Words as
   * `chooseCategories`, after the taps settle; one of Corrections as
   * `chooseCorrectionCategory`.
   */
  chooseCategory(of: CategoryKind, categoryId: string, inMix: boolean): Promise<void>;
  /**
   * Where the Category of the kind's list stands with every choice standing
   * (`CategoryPlace`): the one left in is the last, which takes no tap.
   */
  categoryPlace(of: CategoryKind, categoryId: string): CategoryPlace;
  /** How much of the Category of Words is in the Mix with every choice standing. */
  categoryShare(categoryId: string): CategoryShare;
  /**
   * Puts the Subcategory in the Mix (`inMix`) or takes it out (ADR 0239), as
   * its own screen toggles it: kept at once, after the Categories chosen before.
   */
  chooseSubcategory(categoryId: string, subcategoryId: string, inMix: boolean): Promise<void>;
  /** Where the Subcategory stands with every choice standing: the last one takes no tap. */
  subcategoryPlace(categoryId: string, subcategoryId: string): SubcategoryPlace;
  /** Puts the kind of Entry as a whole in the Mix, at a weight when given, or takes it out. */
  chooseKind(kind: MixKind, choice: KindChoice): Promise<void>;
  /** Sets how often the Feed asks a Quick Question. */
  chooseQuickQuestionEvery(every: QuickQuestionEvery): Promise<void>;
  /**
   * The reader came to «Теми»: holds the following of eligibility until the
   * call it returns, the reader leaving, which keeps the choices still waiting
   * and then releases the hold; it resolves once the following is done.
   */
  enter(): () => Promise<void>;
}

/** A promise settled from outside, for the taps one change of the Mix keeps. */
function deferred() {
  let resolve: () => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<void>((done, failed) => {
    resolve = done;
    reject = failed;
  });
  // The caller hears of a failure; one that doesn't listen leaves nothing unhandled.
  promise.catch(() => undefined);
  return { promise, resolve, reject };
}

/** The change as a promise of nothing, with a failure no listener leaves unhandled. */
function kept(change: Promise<unknown>): Promise<void> {
  const done = change.then(() => undefined);
  done.catch(() => undefined);
  return done;
}

/**
 * Opens the Chosen Mix over the Mix. Without `schedule`, as in tools and tests
 * of other features, the Categories of Words are kept at once.
 */
export function openChosenMix({
  mix,
  schedule,
  hold,
}: {
  mix: Mix;
  schedule: Schedule | undefined;
  /** Holds the following of eligibility until the call it returns (`Eligibility.hold`). */
  hold: () => () => Promise<void>;
}): ChosenMix {
  const subscribers = createSubscribers();
  /** The Categories of Words chosen and not yet kept, by id, each shown so. */
  const shown = new Map<string, boolean>();
  /** The Categories of Corrections chosen and not yet kept, by id, each shown so, with its change. */
  const corrections = new Map<string, { inMix: boolean; turn: object }>();
  /** The Categories of Words a Subcategory was chosen in and not yet kept, by id, each shown so, with its change. */
  const partly = new Map<string, { standing: CategoryStanding; turn: object }>();
  /** Each Category of the kind's list chosen and not yet kept, shown so. */
  const shownOf = (of: CategoryKind) =>
    of === 'word'
      ? new Map([
          ...shown,
          ...[...partly].map(([id, { standing }]) => [id, standing.inMix] as const),
        ])
      : new Map([...corrections].map(([id, { inMix }]) => [id, inMix] as const));
  /** How the Category of Words stands with every choice standing. */
  function standingOf(categoryId: string): CategoryStanding {
    const inMix = shown.get(categoryId);
    return (
      partly.get(categoryId)?.standing ??
      (inMix === undefined
        ? categoryStanding(mix.state, categoryId)
        : { inMix, subcategoriesOut: [] })
    );
  }
  /** The choices since the Mix was last asked to keep them, the last per Category. */
  const waiting = new Map<string, boolean>();
  /** The change that keeps each Category's choice. */
  const turns = new Map<string, object>();
  /** What the waiting choices' change tells their callers. */
  let asked: ReturnType<typeof deferred> | undefined;
  let cancelWait: (() => void) | undefined;
  /** Each kind's last choice not yet kept, with its change. */
  const kinds = new Map<MixKind, { choice: KindChoice; turn: object }>();

  /** The weight a kind was last chosen at, while its change is not kept. */
  function weightChosen(kind: MixKind): MixKindWeight | undefined {
    const chosen = kinds.get(kind)?.choice;
    return chosen === undefined || chosen === 'off' || chosen === 'on' ? undefined : chosen;
  }

  function draw(): MixScreen {
    const screen = mix.screen();
    const { kindWeights } = screen;
    const correctionCategories =
      corrections.size > 0 && screen.correctionCategories
        ? chosenCategories(screen.correctionCategories, shownOf('correction')).categories
        : screen.correctionCategories;
    return {
      ...screen,
      ...(shown.size + partly.size > 0 && chosenWords(screen.categories)),
      correctionCategories,
      kinds: screen.kinds.map(({ entryKind, on }) => {
        const chosen = kinds.get(entryKind)?.choice;
        return { entryKind, on: chosen === undefined ? on : chosen !== 'off' };
      }),
      kindWeights:
        kindWeights && tableOfMixKinds((kind) => weightChosen(kind) ?? kindWeights[kind]),
    };
  }

  /** The chips as chosen, the one left in being the last, which the Mix keeps in. */
  function chosenCategories(
    chips: readonly MixChip[],
    chosen: ReadonlyMap<string, boolean>,
  ): Pick<MixScreen, 'categories' | 'allOn'> {
    const on = chips.map(({ category, place }) => chosen.get(category.id) ?? place !== 'out');
    const count = on.filter(Boolean).length;
    return {
      categories: chips.map(({ category }, at) => ({
        category,
        place: on[at] !== true ? 'out' : count === 1 ? 'last' : 'in',
      })),
      allOn: count === chips.length,
    };
  }

  /** The Words' chips as chosen, all on only with no Subcategory out. */
  function chosenWords(chips: readonly MixChip[]): Pick<MixScreen, 'categories' | 'allOn'> {
    return {
      ...chosenCategories(chips, shownOf('word')),
      allOn: chips.every(({ category }) => shareOf(standingOf(category.id)) === 'all'),
    };
  }

  let screen = draw();
  function changed() {
    screen = draw();
    subscribers.tell();
  }
  mix.subscribe(changed);

  /** Asks the Mix to keep the waiting choices; resolves once it has or could not. */
  async function keepWaiting(): Promise<void> {
    cancelWait?.();
    cancelWait = undefined;
    const told = asked;
    asked = undefined;
    if (told === undefined) return;
    if (waiting.size === 0) {
      told.resolve();
      return;
    }
    const choices = [...waiting];
    waiting.clear();
    const turn = {};
    for (const [id] of choices) turns.set(id, turn);
    // A choice the Mix already has, as a cover turned on and quickly off, the Mix keeps
    // without writing or reading eligibility again.
    const ids = (inMix: boolean) => choices.filter(([, isIn]) => isIn === inMix).map(([id]) => id);
    const [putIn, takeOut] = [ids(true), ids(false)];
    // In before out, so taking out never meets a last Category the same taps put back.
    const results = await Promise.allSettled([
      putIn.length > 0 && mix.setCategories(putIn, true),
      takeOut.length > 0 && mix.setCategories(takeOut, false),
    ]);
    const done = choices
      .map(([id]) => id)
      .filter((id) => turns.get(id) === turn && !waiting.has(id));
    for (const id of done) {
      turns.delete(id);
      shown.delete(id);
    }
    if (done.length > 0) changed();
    const failed = results.find((result) => result.status === 'rejected');
    if (failed === undefined) told.resolve();
    else told.reject(failed.reason);
  }

  const chosenMix: ChosenMix = {
    get screen() {
      return screen;
    },
    subscribe: subscribers.subscribe,
    chooseCategories(categoryIds, inMix) {
      for (const id of categoryIds) {
        waiting.set(id, inMix);
        shown.set(id, inMix);
        partly.delete(id);
      }
      // One change, one failure: the first tap a change carries hears that it could
      // not be kept, and the taps after it settle with it, so a caller that logs a
      // failure logs it once however many taps the change carries.
      const first = asked === undefined;
      asked ??= deferred();
      const promise = first ? asked.promise : asked.promise.catch(() => undefined);
      changed();
      cancelWait?.();
      if (schedule === undefined) void keepWaiting();
      else {
        cancelWait = schedule(() => {
          cancelWait = undefined;
          void keepWaiting();
        }, CATEGORY_TAPS_SETTLE_MS);
      }
      return promise;
    },
    chooseCorrectionCategory(categoryId, inMix) {
      // The last tap stands until its change is done, so the Mix ends on it.
      const turn = {};
      corrections.set(categoryId, { inMix, turn });
      changed();
      return kept(
        mix.setCategory(categoryId, inMix, 'correction').finally(() => {
          if (corrections.get(categoryId)?.turn !== turn) return;
          corrections.delete(categoryId);
          changed();
        }),
      );
    },
    chooseCategory(of, categoryId, inMix) {
      return of === 'word'
        ? chosenMix.chooseCategories([categoryId], inMix)
        : chosenMix.chooseCorrectionCategory(categoryId, inMix);
    },
    categoryPlace(of, categoryId) {
      const chosen = shownOf(of);
      if (chosen.size === 0) return categoryPlace(mix.state, of, categoryId);
      const { allCategories } = categoriesInMix(mix.state, of);
      if (!allCategories.some(({ id }) => id === categoryId)) return undefined;
      const chips = allCategories.map((category) => ({
        category,
        place: categoryPlace(mix.state, of, category.id) ?? 'out',
      }));
      return chosenCategories(chips, chosen).categories.find(
        ({ category }) => category.id === categoryId,
      )?.place;
    },
    categoryShare: (categoryId) => shareOf(standingOf(categoryId)),
    chooseSubcategory(categoryId, subcategoryId, inMix) {
      const next = mix.subcategoryStep(standingOf(categoryId), categoryId, subcategoryId, inMix);
      if (next === undefined) return Promise.resolve();
      // The last Subcategory of the last Category stays in, as the Mix keeps it.
      if (!next.inMix && chosenMix.categoryPlace('word', categoryId) === 'last') {
        return Promise.resolve();
      }
      const turn = {};
      partly.set(categoryId, { standing: next, turn });
      changed();
      // The Categories still waiting were chosen before, so the Mix is asked for them first.
      void keepWaiting();
      return kept(
        mix.setSubcategory(categoryId, subcategoryId, inMix).finally(() => {
          if (partly.get(categoryId)?.turn !== turn) return;
          partly.delete(categoryId);
          changed();
        }),
      );
    },
    subcategoryPlace(categoryId, subcategoryId) {
      const chosen = partly.get(categoryId)?.standing ?? shown.get(categoryId);
      if (chosen === undefined) return subcategoryPlace(mix.state, categoryId, subcategoryId);
      const { inMix, subcategoriesOut } = standingOf(categoryId);
      return inMix && !subcategoriesOut.includes(subcategoryId) ? 'in' : 'out';
    },
    chooseKind(kind, choice) {
      // Each choice is the kind's whole state, so the Mix ends on the last one.
      const turn = {};
      kinds.set(kind, { choice, turn });
      changed();
      const change =
        choice === 'off' || choice === 'on'
          ? mix.setKind(kind, choice === 'on')
          : mix.setKind(kind, true, choice);
      return kept(
        change.finally(() => {
          if (kinds.get(kind)?.turn !== turn) return;
          kinds.delete(kind);
          changed();
        }),
      );
    },
    chooseQuickQuestionEvery: (every) => kept(mix.setQuickQuestionEvery(every)),
    enter() {
      const release = hold();
      return async () => {
        await keepWaiting();
        await release();
      };
    },
  };
  return chosenMix;
}
