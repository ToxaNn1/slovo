import type { AdminStore } from '@slovo/server-core';
import { and, asc, eq, gte, isNull, sql } from 'drizzle-orm';

import type { Database } from '../database/database';
import { agentRequests, agentTokens } from '../database/schema';

/** The Agent tokens and the requests counted for each per day. */
export function createAgentTokens({
  db,
}: Database): Pick<
  AdminStore,
  | 'agentTokens'
  | 'addAgentToken'
  | 'revokeAgentToken'
  | 'agentNamed'
  | 'countAgentRequest'
  | 'agentRequestCounts'
> {
  return {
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
  };
}
