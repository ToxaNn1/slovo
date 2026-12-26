import type { Composition, Sync } from '@slovo/core';

import { logError } from '../diagnostics/log';
import type { ForegroundReports } from '../foreground/foreground-reports';
import type { Opening } from '../opening';

/**
 * Lets the Sync module follow the app's moments: it syncs at the
 * launch and on each return to the foreground, and sends what waits as the
 * app goes to the background. Sync opens apart from the composition and nothing waits
 * for it: the report tells it its moments once it is open, and the launch of
 * everything else has long begun. When a sync changed the user state, the
 * shell has what keeps it in memory read it again, with `reopen`, which never
 * rejects.
 */
export function syncInBackground({
  reports,
  sync,
  reopen,
}: {
  reports: Pick<ForegroundReports, 'listen'>;
  sync: Opening<Sync>;
  reopen: () => Promise<void>;
}): void {
  reports.listen(sync, (opened, moment) => {
    switch (moment) {
      case 'launch':
        opened.onUserStateChange(() => {
          void reopen();
        });
        opened.foreground();
        break;
      case 'return':
        opened.foreground();
        break;
      case 'background':
        opened.background();
        break;
      case 'new-day':
      case 'inactive':
        break;
    }
  });
}

/**
 * Has what reads the user state in memory take what a sync merged into it:
 * the settings reopen, and the composition open now, the one a reopen in
 * flight opens included, reads its records again in place (ADR 0237), so the
 * Game in play, the open onboarding and every handle a screen took stay live,
 * and the composition writes the Widget Snapshot itself. A read again that
 * fails is logged and the composition reopens with `reopen` in its place, as
 * before the composition took a change itself. Never rejects.
 */
export function readAgainAfterSync({
  settings,
  composition,
  reopen,
}: {
  settings: Pick<Opening<unknown>, 'reopen'>;
  composition: Pick<Opening<Composition>, 'latest'>;
  /** Reopens the composition and writes the Widget Snapshot (`reopenComposition`); never rejects. */
  reopen: () => Promise<void>;
}): () => Promise<void> {
  async function readAgain(): Promise<void> {
    // The one a reopen in flight opens, such as over a Patch, which may have read the records before this sync wrote.
    // A composition that failed to open has nothing to read: its retry opens it over the user state as it is.
    const open = await composition.latest().catch(() => undefined);
    if (open === undefined) return;
    try {
      await open.changedOutside();
    } catch (error) {
      logError('Could not read the user state again after a sync', error);
      await reopen();
    }
  }
  return async () => {
    await Promise.all([settings.reopen(), readAgain()]);
  };
}

/**
 * Reopens the composition, such as over remote switches, a Patch, or a sync
 * whose read again failed,
 * and does what the launch did: the composition makes the notification plan
 * as it opens, and the Widget Snapshot is written from the composition that
 * opened. A reopen that failed keeps the composition the snapshot was written
 * from, and writes none. The Game on screen, in play or its result, and the
 * open onboarding live in the composition alone, and a reopen reads every
 * eligible Entry again on the JS thread, which froze the onboarding's taps
 * for a second at a new install's first switches and Patch (owner, 15.12):
 * a reopen asked meanwhile waits until both are left, and the asks made
 * while it waits reopen once.
 */
export function reopenComposition(
  composition: Opening<Composition>,
  writeWidgetSnapshot: (widget: Composition['widget']) => void,
): () => Promise<void> {
  let waiting: Promise<void> | undefined;
  async function reopen(): Promise<void> {
    const before = composition.state;
    await composition.reopen();
    const { state } = composition;
    if (state.status === 'ready' && state !== before) writeWidgetSnapshot(state.value.widget);
  }
  return async () => {
    // An ask that comes while the composition still opens, such as the first switches, waits for it.
    if (composition.state.status === 'loading') await composition.opened().catch(() => undefined);
    const { state } = composition;
    if (state.status !== 'ready' || !busy(state.value)) return reopen();
    waiting ??= left(state.value).then(() => {
      waiting = undefined;
      return reopen();
    });
    return waiting;
  };
}

/** Whether a reopen now would drop the Game on screen or stall the open onboarding. */
function busy({ game, onboarding }: Composition): boolean {
  return game.state.current !== undefined || onboarding.state.status !== 'finished';
}

/** Settles once neither the Game nor the onboarding is on screen. */
function left(composition: Composition): Promise<void> {
  return new Promise((resolve) => {
    const stops = [composition.game, composition.onboarding].map((module) =>
      module.subscribe(() => {
        if (busy(composition)) return;
        for (const stop of stops) stop();
        resolve();
      }),
    );
  });
}
