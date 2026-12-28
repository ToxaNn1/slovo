import { createInTurn } from '../in-turn';
import type { UserState } from '../user-state/user-state';
import { userStateRecords } from '../user-state-schema';
import { OPENED_ENOUGH } from '../entries/chip-hop';

const { wordChipsOpened } = userStateRecords;

/** How many times the reader opened a Word Chip on this device, which the Chip hop goes by. */
export interface WordChipsOpened {
  /** The count, from 0 to 3, where it stops. */
  count(): Promise<number>;
  /** Counts one more opened Word Chip, up to 3. */
  markOpened(): Promise<void>;
}

/** The count of opened Word Chips, kept on the device alone (ADR 0246). */
export function createWordChipsOpened({ userState }: { userState: UserState }): WordChipsOpened {
  const inTurn = createInTurn();
  const count = async () => (await userState.read(wordChipsOpened)) ?? 0;
  return {
    count,
    markOpened: () =>
      inTurn(async () => {
        const opened = await count();
        if (opened < OPENED_ENOUGH) await userState.write(wordChipsOpened.change(opened + 1));
      }),
  };
}
