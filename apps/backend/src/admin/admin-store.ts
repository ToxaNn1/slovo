import type { AdminStore } from '@slovo/server-core';

import type { Database } from '../database/database';
import { createActionLog } from './admin-store-action-log';
import { createAdminUsers } from './admin-store-admin-users';
import { createAgentTokens } from './admin-store-agent-tokens';
import { createAdminSessions } from './admin-store-sessions';
import { createAdminSignIn } from './admin-store-sign-in';

export { createSecretVault, hashToken, hmacSha1 } from './admin-store-secrets';

/** The admin's identities and its Action log, in their own tables (ADR 0088). */
export function createAdminStore(database: Database): AdminStore {
  return {
    ...createAdminUsers(database),
    ...createAdminSignIn(database),
    ...createAdminSessions(database),
    ...createAgentTokens(database),
    ...createActionLog(database),
  };
}
