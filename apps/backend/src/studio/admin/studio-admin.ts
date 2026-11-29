import {
  MONTHLY_USD,
  type AdminStudioAction,
  type AdminStudioState,
} from '@slovo/contracts/studio';
import { eq } from 'drizzle-orm';

import type { Database } from '../../database/database';
import { studioSettings } from '../../database/schema';
import type { StudioAuth } from '../auth/studio-auth';

/** The one row of `studio_settings`. */
const SETTINGS_ID = 1;

/** The admin's «Студія» block (spec #2242): its state, its three actions and the monthly limit. */
export interface StudioAdmin {
  state(): Promise<AdminStudioState>;
  act(action: AdminStudioAction): Promise<void>;
  /** The in-app monthly cap of the model's spend, in dollars. */
  setMonthlyLimit(monthlyUsd: number): Promise<void>;
}

export function createStudioAdmin({
  database: { db },
  auth,
}: {
  readonly database: Database;
  readonly auth: StudioAuth;
}): StudioAdmin {
  /** Writes the settings' row, made with its defaults when none is kept yet. */
  const setSettings = (
    set: { serverRender: boolean; renderFailuresInRow: number } | { monthlyUsd: number },
  ) =>
    db
      .insert(studioSettings)
      .values({ id: SETTINGS_ID, ...set })
      .onConflictDoUpdate({ target: studioSettings.id, set });

  return {
    async state() {
      const [row] = await db
        .select()
        .from(studioSettings)
        .where(eq(studioSettings.id, SETTINGS_ID));
      return {
        serverRender: row?.serverRender ?? true,
        failuresInRow: row?.renderFailuresInRow ?? 0,
        signedInDevices: await auth.devices(),
        monthlyUsd: row?.monthlyUsd ?? MONTHLY_USD,
      };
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
          await setSettings({ serverRender: true, renderFailuresInRow: 0 });
          return;
      }
    },

    async setMonthlyLimit(monthlyUsd) {
      await setSettings({ monthlyUsd });
    },
  };
}
