import { randomUUID } from 'node:crypto';

import { systemClock } from '@slovo/server-core';
import { describe, expect, it, onTestFinished } from 'vitest';

import { createDatabase } from '../database/database';
import { createEditions } from '../edition/editions';
import { runSwitchesCommand } from '../edition/switches-command';
import {
  adminHeaders,
  createTestDatabase,
  passTime,
  signedInAdmin,
  signInAdmin,
  silentLogger,
  testApp,
  testDatabaseUrl,
  testEditions,
} from '../test-support';
import { createAdminStore } from './admin-store';

const newEmail = () => `person-${randomUUID()}@example.com`;
const newName = () => `agent-${randomUUID().slice(0, 8)}`;
const DAY = 24 * 60 * 60 * 1000;
/** The Kyiv day `YYYY-MM-DD` of the time `daysAgo` whole days before now. */
const kyivDate = (daysAgo: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(
    new Date(Date.now() - daysAgo * DAY),
  );
/** The `count` of each of the last `days` Kyiv days, oldest first, from a count per days ago. */
const perDay = (days: number, counts: Readonly<Record<number, number>>) =>
  Array.from({ length: days }, (_, index) => {
    const daysAgo = days - 1 - index;
    return { date: kyivDate(daysAgo), count: counts[daysAgo] ?? 0 };
  });
const bearer = (token: string) => ({ ...adminHeaders(), authorization: `Bearer ${token}` });

/** The code that refused the one rejected call of a race where exactly one call wins. */
function refusalOfLoser(results: readonly PromiseSettledResult<unknown>[]): unknown {
  expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  const [loser, ...others] = results.filter((result) => result.status === 'rejected');
  expect(others).toHaveLength(0);
  const reason: unknown = loser?.reason;
  return typeof reason === 'object' && reason !== null && 'code' in reason ? reason.code : reason;
}

/** A backend whose admin is on, with a signed-in Власник. */
async function ownerOn(...editionIds: string[]) {
  const folder = testEditions(editionIds);
  const app = testApp({ editions: folder.read() });
  const owner = await signedInAdmin(app, 'owner');
  const editions = createEditions({
    database: app.database,
    clock: systemClock,
    editions: folder.read(),
    alerts: app.alerts,
  });
  return { ...app, owner, editions, store: createAdminStore(app.database) };
}

describe('people and access', () => {
  it('lets a Власник invite an Адмін, who signs in and is refused on Безпека', async () => {
    const backend = await ownerOn();
    const email = newEmail();

    await backend.owner.client.admin.invite({ email, role: 'admin', reason: 'a new editor' });

    expect(backend.mailer.sent.some((mail) => mail.to === email)).toBe(true);
    const { people } = await backend.owner.client.admin.people();
    expect(people).toContainEqual({ email, role: 'admin', signedInYet: false });

    const invitee = await signInAdmin(backend, email);
    await expect(invitee.client.admin.me()).resolves.toEqual({ email, role: 'admin' });
    await expect(invitee.client.admin.people()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(invitee.client.admin.actions({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      invitee.client.admin.issueAgentToken({ name: newName(), reason: 'try' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await backend.owner.client.admin.people()).people).toContainEqual({
      email,
      role: 'admin',
      signedInYet: true,
    });
  });

  it('ends the access of a removed person, and logs each write with before and after', async () => {
    const backend = await ownerOn();
    const email = newEmail();
    await backend.owner.client.admin.invite({ email, role: 'admin', reason: 'help' });
    const invitee = await signInAdmin(backend, email);

    await backend.owner.client.admin.setRole({
      email,
      role: 'owner',
      totp: backend.owner.nextTotp(),
      reason: 'trusted',
    });
    await backend.owner.client.admin.removePerson({ email, reason: 'left the team' });

    await expect(invitee.client.admin.me()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    const sent = backend.mailer.sent.length;
    await backend.clientWith(adminHeaders()).admin.requestCode({ email });
    expect(backend.mailer.sent).toHaveLength(sent);
    expect((await backend.owner.client.admin.people()).people.map((p) => p.email)).not.toContain(
      email,
    );

    const { actions } = await backend.owner.client.admin.actions({});
    const mine = actions.filter(
      (row) =>
        JSON.stringify(row.before).includes(email) || JSON.stringify(row.after).includes(email),
    );
    const who = { kind: 'admin-user', email: backend.owner.email };
    expect(mine).toMatchObject([
      {
        who,
        what: 'admin.user.remove',
        before: { email, role: 'owner' },
        after: null,
        reason: 'left the team',
      },
      {
        who,
        what: 'admin.user.role',
        before: { email, role: 'admin' },
        after: { email, role: 'owner' },
        reason: 'trusted',
      },
      {
        who,
        what: 'admin.user.invite',
        before: null,
        after: { email, role: 'admin' },
        reason: 'help',
      },
    ]);
  });

  it('lets a removed person be invited again, to enrol afresh', async () => {
    const backend = await ownerOn();
    const email = newEmail();
    await backend.owner.client.admin.invite({ email, role: 'admin', reason: 'help' });
    await signInAdmin(backend, email);
    await backend.owner.client.admin.removePerson({ email, reason: 'left' });

    await backend.owner.client.admin.invite({
      email,
      role: 'owner',
      totp: backend.owner.nextTotp(),
      reason: 'back',
    });

    const again = await signInAdmin(backend, email);
    await expect(again.client.admin.me()).resolves.toEqual({ email, role: 'owner' });
  });

  it('makes a person a Власник only with a fresh TOTP of the Власник calling', async () => {
    const backend = await ownerOn();
    const { admin } = backend.owner.client;
    const email = newEmail();
    const invited = () =>
      createAdminStore(backend.database)
        .adminUserByEmail(email)
        .then((user) => user?.role);

    await expect(admin.invite({ email, role: 'owner', reason: 'x' })).rejects.toMatchObject({
      code: 'TOTP_REQUIRED',
    });
    await expect(
      admin.invite({ email, role: 'owner', totp: 'wrong!', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'WRONG_CODE', data: { attemptsLeft: 2 } });
    expect(await invited()).toBeUndefined();
    expect(backend.mailer.sent.filter((mail) => mail.to === email)).toEqual([]);

    // An Адмін needs none; the same person then rises to Власник with one.
    await admin.invite({ email, role: 'admin', reason: 'help' });
    await expect(admin.setRole({ email, role: 'owner', reason: 'x' })).rejects.toMatchObject({
      code: 'TOTP_REQUIRED',
    });
    const totp = backend.owner.nextTotp();
    await admin.setRole({ email, role: 'owner', totp, reason: 'trusted' });
    expect(await invited()).toBe('owner');

    // The TOTP is spent, and down to Адмін takes none.
    await admin.setRole({ email, role: 'admin', reason: 'back' });
    await expect(admin.setRole({ email, role: 'owner', totp, reason: 'x' })).rejects.toMatchObject({
      code: 'WRONG_CODE',
    });
    expect(await invited()).toBe('admin');
  });

  it('refuses every TOTP for a while after three wrong ones', async () => {
    const backend = await ownerOn();
    const grant = (totp: string) =>
      backend.owner.client.admin.invite({ email: newEmail(), role: 'owner', totp, reason: 'x' });
    for (let attempt = 0; attempt < 3; attempt++) await grant('wrong!').catch(() => undefined);

    await expect(grant(backend.owner.nextTotp())).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });
  });

  it('refuses an active email, and the Власник removing or demoting themself', async () => {
    const backend = await ownerOn();
    const { email } = backend.owner;
    const { admin } = backend.owner.client;

    await expect(admin.invite({ email, role: 'admin', reason: 'x' })).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { refusal: 'taken' },
    });
    await expect(admin.setRole({ email, role: 'admin', reason: 'x' })).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { refusal: 'self' },
    });
    await expect(admin.removePerson({ email, reason: 'x' })).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { refusal: 'self' },
    });
    await expect(admin.removePerson({ email: newEmail(), reason: 'x' })).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { refusal: 'unknown' },
    });
  });

  it('keeps one active Власник when two demote or remove each other at once', async () => {
    // A database of the test's own: the file's has the Власники of other tests.
    const own = await createTestDatabase(testDatabaseUrl());
    onTestFinished(() => own.drop());
    const database = createDatabase(own.url, silentLogger);
    onTestFinished(() => database.close());
    const app = testApp({ database });
    const first = await signedInAdmin(app, 'owner');
    const second = await signedInAdmin(app, 'owner');
    const activeOwners = async () =>
      (await createAdminStore(database).adminUsers()).filter(({ role }) => role === 'owner');

    const demotions = await Promise.allSettled([
      first.client.admin.setRole({ email: second.email, role: 'admin', reason: 'x' }),
      second.client.admin.setRole({ email: first.email, role: 'admin', reason: 'x' }),
    ]);

    // The loser is refused by the last-Власник guard, or, when the winner commits
    // before its access check, as no longer a Власник.
    expect(refusalOfLoser(demotions)).toMatch(/^(PRECONDITION_FAILED|FORBIDDEN)$/);
    expect(await activeOwners()).toHaveLength(1);

    // Two Власники again, each removing the other.
    const [owner] = await activeOwners();
    const demoted = owner?.email === first.email ? second : first;
    const keeper = demoted === first ? second : first;
    await keeper.client.admin.setRole({
      email: demoted.email,
      role: 'owner',
      totp: keeper.nextTotp(),
      reason: 'x',
    });
    const removals = await Promise.allSettled([
      first.client.admin.removePerson({ email: second.email, reason: 'x' }),
      second.client.admin.removePerson({ email: first.email, reason: 'x' }),
    ]);

    // A removal ends the removed person's sessions, so a late loser is signed out.
    expect(refusalOfLoser(removals)).toMatch(/^(PRECONDITION_FAILED|UNAUTHORIZED)$/);
    expect(await activeOwners()).toHaveLength(1);
  });

  it('sends one invitation for two invites of the same email at once', async () => {
    const backend = await ownerOn();
    const email = newEmail();

    const results = await Promise.allSettled([
      backend.owner.client.admin.invite({ email, role: 'admin', reason: 'help' }),
      backend.owner.client.admin.invite({ email, role: 'admin', reason: 'help' }),
    ]);

    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(backend.mailer.sent.filter((mail) => mail.to === email)).toHaveLength(1);
  });

  it('grants no access when the invitation email is not sent, so the invite can be repeated', async () => {
    const backend = await ownerOn();
    const email = newEmail();
    backend.mailer.failNext();

    await expect(
      backend.owner.client.admin.invite({ email, role: 'admin', reason: 'help' }),
    ).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
    expect((await backend.owner.client.admin.people()).people).not.toContainEqual(
      expect.objectContaining({ email }),
    );

    await backend.owner.client.admin.invite({ email, role: 'admin', reason: 'help' });
    expect(backend.mailer.sent.filter((mail) => mail.to === email)).toHaveLength(1);
  });

  it('takes a write only with a reason and the admin header', async () => {
    const backend = await ownerOn();
    await expect(
      backend.owner.client.admin.invite({ email: newEmail(), role: 'admin', reason: ' ' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      backend.owner.client.admin.invite({ email: 'not an email', role: 'admin', reason: 'help' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    const response = await backend.request('/v1/admin/people', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: backend.owner.cookie },
      body: JSON.stringify({ email: newEmail(), role: 'admin', reason: 'help' }),
    });
    expect(response.status).toBe(403);
  });
});

describe('Агент tokens', () => {
  it('answers a token once, lists it by name, and is refused once revoked', async () => {
    const backend = await ownerOn();
    const { admin } = backend.owner.client;
    const name = newName();
    const other = newName();

    const issued = await admin.issueAgentToken({ name, reason: 'content batches' });
    const kept = await admin.issueAgentToken({ name: other, reason: 'another' });

    expect(issued).toEqual({ name, token: expect.stringMatching(/^slovo_agent_/) as unknown });
    const listed = (await admin.agentTokens()).tokens.find((token) => token.name === name);
    expect(listed).toEqual({
      name,
      createdAt: expect.any(String) as unknown,
      revokedAt: null,
      actionsPerDay: expect.any(Array) as unknown,
      requestsPerDay: expect.any(Array) as unknown,
    });
    expect(JSON.stringify(await admin.agentTokens())).not.toContain(issued.token);
    // Known, so refused for its role on the switches.
    const switches = await backend.request('/v1/admin/editions/uk/switches', {
      headers: bearer(issued.token),
    });
    expect(switches.status).toBe(403);

    passTime(1000);
    await admin.revokeAgentToken({ name, reason: 'leaked' });

    expect(
      (await backend.request('/v1/admin/status', { headers: bearer(issued.token) })).status,
    ).toBe(401);
    expect(
      (await backend.request('/v1/admin/status', { headers: bearer(kept.token) })).status,
    ).toBe(403);
    expect((await admin.agentTokens()).tokens.find((token) => token.name === name)).toEqual({
      name,
      createdAt: listed?.createdAt,
      revokedAt: expect.any(String) as unknown,
      actionsPerDay: expect.any(Array) as unknown,
      requestsPerDay: expect.any(Array) as unknown,
    });
    const { actions } = await admin.actions({});
    expect(actions.slice(0, 3)).toMatchObject([
      { what: 'admin.agent.revoke', before: { name }, reason: 'leaked' },
      { what: 'admin.agent.add', after: { name: other } },
      { what: 'admin.agent.add', after: { name }, reason: 'content batches' },
    ]);
    expect(JSON.stringify(actions)).not.toContain(issued.token);
  });

  it('counts the Actions each Агент wrote on each of the last 7 Kyiv days', async () => {
    const backend = await ownerOn();
    const { admin } = backend.owner.client;
    const name = newName();
    const quiet = newName();
    await admin.issueAgentToken({ name, reason: 'content batches' });
    await admin.issueAgentToken({ name: quiet, reason: 'another' });
    const wrote = (agent: string, daysAgo: number) =>
      backend.store.appendAction({
        who: { kind: 'agent', name: agent },
        what: 'content.word.edit',
        before: null,
        after: null,
        reason: null,
        editionId: null,
        batchId: null,
        at: new Date(Date.now() - daysAgo * DAY),
      });
    await wrote(name, 0);
    await wrote(name, 0);
    await wrote(name, 2);
    await wrote(name, 9);

    const { tokens } = await admin.agentTokens();

    expect(tokens.find((token) => token.name === name)?.actionsPerDay).toEqual(
      perDay(7, { 0: 2, 2: 1 }),
    );
    expect(tokens.find((token) => token.name === quiet)?.actionsPerDay).toEqual(perDay(7, {}));
  });

  it('counts the authenticated requests of each Агент on each of the last 7 Kyiv days', async () => {
    const backend = await ownerOn();
    const { admin } = backend.owner.client;
    const name = newName();
    const quiet = newName();
    const { token } = await admin.issueAgentToken({ name, reason: 'content batches' });
    await admin.issueAgentToken({ name: quiet, reason: 'another' });
    const requested = (as: string) => backend.request('/v1/admin/status', { headers: bearer(as) });

    passTime(-9 * DAY);
    await requested(token);
    passTime(7 * DAY);
    await requested(token);
    passTime(2 * DAY);
    // Refused for its role, yet authenticated, so counted.
    expect((await requested(token)).status).toBe(403);
    await requested(token);
    await requested('slovo_agent_unknown');

    const { tokens } = await admin.agentTokens();

    expect(tokens.find((token) => token.name === name)?.requestsPerDay).toEqual(
      perDay(7, { 0: 2, 2: 1 }),
    );
    expect(tokens.find((token) => token.name === quiet)?.requestsPerDay).toEqual(perDay(7, {}));
  });

  it('refuses a name issued before, and a revoke of none', async () => {
    const backend = await ownerOn();
    const { admin } = backend.owner.client;
    const name = newName();
    await admin.issueAgentToken({ name, reason: 'first' });

    await expect(admin.issueAgentToken({ name, reason: 'again' })).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { refusal: 'name-taken' },
    });
    await expect(admin.revokeAgentToken({ name: newName(), reason: 'x' })).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { refusal: 'unknown' },
    });
  });
});

describe('the Action log', () => {
  it('answers newest first, only the rows of the filtered Edition, naming who wrote them', async () => {
    const backend = await ownerOn('logged', 'elsewhere');
    const output = { out: () => undefined, err: () => undefined };
    await backend.owner.client.admin.setRules({
      editionId: 'elsewhere',
      feature: 'game',
      rules: [{ id: 'off', verdict: 'off', targets: {} }],
      reason: 'not here',
    });
    passTime(1000);
    await runSwitchesCommand(
      ['off', 'logged', 'game', '--reason', 'the Game loses scores'],
      backend.editions,
      output,
    );
    passTime(1000);
    await backend.store.appendAction({
      who: { kind: 'agent', name: 'claude-content' },
      what: 'content.word.edit',
      before: { gloss: 'old' },
      after: { gloss: 'new' },
      reason: 'a typo',
      editionId: 'logged',
      batchId: null,
      at: new Date(),
    });

    const { actions } = await backend.owner.client.admin.actions({ editionId: 'logged' });

    expect(actions).toMatchObject([
      {
        who: { kind: 'agent', name: 'claude-content' },
        what: 'content.word.edit',
        before: { gloss: 'old' },
        after: { gloss: 'new' },
        editionId: 'logged',
      },
      {
        who: { kind: 'command', command: 'switches off' },
        what: 'switches.kill',
        reason: 'the Game loses scores',
        editionId: 'logged',
      },
    ]);
  });

  it('answers a page of 50 rows, newest first, with the count of every row of the Edition', async () => {
    const backend = await ownerOn('paged', 'other');
    const write = (editionId: string, n: number) =>
      backend.store.appendAction({
        who: { kind: 'command', command: 'test' },
        what: 'content.crosswordDay.check',
        before: null,
        after: { n },
        reason: null,
        editionId,
        batchId: null,
        at: new Date(),
      });
    for (let n = 1; n <= 53; n += 1) await write('paged', n);
    await write('other', 0);
    const afters = ({ actions }: { actions: readonly { after: unknown }[] }) =>
      actions.map(({ after }) => after);

    const first = await backend.owner.client.admin.actions({ editionId: 'paged' });
    const second = await backend.owner.client.admin.actions({ editionId: 'paged', page: 2 });

    expect(first.total).toBe(53);
    expect(afters(first)).toEqual(Array.from({ length: 50 }, (_, i) => ({ n: 53 - i })));
    expect(second).toMatchObject({ total: 53 });
    expect(afters(second)).toEqual([{ n: 3 }, { n: 2 }, { n: 1 }]);
  });

  it('counts the rows of each of the last 14 Kyiv days, of the filtered Edition', async () => {
    const backend = await ownerOn('daily', 'beside');
    const write = (editionId: string, daysAgo: number) =>
      backend.store.appendAction({
        who: { kind: 'command', command: 'test' },
        what: 'content.crosswordDay.check',
        before: null,
        after: null,
        reason: null,
        editionId,
        batchId: null,
        at: new Date(Date.now() - daysAgo * DAY),
      });
    await write('daily', 0);
    await write('daily', 0);
    await write('daily', 3);
    await write('daily', 13);
    await write('daily', 14);
    await write('beside', 0);

    const { perDay: counted } = await backend.owner.client.admin.actions({ editionId: 'daily' });

    expect(counted).toEqual(perDay(14, { 0: 2, 3: 1, 13: 1 }));
  });
});
