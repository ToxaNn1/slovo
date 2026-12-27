import type { ActionKey } from '@slovo/contracts';

import type { Action, ActionEntry, Actor, Clock, Json, LoggedAction, Random } from '../ports';
import {
  countPerKyivDay,
  kyivDateOf,
  kyivDaysSince,
  lastKyivDays,
  type DayCount,
} from '../kyiv-days';

/** The Kyiv days the Action log's chart covers, today included. */
const ACTION_DAYS = 14;
/** The Kyiv days an Агент's chart covers, today included. */
const AGENT_DAYS = 7;

export type { Action, ActionEntry, Actor, LoggedAction } from '../ports';

/** The role of an Admin user: Власник does everything, Адмін everything but Безпека (ADR 0088). */
export type AdminRole = 'owner' | 'admin';

/** Where an Admin user's TOTP stands: none yet, set up but never used to sign in, or on. */
export type AdminTotp =
  | { readonly state: 'none' }
  | { readonly state: 'pending'; readonly sealedSecret: string }
  | {
      readonly state: 'on';
      readonly sealedSecret: string;
      /**
       * The recovery codes in force: `random` ones drawn at enrolment or
       * saved by the Admin user; `unsaved` random ones that replaced the
       * derived ones, sealed in full until the Admin user says they are
       * saved; or the `derived` ones made from the TOTP secret before #2737,
       * which no longer sign in and give way to random ones at the next
       * sign-in.
       */
      readonly recoveryCodes:
        | { readonly kind: 'random' }
        | { readonly kind: 'unsaved'; readonly sealedCodes: string }
        | { readonly kind: 'derived' };
    };

/** Seals a secret the store keeps, and opens it again. */
export interface SecretVault {
  seal(plain: string): string;
  /** The plain secret; undefined for a seal this vault's key did not make. */
  open(sealed: string): string | undefined;
}

/** An active Admin user, as the sign-in knows them. */
export interface AdminUser {
  readonly id: string;
  readonly email: string;
  readonly role: AdminRole;
  readonly totp: AdminTotp;
}

/** A signed-in admin session, by the hash of its cookie's token. */
export interface AdminSessionRow {
  readonly tokenHash: string;
  readonly user: AdminUser;
  readonly createdAt: Date;
  readonly lastSeenAt: Date;
  readonly expiresAt: Date;
}

/** The admin's identities and its Action log, kept by the backend apart from the Accounts. */
export interface AdminStore {
  /** The active Admin user of the email, trimmed and lower case. */
  adminUserByEmail(email: string): Promise<AdminUser | undefined>;
  /**
   * Keeps the email's one emailed code, by hash, in place of any before it,
   * and drops the pending TOTP secret an earlier code showed.
   */
  setSignInCode(code: { email: string; codeHash: string; expiresAt: Date }): Promise<void>;
  /** The email's emailed code, by hash. */
  signInCode(email: string): Promise<{ codeHash: string; expiresAt: Date } | undefined>;
  deleteSignInCode(email: string): Promise<void>;
  /**
   * Sets a sealed TOTP secret not yet used, and the recovery codes by hash, in
   * place of the sealed secret `replacing` (`null`: none); `false`, setting
   * nothing, when the user's secret is no longer that one.
   */
  setPendingTotp(
    adminUserId: string,
    replacing: string | null,
    sealedSecret: string,
    recoveryCodeHashes: readonly string[],
  ): Promise<boolean>;
  /**
   * Sets new random recovery codes by hash in place of all the user's codes,
   * kept sealed in full as unsaved until `recoveryCodesSaved`, while the
   * user's sealed secret is still `sealedSecret`; `false`, setting nothing,
   * when it is not.
   */
  replaceRecoveryCodes(
    adminUserId: string,
    sealedSecret: string,
    recoveryCodeHashes: readonly string[],
    sealedCodes: string,
  ): Promise<boolean>;
  /** Forgets the sealed copy of the user's unsaved recovery codes: they are saved. */
  recoveryCodesSaved(adminUserId: string): Promise<void>;
  /**
   * Turns the pending TOTP on, as it has signed in once, while the user's
   * sealed secret is still `sealedSecret`; `false`, turning nothing on, when
   * it is not.
   */
  confirmTotp(adminUserId: string, sealedSecret: string, at: Date): Promise<boolean>;
  /**
   * Clears the user's TOTP and recovery codes and ends their sessions, so the
   * next sign-in sets the TOTP up afresh.
   */
  clearTotp(adminUserId: string): Promise<void>;
  /**
   * Spends the TOTP step: keeps it as the user's last; `false` when the last
   * step that signed in is this one or later.
   */
  spendTotpStep(adminUserId: string, step: number): Promise<boolean>;
  /** Spends the recovery code; `false` when it is not one of the user's unspent codes. */
  spendRecoveryCode(adminUserId: string, codeHash: string, at: Date): Promise<boolean>;
  addAdminSession(session: {
    tokenHash: string;
    adminUserId: string;
    createdAt: Date;
    expiresAt: Date;
  }): Promise<void>;
  /** The session of an active Admin user under the hash. */
  adminSession(tokenHash: string): Promise<AdminSessionRow | undefined>;
  touchAdminSession(tokenHash: string, at: Date): Promise<void>;
  /** The Admin user's sessions, newest first. */
  adminSessionsOf(adminUserId: string): Promise<readonly AdminSessionRow[]>;
  deleteAdminSession(tokenHash: string): Promise<void>;
  deleteAdminSessionsOf(adminUserId: string): Promise<void>;
  /** Whether at least one Власник is active. */
  hasOwner(): Promise<boolean>;
  /** Adds an Admin user; `taken` when the email has one already. */
  addAdminUser(user: {
    email: string;
    role: AdminRole;
    createdAt: Date;
  }): Promise<'added' | 'taken'>;
  /** The active Admin users, by email. */
  adminUsers(): Promise<readonly AdminUser[]>;
  /**
   * Sets the role of an active Admin user; `last-owner`, changing nothing,
   * when it would leave no active Власник.
   */
  setAdminRole(adminUserId: string, role: AdminRole): Promise<'done' | 'last-owner'>;
  /**
   * Removes the Admin user's access: their state turns `removed` and their
   * sessions end; `last-owner`, changing nothing, when they are the one
   * active Власник left.
   */
  removeAdminUser(adminUserId: string): Promise<'done' | 'last-owner'>;
  /**
   * Gives a removed Admin user of the email access again under the role, with
   * no TOTP and no recovery codes, so they set them up afresh; `false` when
   * the email has no removed Admin user.
   */
  reactivateAdminUser(email: string, role: AdminRole): Promise<boolean>;
  /** Every Агент token by name, revoked or not, the hash left out. */
  agentTokens(): Promise<readonly AgentToken[]>;
  /** Adds an Агент token by its hash; `taken` when the name has a token, revoked or not. */
  addAgentToken(token: {
    name: string;
    tokenHash: string;
    createdAt: Date;
  }): Promise<'added' | 'taken'>;
  /** Revokes the name's token; `false` when it has none that is not revoked. */
  revokeAgentToken(name: string, at: Date): Promise<boolean>;
  /** The name of the Агент whose token is not revoked and hashes to `tokenHash`. */
  agentNamed(tokenHash: string): Promise<string | undefined>;
  /** Adds one to the authenticated requests the named Агент made on the Kyiv day `YYYY-MM-DD`. */
  countAgentRequest(name: string, day: string): Promise<void>;
  /** The requests each Агент made on each Kyiv day `YYYY-MM-DD` from `since` on, the days with none left out. */
  agentRequestCounts(since: string): Promise<readonly AgentRequestCount[]>;
  /** Appends a row to the Action log: the one write path of the log. */
  appendAction(action: LoggedAction): Promise<void>;
  /** The 500 newest rows of the Action log, newest first, of the Edition when one is given. */
  actions(editionId?: string): Promise<readonly Action[]>;
  /** One page of the Action log, newest first, of the Edition when one is given, and the count of every row. */
  actionPage(editionId: string | undefined, page: number): Promise<ActionPage>;
  /** Who wrote each row of the Action log at or after `since`, and when, of the Edition when one is given. */
  actionMoments(since: Date, editionId?: string): Promise<readonly ActionMoment[]>;
}

/** The authenticated requests one Агент made on one Kyiv day `YYYY-MM-DD`. */
export interface AgentRequestCount {
  readonly name: string;
  readonly day: string;
  readonly count: number;
}

/** When a row of the Action log was written, and by whom. */
export interface ActionMoment {
  readonly at: Date;
  readonly who: Actor;
}

/** One page of the Action log and the count of every row its filter matches. */
export interface ActionPage {
  readonly actions: readonly Action[];
  readonly total: number;
}

/** An Агент token as Безпека lists it: never the token, nor its hash. */
export interface AgentToken {
  readonly name: string;
  readonly createdAt: Date;
  readonly revokedAt: Date | null;
}

export type AddAgentResult =
  | { readonly ok: true; readonly token: string }
  | { readonly ok: false; readonly reason: 'name-taken' };

/** A write of Безпека done, or refused by name. */
export type AccessResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'taken' | 'self' | 'unknown' };

/** A change refused because it would leave no active Власник. */
export interface LastOwner {
  readonly ok: false;
  readonly reason: 'last-owner';
}

/** Who wrote a change of Безпека, and why. */
export interface AccessWrite {
  readonly who: Actor;
  readonly reason: string | null;
}

/** Admin users, Агент tokens and the Action log (ADR 0088). */
export interface AdminAccess {
  /** Whether the admin is on: at least one Власник exists. */
  isOn(): Promise<boolean>;
  /** Appends a change to the Action log, stamped with the clock. */
  log(entry: ActionEntry): Promise<void>;
  /** The 500 newest rows of the Action log, newest first, of the Edition when one is given. */
  actions(editionId?: string): Promise<readonly Action[]>;
  /** One page of the Action log, newest first, of the Edition when one is given, and the count of every row. */
  actionPage(editionId: string | undefined, page: number): Promise<ActionPage>;
  /** The rows of the Action log on each of the last ACTION_DAYS Kyiv days, oldest first, of the Edition when one is given. */
  actionsPerDay(editionId?: string): Promise<readonly DayCount[]>;
  /** For each named Агент, the rows it wrote on each of the last AGENT_DAYS Kyiv days, oldest first. */
  agentActionsPerDay(names: readonly string[]): Promise<ReadonlyMap<string, readonly DayCount[]>>;
  /** For each named Агент, its authenticated requests on each of the last AGENT_DAYS Kyiv days, oldest first. */
  agentRequestsPerDay(names: readonly string[]): Promise<ReadonlyMap<string, readonly DayCount[]>>;
  /** Adds a Власник by a server command, and logs it. */
  addOwner(email: string, command: string): Promise<'added' | 'taken'>;
  /** The active Admin users, by email. */
  people(): Promise<readonly AdminUser[]>;
  /**
   * Gives the email access under the role, then tells the person through
   * `announce` and logs it; `taken` when it has access already, and then no
   * one is told. When `announce` throws, the access is taken back, so the
   * invite can be made again.
   */
  invite(
    email: string,
    role: AdminRole,
    write: AccessWrite,
    announce: (email: string) => Promise<void>,
  ): Promise<AccessResult>;
  /**
   * Changes the role of a person other than the writer, and logs it; never
   * the role of the one active Власник left.
   */
  setRole(email: string, role: AdminRole, write: AccessWrite): Promise<AccessResult | LastOwner>;
  /**
   * Removes the access of a person other than the writer, ending their
   * sessions, and logs it; never the access of the one active Власник left.
   */
  remove(email: string, write: AccessWrite): Promise<AccessResult | LastOwner>;
  /**
   * Clears an active Admin user's TOTP, recovery codes and sessions by a
   * server command, and logs it: the one way to set up a TOTP again once it is
   * on; `false` when the email has no active Admin user.
   */
  resetTotp(email: string, command: string): Promise<boolean>;
  /** Every Агент token by name, revoked or not. */
  agents(): Promise<readonly AgentToken[]>;
  /** Issues an Агент token, answered once and kept as its hash, and logs it. */
  addAgent(name: string, write: AccessWrite): Promise<AddAgentResult>;
  /** Revokes the Агент's token, and logs it; `false` when it has none to revoke. */
  revokeAgent(name: string, write: AccessWrite): Promise<boolean>;
  /** The Агент a bearer token authenticates, if any, its request counted for the Kyiv day. */
  agentOf(token: string): Promise<string | undefined>;
}

const TOKEN_LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
/** 40 letters of 62: over 230 bits, beyond any guessing. */
const TOKEN_LENGTH = 40;
const TOKEN_PREFIX = 'slovo_agent_';

export function createAdminAccess({
  store,
  clock,
  random,
  hash,
}: {
  store: AdminStore;
  clock: Clock;
  random: Random;
  /** A one-way hash of a token, the one the store keeps instead of the token. */
  hash: (token: string) => string;
}): AdminAccess {
  const log = (entry: ActionEntry) => store.appendAction({ ...entry, at: clock.now() });
  const logBy = ({ who, reason }: AccessWrite, what: ActionKey, before: Json, after: Json) =>
    log({ who, what, before, after, reason, editionId: null, batchId: null });
  const normal = (email: string) => email.trim().toLowerCase();
  const isWriter = (who: Actor, email: string) => who.kind === 'admin-user' && who.email === email;

  return {
    isOn: () => store.hasOwner(),
    log,
    actions: (editionId) => store.actions(editionId),
    actionPage: (editionId, page) => store.actionPage(editionId, page),

    async actionsPerDay(editionId) {
      const now = clock.now();
      const moments = await store.actionMoments(kyivDaysSince(now, ACTION_DAYS), editionId);
      return countPerKyivDay(
        moments.map(({ at }) => at),
        now,
        ACTION_DAYS,
      );
    },

    async agentActionsPerDay(names) {
      const now = clock.now();
      const moments = await store.actionMoments(kyivDaysSince(now, AGENT_DAYS));
      return new Map(
        names.map((name) => [
          name,
          countPerKyivDay(
            moments.flatMap(({ at, who }) =>
              who.kind === 'agent' && who.name === name ? [at] : [],
            ),
            now,
            AGENT_DAYS,
          ),
        ]),
      );
    },

    async agentRequestsPerDay(names) {
      const days = lastKyivDays(clock.now(), AGENT_DAYS);
      const counts = await store.agentRequestCounts(days[0] ?? '');
      return new Map(
        names.map((name) => [
          name,
          days.map((date) => ({
            date,
            count: counts.find((kept) => kept.name === name && kept.day === date)?.count ?? 0,
          })),
        ]),
      );
    },

    async addOwner(email, command) {
      const normalized = normal(email);
      const added = await store.addAdminUser({
        email: normalized,
        role: 'owner',
        createdAt: clock.now(),
      });
      if (added === 'added') {
        await logBy({ who: { kind: 'command', command }, reason: null }, 'admin.owner.add', null, {
          email: normalized,
          role: 'owner',
        });
      }
      return added;
    },

    people: () => store.adminUsers(),

    async invite(email, role, write, announce) {
      const normalized = normal(email);
      if ((await store.adminUserByEmail(normalized)) !== undefined) {
        return { ok: false, reason: 'taken' };
      }
      const added = await store.addAdminUser({ email: normalized, role, createdAt: clock.now() });
      if (added === 'taken' && !(await store.reactivateAdminUser(normalized, role))) {
        return { ok: false, reason: 'taken' };
      }
      try {
        await announce(normalized);
      } catch (error) {
        const user = await store.adminUserByEmail(normalized);
        if (user !== undefined) await store.removeAdminUser(user.id);
        throw error;
      }
      await logBy(write, 'admin.user.invite', null, { email: normalized, role });
      return { ok: true };
    },

    async setRole(email, role, write) {
      const normalized = normal(email);
      if (isWriter(write.who, normalized)) return { ok: false, reason: 'self' };
      const user = await store.adminUserByEmail(normalized);
      if (user === undefined) return { ok: false, reason: 'unknown' };
      if ((await store.setAdminRole(user.id, role)) === 'last-owner') {
        return { ok: false, reason: 'last-owner' };
      }
      await logBy(
        write,
        'admin.user.role',
        { email: normalized, role: user.role },
        {
          email: normalized,
          role,
        },
      );
      return { ok: true };
    },

    async remove(email, write) {
      const normalized = normal(email);
      if (isWriter(write.who, normalized)) return { ok: false, reason: 'self' };
      const user = await store.adminUserByEmail(normalized);
      if (user === undefined) return { ok: false, reason: 'unknown' };
      if ((await store.removeAdminUser(user.id)) === 'last-owner') {
        return { ok: false, reason: 'last-owner' };
      }
      await logBy(write, 'admin.user.remove', { email: normalized, role: user.role }, null);
      return { ok: true };
    },

    async resetTotp(email, command) {
      const normalized = normal(email);
      const user = await store.adminUserByEmail(normalized);
      if (user === undefined) return false;
      await store.clearTotp(user.id);
      await logBy(
        { who: { kind: 'command', command }, reason: null },
        'admin.user.totp-reset',
        { email: normalized, role: user.role },
        { email: normalized, role: user.role },
      );
      return true;
    },

    agents: () => store.agentTokens(),

    async addAgent(name, write) {
      const letters = Array.from({ length: TOKEN_LENGTH }, () =>
        TOKEN_LETTERS.charAt(random.int(TOKEN_LETTERS.length)),
      );
      const token = TOKEN_PREFIX + letters.join('');
      const added = await store.addAgentToken({
        name,
        tokenHash: hash(token),
        createdAt: clock.now(),
      });
      if (added === 'taken') return { ok: false, reason: 'name-taken' };
      await logBy(write, 'admin.agent.add', null, { name });
      return { ok: true, token };
    },

    async revokeAgent(name, write) {
      const revoked = await store.revokeAgentToken(name, clock.now());
      if (revoked) {
        await logBy(write, 'admin.agent.revoke', { name }, { name, revoked: true });
      }
      return revoked;
    },

    async agentOf(token) {
      if (!token.startsWith(TOKEN_PREFIX)) return undefined;
      const name = await store.agentNamed(hash(token));
      if (name !== undefined) await store.countAgentRequest(name, kyivDateOf(clock.now()));
      return name;
    },
  };
}
