import type { Game } from './game/game';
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
 * After a read that changed something the Widget Snapshot is written again.
 * Two calls run one after the other.
 */
export function createChangedOutside({
  content,
  userState,
  modules,
  game,
  widget,
  writeWidgetSnapshot,
  reportError,
}: {
  content: ContentReadPort;
  userState: UserState;
  /** The modules that read again at once, in their order. */
  modules: readonly ReadsAgain[];
  game: Pick<Game, 'state' | 'subscribe'> & ReadsAgain;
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

  return () =>
    inTurn(async () => {
      await moveToReplacingWords({ content, userState });
      let changed = false;
      for (const module of modules) {
        if (await module.readAgain()) changed = true;
      }
      if (game.state.current === undefined) await game.readAgain();
      else readGameOnceItEnds();
      if (changed) writeWidgetSnapshot?.(widget);
    });
}
