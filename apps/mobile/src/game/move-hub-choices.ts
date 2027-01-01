import { changesOfFacts, FLASHCARDS_ROW, type UserStatePort } from '@slovo/core';

import { logError } from '../diagnostics/log';
import type { AppStore } from '../edition/active-edition';

/** The rows whose rules an earlier version kept as read: the one mode with rules, and Flashcards' guide. */
const ROWS_WITH_RULES = ['timed', FLASHCARDS_ROW];

/**
 * Moves what an earlier version kept of the Edition's Game hub in the app-level
 * store, the row chosen and the rules read, into the records of the user
 * state, once: the old keys are emptied after it. A record the user state
 * already holds is newer and stays. A write that fails is logged and leaves
 * the old keys for the next launch. Only for a user state the device keeps:
 * one in memory would lose them.
 */
export async function moveHubChoices({
  editionId,
  appStore,
  port,
}: {
  editionId: string;
  appStore: AppStore;
  port: UserStatePort;
}): Promise<void> {
  const choiceKey = `gameHubMode.${editionId}`;
  const rulesKey = (row: string) => `gameRulesSeen.${editionId}.${row}`;
  const chosen = appStore.get(choiceKey);
  const read = ROWS_WITH_RULES.filter((row) => appStore.get(rulesKey(row)) === 'seen');
  const old = changesOfFacts({
    ...(chosen === undefined || chosen === '' ? {} : { gameHubChoice: chosen }),
    gameRulesSeen: Object.fromEntries(read.map((row) => [row, true as const])),
  });
  if (old.size === 0) return;
  try {
    const missing = new Map<string, string | undefined>();
    for (const [key, text] of old) {
      if ((await port.get(key)) === undefined) missing.set(key, text);
    }
    await port.write(missing);
  } catch (error) {
    logError('Could not move what the Game hub kept into the user state', error);
    return;
  }
  for (const key of [choiceKey, ...read.map(rulesKey)]) appStore.set(key, '');
}
