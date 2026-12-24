import type { Game } from './game/game';
import type { Eligibility } from './mix/open-eligibility';
import type { Onboarding } from './onboarding/onboarding';
import type { ContentReadPort } from './ports';
import type { ReadsAgain } from './read-again';
import { createInTurn } from './in-turn';
import { moveToReplacingWords } from './replaced-words/replaced-words';
import type { UserState } from './user-state/user-state';
import type { Widget } from './widget/widget';

/**
 * Makes the composition's `changedOutside` (ADR 0237): after a sync pull that
 * wrote, a Patch or a changed Feature Switch, the records of a Retired Word
 * move first (ADR 0214), then each module that keeps records in memory reads
 * them again in place, in the order given: those that decide eligibility
 * first, so the Cycle, the Feed and the Game follow them before the rest
 * reads. The Game in play is read once it ends, as a reopen waited for it.
 * Under the open onboarding the records are read at once, so its answers
 * change what is kept now, but what follows eligibility waits for its end:
 * that reads every eligible Entry again, which would stall the reader's taps.
 * After a read that changed something the Widget Snapshot is written again,
 * and once more when the onboarding it waited for ends.
 * A step that fails leaves the others to run; the call then rejects with
 * the first error, and the next call reads that module again. Two calls run
 * one after the other.
 */
export function createChangedOutside({
  content,
  userState,
  modules,
  game,
  onboarding,
  hold,
  widget,
  writeWidgetSnapshot,
  reportError,
}: {
  content: ContentReadPort;
  userState: UserState;
  /** The modules that read again at once, in their order. */
  modules: readonly ReadsAgain[];
  game: Pick<Game, 'state' | 'subscribe'> & ReadsAgain;
  onboarding: Pick<Onboarding, 'state' | 'subscribe'>;
  /** Holds the following of eligibility while the onboarding is open. */
  hold: Eligibility['hold'];
  widget: Widget;
  writeWidgetSnapshot: ((widget: Widget) => void) | undefined;
  reportError: (error: unknown) => void;
}): () => Promise<void> {
  const inTurn = createInTurn();
  /** The read of the Game waiting for the Game in play to end, while there is one. */
  let gameWaiting: Promise<void> | undefined;

  function readGameOnceItEnds(): void {
    gameWaiting ??= new Promise<void>((resolve) => {
      const stop = game.subscribe(() => {
        if (game.state.current !== undefined) return;
        stop();
        resolve();
      });
    }).then(async () => {
      gameWaiting = undefined;
      await game.readAgain();
    });
    gameWaiting.catch(reportError);
  }

  /** Whether a hold already waits for the open onboarding to end. */
  let heldForOnboarding = false;

  /** Keeps the hold until the open onboarding ends, then writes the Widget Snapshot over what followed. */
  function releaseOnceOnboardingEnds(release: () => Promise<void>): void {
    heldForOnboarding = true;
    const stop = onboarding.subscribe(() => {
      if (onboarding.state.status === 'open') return;
      stop();
      heldForOnboarding = false;
      release()
        .then(() => writeWidgetSnapshot?.(widget))
        .catch(reportError);
    });
  }

  return () =>
    inTurn(async () => {
      const release = onboarding.state.status === 'open' ? hold() : undefined;
      /** The first step that failed: the rest still run, so one store that cannot be read leaves no other module behind. */
      let failed: { error: unknown } | undefined;
      const step = async <T>(work: () => Promise<T>): Promise<T | undefined> => {
        try {
          return await work();
        } catch (error) {
          failed ??= { error };
          return undefined;
        }
      };
      await step(() => moveToReplacingWords({ content, userState }));
      let changed = false;
      for (const module of modules) {
        if ((await step(() => module.readAgain())) === true) changed = true;
      }
      if (game.state.current === undefined) await step(() => game.readAgain());
      else readGameOnceItEnds();
      if (release !== undefined) {
        const waits = changed && !heldForOnboarding && onboarding.state.status === 'open';
        if (waits) releaseOnceOnboardingEnds(release);
        else await release();
      }
      if (changed) writeWidgetSnapshot?.(widget);
      if (failed !== undefined) throw failed.error;
    });
}
