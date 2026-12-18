import type { AdminStore, AdminTotp, AdminUser } from '@slovo/server-core';
import { and, asc, eq } from 'drizzle-orm';

import type { Database } from '../database/database';
import { adminSessions, adminUsers, recoveryCodes } from '../database/schema';

type Transaction = Parameters<Parameters<Database['db']['transaction']>[0]>[0];

/** A row of the Admin users' table as the store answers it. */
export const userOf = (row: typeof adminUsers.$inferSelect): AdminUser => {
  const totp: AdminTotp =
    row.totpSecret === null
      ? { state: 'none' }
      : row.totpConfirmedAt === null
        ? { state: 'pending', sealedSecret: row.totpSecret }
        : {
            state: 'on',
            sealedSecret: row.totpSecret,
            recoveryCodes: !row.recoveryCodesRandom
              ? { kind: 'derived' }
              : row.unsavedRecoveryCodes === null
                ? { kind: 'random' }
                : { kind: 'unsaved', sealedCodes: row.unsavedRecoveryCodes },
          };
  return { id: row.id, email: row.email, role: row.role, totp };
};

/** The Admin users not removed. */
export const active = eq(adminUsers.state, 'active');

/**
 * Whether the user is the one active Власник left, with every active
 * Власник's row locked to the commit: two Власники demoting or removing
 * each other at once take turns, and the second finds the first gone.
 */
async function lastOwner(tx: Transaction, adminUserId: string): Promise<boolean> {
  const owners = await tx
    .select({ id: adminUsers.id })
    .from(adminUsers)
    .where(and(active, eq(adminUsers.role, 'owner')))
    .orderBy(asc(adminUsers.id))
    .for('update');
  return owners.length === 1 && owners[0]?.id === adminUserId;
}

/** The Admin users, their roles, and who is the last Власник. */
export function createAdminUsers({
  db,
}: Database): Pick<
  AdminStore,
  | 'adminUserByEmail'
  | 'hasOwner'
  | 'addAdminUser'
  | 'adminUsers'
  | 'setAdminRole'
  | 'removeAdminUser'
  | 'reactivateAdminUser'
> {
  return {
    async adminUserByEmail(email) {
      const [row] = await db
        .select()
        .from(adminUsers)
        .where(and(eq(adminUsers.email, email), active));
      return row === undefined ? undefined : userOf(row);
    },

    async hasOwner() {
      const [owner] = await db
        .select({ id: adminUsers.id })
        .from(adminUsers)
        .where(and(eq(adminUsers.role, 'owner'), eq(adminUsers.state, 'active')))
        .limit(1);
      return owner !== undefined;
    },

    async addAdminUser({ email, role, createdAt }) {
      const added = await db
        .insert(adminUsers)
        .values({ email, role, state: 'active', createdAt })
        .onConflictDoNothing()
        .returning({ id: adminUsers.id });
      return added.length > 0 ? 'added' : 'taken';
    },

    async adminUsers() {
      const rows = await db.select().from(adminUsers).where(active).orderBy(asc(adminUsers.email));
      return rows.map(userOf);
    },

    setAdminRole: (adminUserId, role) =>
      db.transaction(async (tx) => {
        if (role !== 'owner' && (await lastOwner(tx, adminUserId))) return 'last-owner';
        await tx.update(adminUsers).set({ role }).where(eq(adminUsers.id, adminUserId));
        return 'done';
      }),

    removeAdminUser: (adminUserId) =>
      db.transaction(async (tx) => {
        if (await lastOwner(tx, adminUserId)) return 'last-owner';
        await tx.update(adminUsers).set({ state: 'removed' }).where(eq(adminUsers.id, adminUserId));
        await tx.delete(adminSessions).where(eq(adminSessions.adminUserId, adminUserId));
        return 'done';
      }),

    async reactivateAdminUser(email, role) {
      return db.transaction(async (tx) => {
        const [user] = await tx
          .update(adminUsers)
          .set({
            state: 'active',
            role,
            totpSecret: null,
            totpConfirmedAt: null,
            totpLastStep: null,
            recoveryCodesRandom: false,
            unsavedRecoveryCodes: null,
          })
          .where(and(eq(adminUsers.email, email), eq(adminUsers.state, 'removed')))
          .returning({ id: adminUsers.id });
        if (user === undefined) return false;
        await tx.delete(recoveryCodes).where(eq(recoveryCodes.adminUserId, user.id));
        return true;
      });
    },
  };
}
