import type { AdminStore } from '@slovo/server-core';
import { and, eq, isNull, lt, or } from 'drizzle-orm';

import type { Database } from '../database/database';
import { adminSessions, adminSignInCodes, adminUsers, recoveryCodes } from '../database/schema';

/** How an Admin user signs in: the Sign-in code, the TOTP and its recovery codes. */
export function createAdminSignIn({
  db,
}: Database): Pick<
  AdminStore,
  | 'setSignInCode'
  | 'signInCode'
  | 'deleteSignInCode'
  | 'setPendingTotp'
  | 'replaceRecoveryCodes'
  | 'recoveryCodesSaved'
  | 'confirmTotp'
  | 'clearTotp'
  | 'spendTotpStep'
  | 'spendRecoveryCode'
> {
  return {
    async setSignInCode({ email, codeHash, expiresAt }) {
      await db.transaction(async (tx) => {
        await tx
          .insert(adminSignInCodes)
          .values({ email, codeHash, expiresAt })
          .onConflictDoUpdate({ target: adminSignInCodes.email, set: { codeHash, expiresAt } });
        await tx
          .update(adminUsers)
          .set({ totpSecret: null })
          .where(and(eq(adminUsers.email, email), isNull(adminUsers.totpConfirmedAt)));
      });
    },

    async signInCode(email) {
      const [row] = await db
        .select({ codeHash: adminSignInCodes.codeHash, expiresAt: adminSignInCodes.expiresAt })
        .from(adminSignInCodes)
        .where(eq(adminSignInCodes.email, email));
      return row;
    },

    async deleteSignInCode(email) {
      await db.delete(adminSignInCodes).where(eq(adminSignInCodes.email, email));
    },

    setPendingTotp: (adminUserId, replacing, sealedSecret, codeHashes) =>
      db.transaction(async (tx) => {
        const set = await tx
          .update(adminUsers)
          .set({
            totpSecret: sealedSecret,
            totpConfirmedAt: null,
            totpLastStep: null,
            recoveryCodesRandom: true,
            unsavedRecoveryCodes: null,
          })
          .where(
            and(
              eq(adminUsers.id, adminUserId),
              replacing === null
                ? isNull(adminUsers.totpSecret)
                : eq(adminUsers.totpSecret, replacing),
            ),
          )
          .returning({ id: adminUsers.id });
        if (set.length === 0) return false;
        await tx.delete(recoveryCodes).where(eq(recoveryCodes.adminUserId, adminUserId));
        await tx
          .insert(recoveryCodes)
          .values(codeHashes.map((codeHash) => ({ codeHash, adminUserId })));
        return true;
      }),

    // The update locks the user's row to the commit, so two replacements take
    // turns and the second deletes every code of the first.
    replaceRecoveryCodes: (adminUserId, sealedSecret, codeHashes, sealedCodes) =>
      db.transaction(async (tx) => {
        const set = await tx
          .update(adminUsers)
          .set({ recoveryCodesRandom: true, unsavedRecoveryCodes: sealedCodes })
          .where(and(eq(adminUsers.id, adminUserId), eq(adminUsers.totpSecret, sealedSecret)))
          .returning({ id: adminUsers.id });
        if (set.length === 0) return false;
        await tx.delete(recoveryCodes).where(eq(recoveryCodes.adminUserId, adminUserId));
        await tx
          .insert(recoveryCodes)
          .values(codeHashes.map((codeHash) => ({ codeHash, adminUserId })));
        return true;
      }),

    async recoveryCodesSaved(adminUserId) {
      await db
        .update(adminUsers)
        .set({ unsavedRecoveryCodes: null })
        .where(eq(adminUsers.id, adminUserId));
    },

    async confirmTotp(adminUserId, sealedSecret, at) {
      const confirmed = await db
        .update(adminUsers)
        .set({ totpConfirmedAt: at })
        .where(and(eq(adminUsers.id, adminUserId), eq(adminUsers.totpSecret, sealedSecret)))
        .returning({ id: adminUsers.id });
      return confirmed.length > 0;
    },

    async clearTotp(adminUserId) {
      await db.transaction(async (tx) => {
        await tx
          .update(adminUsers)
          .set({
            totpSecret: null,
            totpConfirmedAt: null,
            totpLastStep: null,
            recoveryCodesRandom: false,
            unsavedRecoveryCodes: null,
          })
          .where(eq(adminUsers.id, adminUserId));
        await tx.delete(recoveryCodes).where(eq(recoveryCodes.adminUserId, adminUserId));
        await tx.delete(adminSessions).where(eq(adminSessions.adminUserId, adminUserId));
      });
    },

    async spendTotpStep(adminUserId, step) {
      const spent = await db
        .update(adminUsers)
        .set({ totpLastStep: step })
        .where(
          and(
            eq(adminUsers.id, adminUserId),
            or(isNull(adminUsers.totpLastStep), lt(adminUsers.totpLastStep, step)),
          ),
        )
        .returning({ id: adminUsers.id });
      return spent.length > 0;
    },

    async spendRecoveryCode(adminUserId, codeHash, at) {
      const spent = await db
        .update(recoveryCodes)
        .set({ usedAt: at })
        .where(
          and(
            eq(recoveryCodes.codeHash, codeHash),
            eq(recoveryCodes.adminUserId, adminUserId),
            isNull(recoveryCodes.usedAt),
          ),
        )
        .returning({ codeHash: recoveryCodes.codeHash });
      return spent.length > 0;
    },
  };
}
