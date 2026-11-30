import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

import { ACTION_PAGE_SIZE } from '@slovo/contracts/admin-api';
import type { Action, AdminStore, AdminTotp, AdminUser, SecretVault } from '@slovo/server-core';
import { and, asc, count, desc, eq, gte, isNull, lt, or, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import {
  actionLog,
  adminSessions,
  adminSignInCodes,
  adminUsers,
  agentRequests,
  agentTokens,
  recoveryCodes,
} from '../database/schema';

/** The admin's identities and its Action log, in their own tables (ADR 0088). */
export function createAdminStore({ db }: Database): AdminStore {
  const userOf = (row: typeof adminUsers.$inferSelect): AdminUser => {
    const totp: AdminTotp =
      row.totpSecret === null
        ? { state: 'none' }
        : {
            state: row.totpConfirmedAt === null ? 'pending' : 'on',
            sealedSecret: row.totpSecret,
          };
    return { id: row.id, email: row.email, role: row.role, totp };
  };
  const active = eq(adminUsers.state, 'active');
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

  /**
   * Whether the user is the one active Власник left, with every active
   * Власник's row locked to the commit: two Власники demoting or removing
   * each other at once take turns, and the second finds the first gone.
   */
  async function lastOwner(tx: Tx, adminUserId: string): Promise<boolean> {
    const owners = await tx
      .select({ id: adminUsers.id })
      .from(adminUsers)
      .where(and(active, eq(adminUsers.role, 'owner')))
      .orderBy(asc(adminUsers.id))
      .for('update');
    return owners.length === 1 && owners[0]?.id === adminUserId;
  }
  const sessionsWith = (where: ReturnType<typeof eq>) =>
    db
      .select({ session: adminSessions, user: adminUsers })
      .from(adminSessions)
      .innerJoin(adminUsers, eq(adminSessions.adminUserId, adminUsers.id))
      .where(and(where, active))
      .orderBy(desc(adminSessions.createdAt))
      .then((rows) =>
        rows.map(({ session, user }) => ({
          tokenHash: session.tokenHash,
          user: userOf(user),
          createdAt: session.createdAt,
          lastSeenAt: session.lastSeenAt,
          expiresAt: session.expiresAt,
        })),
      );

  return {
    async adminUserByEmail(email) {
      const [row] = await db
        .select()
        .from(adminUsers)
        .where(and(eq(adminUsers.email, email), active));
      return row === undefined ? undefined : userOf(row);
    },

    async setSignInCode({ email, codeHash, expiresAt }) {
      await db
        .insert(adminSignInCodes)
        .values({ email, codeHash, expiresAt })
        .onConflictDoUpdate({ target: adminSignInCodes.email, set: { codeHash, expiresAt } });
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
          .set({ totpSecret: sealedSecret, totpConfirmedAt: null, totpLastStep: null })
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

    async confirmTotp(adminUserId, at) {
      await db
        .update(adminUsers)
        .set({ totpConfirmedAt: at })
        .where(eq(adminUsers.id, adminUserId));
    },

    async clearTotp(adminUserId) {
      await db.transaction(async (tx) => {
        await tx
          .update(adminUsers)
          .set({ totpSecret: null, totpConfirmedAt: null, totpLastStep: null })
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

    async addAdminSession({ tokenHash, adminUserId, createdAt, expiresAt }) {
      await db
        .insert(adminSessions)
        .values({ tokenHash, adminUserId, createdAt, lastSeenAt: createdAt, expiresAt });
    },

    async adminSession(tokenHash) {
      const [row] = await sessionsWith(eq(adminSessions.tokenHash, tokenHash));
      return row;
    },

    async touchAdminSession(tokenHash, at) {
      await db
        .update(adminSessions)
        .set({ lastSeenAt: at })
        .where(eq(adminSessions.tokenHash, tokenHash));
    },

    adminSessionsOf: (adminUserId) => sessionsWith(eq(adminSessions.adminUserId, adminUserId)),

    async deleteAdminSession(tokenHash) {
      await db.delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash));
    },

    async deleteAdminSessionsOf(adminUserId) {
      await db.delete(adminSessions).where(eq(adminSessions.adminUserId, adminUserId));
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
          })
          .where(and(eq(adminUsers.email, email), eq(adminUsers.state, 'removed')))
          .returning({ id: adminUsers.id });
        if (user === undefined) return false;
        await tx.delete(recoveryCodes).where(eq(recoveryCodes.adminUserId, user.id));
        return true;
      });
    },

    agentTokens: () =>
      db
        .select({
          name: agentTokens.name,
          createdAt: agentTokens.createdAt,
          revokedAt: agentTokens.revokedAt,
        })
        .from(agentTokens)
        .orderBy(asc(agentTokens.createdAt), asc(agentTokens.name)),

    async addAgentToken({ name, tokenHash, createdAt }) {
      const added = await db
        .insert(agentTokens)
        .values({ name, tokenHash, createdAt })
        .onConflictDoNothing()
        .returning({ name: agentTokens.name });
      return added.length > 0 ? 'added' : 'taken';
    },

    async revokeAgentToken(name, at) {
      const revoked = await db
        .update(agentTokens)
        .set({ revokedAt: at })
        .where(and(eq(agentTokens.name, name), isNull(agentTokens.revokedAt)))
        .returning({ name: agentTokens.name });
      return revoked.length > 0;
    },

    async agentNamed(tokenHash) {
      const [agent] = await db
        .select({ name: agentTokens.name })
        .from(agentTokens)
        .where(and(eq(agentTokens.tokenHash, tokenHash), isNull(agentTokens.revokedAt)));
      return agent?.name;
    },

    async countAgentRequest(name, day) {
      await db
        .insert(agentRequests)
        .values({ name, day, count: 1 })
        .onConflictDoUpdate({
          target: [agentRequests.name, agentRequests.day],
          set: { count: sql`${agentRequests.count} + 1` },
        });
    },

    agentRequestCounts: (since) =>
      db
        .select({ name: agentRequests.name, day: agentRequests.day, count: agentRequests.count })
        .from(agentRequests)
        .where(gte(agentRequests.day, since)),

    async appendAction(action) {
      await db.insert(actionLog).values(action);
    },

    async actions(editionId) {
      const rows = await db
        .select()
        .from(actionLog)
        .where(ofEdition(editionId))
        .orderBy(desc(actionLog.id))
        .limit(500);
      return rows.map(actionOf);
    },

    async actionPage(editionId, page) {
      const [rows, [counted]] = await Promise.all([
        db
          .select()
          .from(actionLog)
          .where(ofEdition(editionId))
          .orderBy(desc(actionLog.id))
          .limit(ACTION_PAGE_SIZE)
          .offset((page - 1) * ACTION_PAGE_SIZE),
        db.select({ total: count() }).from(actionLog).where(ofEdition(editionId)),
      ]);
      return { actions: rows.map(actionOf), total: counted?.total ?? 0 };
    },

    actionMoments: (since, editionId) =>
      db
        .select({ at: actionLog.at, who: actionLog.who })
        .from(actionLog)
        .where(and(gte(actionLog.at, since), ofEdition(editionId))),
  };
}

/** The rows of the Action log of the Edition when one is given. */
const ofEdition = (editionId: string | undefined) =>
  editionId === undefined ? undefined : eq(actionLog.editionId, editionId);

/** A row of the Action log as the store answers it. */
const actionOf = ({
  who,
  at,
  what,
  before,
  after,
  reason,
  editionId,
  batchId,
}: typeof actionLog.$inferSelect): Action => ({
  who,
  at,
  what,
  before: before ?? null,
  after: after ?? null,
  reason,
  editionId,
  batchId,
});

/** The SHA-256 of a token, in hex: what the admin's tables keep instead of the token. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** HMAC-SHA1, the hash of the admin's TOTP. */
export const hmacSha1 = (key: Uint8Array, message: Uint8Array) =>
  new Uint8Array(createHmac('sha1', key).update(message).digest());

/**
 * Seals the admin's TOTP secrets (AES-256-GCM) with a key derived from the
 * backend's secret, so a copy of the database alone signs no one in.
 */
export function createSecretVault(secret: string): SecretVault {
  const key = createHmac('sha256', secret).update('admin-totp').digest();
  return {
    seal(plain) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const sealed = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      return [iv, cipher.getAuthTag(), sealed].map((part) => part.toString('base64url')).join('.');
    },
    open(sealed) {
      const [iv = '', tag = '', body = ''] = sealed.split('.');
      // A tag of exactly 16 bytes: GCM would otherwise check a shorter one.
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'), {
        authTagLength: 16,
      });
      try {
        decipher.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([
          decipher.update(Buffer.from(body, 'base64url')),
          decipher.final(),
        ]).toString('utf8');
      } catch {
        // The tag fails or is cut short: another key sealed it, as before
        // `AUTH_SECRET` was rotated, or the value was changed.
        return undefined;
      }
    },
  };
}
