import type { PendingWrite } from '../confirm-dialog';

/** A write of Безпека, which may take a fresh TOTP beside the reason; `totp` is empty when it takes none. */
export interface SecurityWrite extends Omit<PendingWrite, 'run'> {
  readonly asksTotp?: boolean;
  readonly run: (reason: string, totp: string) => Promise<unknown>;
}

export type Confirm = (write: SecurityWrite) => void;
