import {
  createGameHubPick,
  createVisit,
  openComposition,
  type Account,
  type Composition,
  type GameHubPick,
  type Visit,
} from '@slovo/core';
import type { PackReader } from '@slovo/language-pack/reader';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { logError } from './diagnostics/log';
import { deviceNotificationScheduler } from './notifications/device-notifications';
import { activeEditionFiles, editionStrings } from './edition/edition';
import type { LaunchPack } from './content-update/launch-pack';
import { gameModeStrings } from './game/game-modes';
import { openOnce, useOpened, type Opening, type OpeningState, type Source } from './opening';
import { deviceDueQuizPicks } from './saved/device-due-quiz-picks';
import { useShell, type DevicePorts } from './shell-value';

/** What the composition opens over. */
interface CompositionSources {
  languagePack: Opening<LaunchPack<PackReader>>;
  /** The device ports, the Edition in effect among them. */
  ports: Opening<DevicePorts>;
  /** The Account, which opens apart; undefined when the Edition has none. */
  account: Opening<Account> | undefined;
}

async function openOver(
  { languagePack, ports, account }: CompositionSources,
  { visit, gameHubPick }: { visit: Visit; gameHubPick: GameHubPick },
  written: () => void,
): Promise<Composition> {
  const content = (await languagePack.opened()).reader;
  const composition = await openComposition({
    // Read at each opening, so a reopen opens over the Edition in effect now; the device's Widget Snapshot writer among them.
    ...(await ports.opened()),
    content,
    // A new phone's first Cycle opens with the Words whose media the app bundles.
    starterWords: activeEditionFiles.starterWords,
    // A Collection can't take the name of Favorites, which the Saved tab keeps itself.
    reservedCollectionNames: [editionStrings.favorites.title],
    // «НА ВИДУ!» shows a widget: the iPhone's; Android's widget waits for its look and is not spoken of yet (#2834).
    homeScreenWidgets: Platform.OS === 'ios',
    // The app run's Visit, so a reopen in the foreground still ends the Visit begun before it.
    visit,
    // One for the app run, so a pick made before a reopen is marked once after it.
    dueQuizPicks: deviceDueQuizPicks,
    // The app run's too, so the card chosen on the Game hub stays open through a reopen under it.
    gameHubPick,
    // Such as a write the next launch makes again, on a full disk (MOBILE-6).
    reportError: (error) => {
      logError('The Core composition went on past an error', error);
    },
    reportDueQuizError: (error) => {
      logError('Could not ask the Due Quiz', error);
    },
    // A write through it, also once a reopen replaced it, is read again in the composition open by then.
    written,
    scheduling: {
      scheduler: deviceNotificationScheduler,
      ellipsis: editionStrings.notificationBody.ellipsis,
      titles: editionStrings.notificationTemplates.titles,
      farewell: editionStrings.notificationTemplates.farewell,
      streakWarning: editionStrings.notificationTemplates.streakWarning,
      goalNotMet: editionStrings.notificationTemplates.goalNotMet,
      noWordToday: editionStrings.notificationTemplates.noWordToday,
    },
    // Until the Account is open the reader counts as signed in, so no offer to save comes too early.
    signedIn: () =>
      account === undefined
        ? false
        : account.state.status !== 'ready' || account.state.value.state.status === 'signed-in',
  });
  // The modes on offer stay the same for the session: one without its strings fails here, at launch.
  for (const { modeId } of composition.game.state.modes) {
    gameModeStrings(editionStrings.game.modes, modeId);
  }
  return composition;
}

/**
 * The Core composition over the Language Pack and the Edition as the app runs
 * it, opened once per app run and shared by every screen, since its Cycle and
 * Word of the Day keep their state in memory (ADR 0013). Every screen
 * sees the same state, so a retry from its gate opens it again for all. A
 * sync that changed the user state is read again in place (ADR 0237); it
 * reopens when an effective value of a Feature Switch changes or a Patch
 * came, and the composition it replaced closes. A write made through the
 * old one while the new one opens, or through it once closed, such as a tap
 * on a screen drawn with it, still reaches the user state and is read again
 * in the new one (`changedOutside`), so no reader's change is lost to the
 * reopen; an undo toast undoes in the composition open at the tap.
 */
export function compositionOpening(sources: CompositionSources): Opening<Composition> {
  const run = { visit: createVisit(), gameHubPick: createGameHubPick() };
  return openOnce((written) => openOver(sources, run, written), {
    onError(error) {
      logError('Could not open the Core composition', error);
    },
    readAgain: (composition) => composition.changedOutside(),
    close(old) {
      // It never rejects.
      void old.close();
    },
  });
}

/** The Core composition of the app run, for a screen drawn under its gate (`Opened`). */
export function useComposition(): Composition {
  return useOpened(useShell().composition);
}

const loading = { status: 'loading' } as const;

/**
 * Reads one thing from the composition, and again when `read` changes, so
 * keep it in a `useCallback`, and each time the source `changes` names tells
 * of a change, so keep that one outside the component. Only the latest read
 * is shown: an earlier one that ends after it is dropped. A read that fails is
 * logged as `failure` and ends failed, with a retry that reads again. The
 * last thing read stays until the next read ends, but not over a composition
 * reopened: what the old one read is loading in the new one. What is `known`
 * already, read ahead in this composition, is ready at the first render, and
 * the first read is skipped.
 */
export function useCompositionRead<T>(
  read: (composition: Composition) => Promise<T>,
  failure: string,
  changes?: (composition: Composition) => Source,
  known?: { readonly value: T },
): OpeningState<T> {
  const open = useComposition();
  const [last, setRead] = useState<{ in: Composition; state: OpeningState<T> }>(() => ({
    in: open,
    state: known === undefined ? loading : { status: 'ready', value: known.value },
  }));
  const skipRead = useRef(known !== undefined);
  // A retry counts up, so the effect reads again.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    let latest = 0;
    const reread = () => {
      latest += 1;
      const mine = latest;
      read(open).then(
        (value) => {
          if (active && mine === latest) setRead({ in: open, state: { status: 'ready', value } });
        },
        (error: unknown) => {
          logError(failure, error);
          if (!active || mine !== latest) return;
          setRead({
            in: open,
            state: {
              status: 'failed',
              retry() {
                setRead({ in: open, state: loading });
                setAttempt((count) => count + 1);
              },
            },
          });
        },
      );
    };
    if (skipRead.current) skipRead.current = false;
    else reread();
    const stop = changes?.(open).subscribe(reread);
    return () => {
      active = false;
      stop?.();
    };
  }, [open, read, failure, changes, attempt]);
  return last.in === open ? last.state : loading;
}
