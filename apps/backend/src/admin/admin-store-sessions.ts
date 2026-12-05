import type { AdminStore } from '@slovo/server-core';
import { and, desc, eq } from 'drizzle-orm';

import type { Database } from '../database/database';
import { adminSessions, adminUsers } from '../database/schema';
import { active, userOf } from './admin-store-admin-users';

/** The sessions of the active Admin users. */
export function createAdminSessions({
  db,
}: Database): Pick<
  AdminStore,
  | 'addAdminSession'
  | 'adminSession'
  | 'touchAdminSession'
  | 'adminSessionsOf'
  | 'deleteAdminSession'
  | 'deleteAdminSessionsOf'
> {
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
  };
}
