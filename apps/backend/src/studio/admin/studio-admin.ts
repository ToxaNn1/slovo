import type { AdminStudioAction, AdminStudioState } from '@slovo/contracts/studio';

import type { Database } from '../../database/database';
import type { StudioAuth } from '../auth/studio-auth';
import { createLimitSettings } from '../limits/studio-limits';

/** The admin's «Студія» block (spec #2242): its state, its three actions and the monthly limit. */
export interface StudioAdmin {
  state(): Promise<AdminStudioState>;
  act(action: AdminStudioAction): Promise<void>;
  /** The in-app monthly cap of the model's spend, in dollars. */
  setMonthlyLimit(monthlyUsd: number): Promise<void>;
}

export function createStudioAdmin({
  database,
  auth,
}: {
  readonly database: Database;
  readonly auth: StudioAuth;
}): StudioAdmin {
  const limits = createLimitSettings(database);
  return {
    async state() {
      return { ...(await limits.state()), signedInDevices: await auth.devices() };
    },

    async act(action) {
      switch (action.action) {
        case 'sign-out-everywhere':
          await auth.signOutEverywhere();
          return;
        case 'change-password':
          await auth.changePassword(action.password);
          return;
        case 'enable-server-render':
          await limits.enableServerRender();
          return;
      }
    },

    async setMonthlyLimit(monthlyUsd) {
      await limits.setMonthlyUsd(monthlyUsd);
    },
  };
}
