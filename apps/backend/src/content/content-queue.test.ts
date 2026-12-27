import type { ApiClient } from '@slovo/contracts/api';
import { createAdminAccess, systemClock } from '@slovo/server-core';
import { sql } from 'drizzle-orm';
import { describe, expect, it, onTestFinished } from 'vitest';

import { runAdminCommand } from '../admin/admin-command';
import { createAdminStore, hashToken } from '../admin/admin-store';
import { createDatabase } from '../database/database';
import { mistakeReports } from '../database/schema';
import { systemRandom } from '../random';
import {
  adminCommandDeps,
  countingProxy,
  importedDatabases,
  signedInAdmin,
  silentLogger,
  testApp,
} from '../test-support';
import { createContentQueue } from './content-queue';

const importedDatabase = importedDatabases();

/** The backend with the UA Edition imported, an Агент's client and a signed-in Власник and Адмін. */
async function queueBackend() {
  const own = await importedDatabase();
  onTestFinished(() => own.drop());
  // The backend reads through a proxy that counts what the database sends it.
  const proxy = await countingProxy(own.url);
  onTestFinished(() => {
    proxy.close();
  });
  const database = createDatabase(proxy.url, silentLogger);
  onTestFinished(() => database.close());
  const backend = testApp({ database });
  const admin = createAdminAccess({
    store: createAdminStore(database),
    clock: systemClock,
    random: systemRandom,
    hash: hashToken,
  });
  const out: string[] = [];
  const io = { out: (line: string) => out.push(line), err: () => undefined };
  await runAdminCommand(
    ['owner', 'add', 'first-owner@example.com'],
    adminCommandDeps(admin, database),
    io,
  );
  /** A new Агент token by that name. */
  const agentToken = async (name: string) => {
    out.length = 0;
    await runAdminCommand(['agent', 'add', name], adminCommandDeps(admin, database), io);
    const added = out.find((line) => line.startsWith('slovo_agent_'));
    if (added === undefined) throw new Error('no Агент token');
    return added;
  };
  const token = await agentToken('claude-content');
  const owner = (await signedInAdmin(backend, 'owner')).client;
  const adminUser = (await signedInAdmin(backend, 'admin')).client;
  return {
    ...backend,
    database,
    token,
    agent: backend.clientOf(token),
    otherAgent: async (name: string) => backend.clientOf(await agentToken(name)),
    owner,
    adminUser,
    read: proxy.read,
  };
}

const snapshotOf = (client: ApiClient) => client.content.snapshot({ editionId: 'uk' });

async function wordOf(client: ApiClient, id: string) {
  const word = (await snapshotOf(client)).words.find((found) => found.id === id);
  if (word === undefined) throw new Error(`no Word ${id}`);
  return word;
}

/**
 * A batch that creates one Word and edits two: an Агент's is held as Drafts
 * (ADR 0220), an Admin user's publishes at once.
 */
async function agentBatch(client: ApiClient, agent: ApiClient) {
  const words = (await snapshotOf(client)).words.filter((word) => !word.retired);
  const [first, second] = words;
  if (first === undefined || second === undefined) throw new Error('too few Words');
  const { batchId } = await agent.admin.content.openBatch({ editionId: 'uk' });
  const { id: _id, ...fields } = first;
  const created = await agent.admin.content.create({
    editionId: 'uk',
    kind: 'word',
    batchId,
    fields: { ...fields, lemma: 'обручик', stress: [3] },
  });
  for (const word of [first, second]) {
    await agent.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: word.id,
      batchId,
      recordVersion: 1,
      fields: { ...word, primaryDefinition: `Змінено: ${word.primaryDefinition}` },
    });
  }
  return { batchId, createdId: created.id, first, second };
}

const forbidden = { code: 'FORBIDDEN' };

describe('the Content queue', () => {
  it("lists the records an Admin user's batch added, changed and retired, from its Action log rows", async () => {
    const { client, owner, adminUser } = await queueBackend();
    const { batchId, createdId, first, second } = await agentBatch(client, owner);
    // The batch edited the first Word, then retired it: it reads as retired.
    await owner.admin.content.retire({
      editionId: 'uk',
      kind: 'word',
      id: first.id,
      batchId,
      recordVersion: 2,
    });
    // A later edit of the new Word in the same batch leaves it added, under its latest Lemma.
    const created = await wordOf(client, createdId);
    await owner.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: createdId,
      batchId,
      recordVersion: 1,
      fields: { ...created, lemma: 'обручок', stress: [3] },
    });
    // Another batch's write of the second Word is not this batch's.
    const later = await owner.admin.content.openBatch({ editionId: 'uk' });
    const changed = await wordOf(client, second.id);
    await owner.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: second.id,
      batchId: later.batchId,
      recordVersion: 2,
      fields: { ...changed, primaryDefinition: 'Пізніша зміна.' },
    });

    const { records } = await adminUser.admin.contentQueue.batchRecords({ batchId });

    const shown = (listed: typeof records) =>
      listed.map(({ kind, id, label, change, outcome }) => ({ kind, id, label, change, outcome }));
    expect(shown(records)).toEqual([
      { kind: 'word', id: createdId, label: 'обручок', change: 'added', outcome: 'published' },
      { kind: 'word', id: first.id, label: first.lemma, change: 'retired', outcome: 'published' },
      { kind: 'word', id: second.id, label: second.lemma, change: 'changed', outcome: 'published' },
    ]);
    // Beside a changed record, its fields before the batch; none beside an added one.
    expect(records[0]?.before).toBeNull();
    expect(records[2]?.before).toMatchObject({ primaryDefinition: second.primaryDefinition });
    expect(records[2]?.line).not.toBe('');
    expect(
      shown((await adminUser.admin.contentQueue.batchRecords({ batchId: later.batchId })).records),
    ).toEqual([
      { kind: 'word', id: second.id, label: second.lemma, change: 'changed', outcome: 'published' },
    ]);
    await expect(
      adminUser.admin.contentQueue.batchRecords({ batchId: crypto.randomUUID() }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('rejects a held Batch while a write holding the Edition lock reads the batch row, with no deadlock', async () => {
    const { client, agent, adminUser, database } = await queueBackend();
    const { batchId } = await agentBatch(client, agent);

    const { rejected } = await database.db.transaction(async (tx) => {
      // As a write does: the Edition lock first, then its row of the batch needs KEY SHARE.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('uk'))`);
      const started = adminUser.admin.contentQueue.rejectBatch({ batchId, reason: 'Погана' });
      for (;;) {
        const waiting = await database.db.execute(
          sql`select 1 from pg_locks where locktype = 'advisory' and not granted`,
        );
        if (waiting.rows.length > 0) break;
      }
      await tx.execute(sql`select id from content_batches where id = ${batchId} for key share`);
      // Not awaited here: the reject waits for this transaction's Edition lock.
      return { rejected: started };
    });

    expect((await rejected).returned).toHaveLength(3);
    expect((await adminUser.admin.contentQueue.batches({})).batches).toEqual([]);
  });

  it('keeps the reason of an accepted or rejected flag in the Action log, and the flag leaves the list', async () => {
    const { client, agent, owner } = await queueBackend();
    const { batchId, first, second } = await agentBatch(client, agent);
    for (const word of [first, second]) {
      await agent.admin.content.flag({
        editionId: 'uk',
        kind: 'word',
        id: word.id,
        batchId,
        reason: `Сумнів щодо ${word.lemma}`,
      });
    }
    const { flags } = await owner.admin.contentQueue.flags({ editionId: 'uk' });
    expect(flags).toEqual([
      expect.objectContaining({
        kind: 'word',
        recordId: first.id,
        author: 'claude-content',
        explanation: `Сумнів щодо ${first.lemma}`,
      }),
      expect.objectContaining({ recordId: second.id }),
    ]);
    const [accepted, rejected] = flags;
    if (accepted === undefined || rejected === undefined) throw new Error('no flags');

    await owner.admin.contentQueue.resolveFlag({
      id: accepted.id,
      decision: 'accept',
      reason: 'Слушно',
    });
    await owner.admin.contentQueue.resolveFlag({
      id: rejected.id,
      decision: 'reject',
      reason: 'Хибна тривога',
    });

    expect((await owner.admin.contentQueue.flags({})).flags).toEqual([]);
    const { actions } = await owner.admin.actions({ editionId: 'uk' });
    expect(
      actions
        .filter(({ what }) => what.startsWith('content.flag.'))
        .map(({ what, reason }) => [what, reason]),
    ).toEqual(
      expect.arrayContaining([
        ['content.flag.accept', 'Слушно'],
        ['content.flag.reject', 'Хибна тривога'],
      ]),
    );
  });

  it('resolves a flag once when two decisions on it race', async () => {
    const { client, agent, owner } = await queueBackend();
    const { batchId, first } = await agentBatch(client, agent);
    await agent.admin.content.flag({
      editionId: 'uk',
      kind: 'word',
      id: first.id,
      batchId,
      reason: 'Сумнів',
    });
    const [flag] = (await owner.admin.contentQueue.flags({})).flags;
    if (flag === undefined) throw new Error('no flag');

    const answers = await Promise.allSettled(
      (['accept', 'reject', 'accept', 'reject'] as const).map((decision) =>
        owner.admin.contentQueue.resolveFlag({ id: flag.id, decision, reason: 'Рішення' }),
      ),
    );

    expect(answers.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const { actions } = await owner.admin.actions({ editionId: 'uk' });
    expect(actions.filter(({ what }) => what.startsWith('content.flag.'))).toHaveLength(1);
  });

  it('deletes a Mistake Report marked «Вирішено», with its reason in the Action log', async () => {
    const { database, owner } = await queueBackend();
    await database.db.insert(mistakeReports).values({
      editionId: 'uk',
      entryId: 'w_009orq',
      type: 'stress',
      comment: 'Наголос не той.',
      appVersion: '1.2.0',
      contentVersion: 1,
      receivedAt: new Date(),
    });
    const { reports } = await owner.admin.contentQueue.reports({ editionId: 'uk' });
    expect(reports).toEqual([
      expect.objectContaining({ entryId: 'w_009orq', type: 'stress', appVersion: '1.2.0' }),
    ]);
    const [report] = reports;
    if (report === undefined) throw new Error('no report');

    await owner.admin.contentQueue.resolveReport({ id: report.id, reason: 'Виправлено' });

    expect((await owner.admin.contentQueue.reports({})).reports).toEqual([]);
    const { actions } = await owner.admin.actions({ editionId: 'uk' });
    expect(actions.find(({ what }) => what === 'report.resolve')?.reason).toBe('Виправлено');
  });

  // Bug hunt 25.12, R5: the reports of every reader would make «Звіти» time out.
  it('lists the 200 oldest Mistake Reports, and the next once those are resolved', async () => {
    const { database, owner } = await queueBackend();
    const start = Date.now() - 1000 * 1000;
    await database.db.insert(mistakeReports).values(
      Array.from({ length: 201 }, (_, index) => ({
        editionId: 'uk',
        entryId: 'w_009orq',
        type: 'typo' as const,
        comment: `Звіт ${String(index)}`,
        appVersion: '1.2.0',
        contentVersion: 1,
        receivedAt: new Date(start + index * 1000),
      })),
    );

    const { reports } = await owner.admin.contentQueue.reports({ editionId: 'uk' });

    expect(reports).toHaveLength(200);
    expect(reports[0]?.comment).toBe('Звіт 0');
    expect(reports.at(-1)?.comment).toBe('Звіт 199');
    const [oldest] = reports;
    if (oldest === undefined) throw new Error('no report');
    await owner.admin.contentQueue.resolveReport({ id: oldest.id, reason: 'Виправлено' });
    const next = await owner.admin.contentQueue.reports({});
    expect(next.reports.at(-1)?.comment).toBe('Звіт 200');
  });

  it('shows each Mistake Report with its Entry and the email of a signed-in reader', async () => {
    const { client, clientOf, mailer, owner } = await queueBackend();
    const [word] = (await snapshotOf(client)).words;
    if (word === undefined) throw new Error('no Word');
    const email = 'reader-queue@example.com';
    await client.account.requestCode({ email, editionId: 'uk' });
    const { token } = await client.account.verifyCode({ email, code: mailer.codeSentTo(email) });
    const reader = clientOf(token);
    const report = {
      editionId: 'uk',
      type: 'typo',
      comment: '',
      appVersion: '1.2.0',
      contentVersion: 1,
    } as const;
    await reader.reports.send({ ...report, entryId: word.id });
    await client.reports.send({ ...report, entryId: 'w_nosuchword' });

    const { reports } = await owner.admin.contentQueue.reports({ editionId: 'uk' });

    const { id: _id, ...fields } = word;
    expect(reports).toEqual([
      expect.objectContaining({
        entryId: word.id,
        accountEmail: email,
        entry: { kind: 'word', fields: expect.objectContaining(fields) as unknown, retired: false },
      }),
      expect.objectContaining({ entryId: 'w_nosuchword', accountEmail: null, entry: null }),
    ]);

    await reader.account.delete();
    const after = await owner.admin.contentQueue.reports({ editionId: 'uk' });
    expect(after.reports.map(({ accountEmail }) => accountEmail)).toEqual([null, null]);
  });

  it('finds every named Entry of a long list, each once', async () => {
    const { client, database } = await queueBackend();
    const { words, idioms } = await snapshotOf(client);
    const [first] = words;
    const last = words.at(-1);
    const [idiom] = idioms;
    if (first === undefined || last === undefined || idiom === undefined) {
      throw new Error('too few Entries');
    }
    const row = (entryId: string) => ({ editionId: 'uk', entryId });
    const unknown = Array.from({ length: 20_000 }, (_, n) => row(`w_none${String(n)}`));
    const found = await createContentQueue({ database, clock: systemClock }).entriesOf([
      row(first.id),
      row(first.id),
      ...unknown,
      row(idiom.id),
      row(last.id),
    ]);

    expect([...found.keys()].toSorted()).toEqual(
      [first.id, last.id, idiom.id].map((id) => `uk ${id}`).toSorted(),
    );
    expect(found.get(`uk ${idiom.id}`)?.kind).toBe('idiom');
    expect(found.get(`uk ${last.id}`)?.fields['lemma']).toBe(last.lemma);
  });

  it('shows a report of the options of a pick Round with the Round as the reader saw it', async () => {
    const { client, owner } = await queueBackend();
    const round = {
      mode: 'guess-word',
      options: [
        { key: 'w_009orq', text: 'хýтко' },
        { key: 'own-2', text: 'прýдко' },
      ],
      right: 'w_009orq',
      chosen: 'own-2',
    };
    await client.reports.send({
      editionId: 'uk',
      entryId: 'w_009orq',
      type: 'options',
      comment: 'Обидва правильні.',
      appVersion: '1.2.0',
      contentVersion: 1,
      round,
    });
    await client.reports.send({
      editionId: 'uk',
      entryId: 'w_009orq',
      type: 'typo',
      comment: '',
      appVersion: '1.2.0',
      contentVersion: 1,
    });

    const { reports } = await owner.admin.contentQueue.reports({ editionId: 'uk' });

    expect(reports.map(({ type, round: shown }) => ({ type, round: shown }))).toEqual([
      { type: 'options', round },
      { type: 'typo', round: null },
    ]);
  });

  it('keeps no Account in the Action log row of a resolved Mistake Report', async () => {
    const { client, clientOf, mailer, owner } = await queueBackend();
    const email = 'reader-resolved@example.com';
    await client.account.requestCode({ email, editionId: 'uk' });
    const { token } = await client.account.verifyCode({ email, code: mailer.codeSentTo(email) });
    await clientOf(token).reports.send({
      editionId: 'uk',
      entryId: 'w_009orq',
      type: 'typo',
      comment: '',
      appVersion: '1.2.0',
      contentVersion: 1,
    });
    const [report] = (await owner.admin.contentQueue.reports({})).reports;
    if (report === undefined) throw new Error('no report');

    await owner.admin.contentQueue.resolveReport({ id: report.id, reason: 'Виправлено' });

    const { actions } = await owner.admin.actions({ editionId: 'uk' });
    const row = actions.find(({ what }) => what === 'report.resolve');
    expect(row?.before).toMatchObject({ entryId: 'w_009orq' });
    expect(row?.before).not.toHaveProperty('accountId');
    expect(JSON.stringify(row)).not.toContain(email);
  });

  it("shows a Batch's records to its own Агент and the Admin users, never to another Агент", async () => {
    const { client, agent, owner, adminUser, otherAgent } = await queueBackend();
    const { batchId } = await agentBatch(client, agent);
    const stranger = await otherAgent('claude-other');

    await expect(stranger.admin.contentQueue.batchRecords({ batchId })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const own = (await agent.admin.contentQueue.batchRecords({ batchId })).records;
    expect(own).toHaveLength(3);
    expect((await owner.admin.contentQueue.batchRecords({ batchId })).records).toEqual(own);
    expect((await adminUser.admin.contentQueue.batchRecords({ batchId })).records).toEqual(own);
  });

  it.each(['local-mac', 'cloud-content'])(
    'lets the %s Агент read every Batch and its records, and refuses it every queue write on them',
    async (name) => {
      const { client, agent, owner, otherAgent } = await queueBackend();
      const { batchId } = await agentBatch(client, agent);
      const local = await otherAgent(name);
      const reason = 'Причина';

      expect((await local.admin.contentQueue.batches({})).batches).toEqual(
        (await owner.admin.contentQueue.batches({})).batches,
      );
      expect((await local.admin.contentQueue.batchRecords({ batchId })).records).toEqual(
        (await owner.admin.contentQueue.batchRecords({ batchId })).records,
      );
      await expect(
        local.admin.contentQueue.publishBatch({ batchId, records: [], reason }),
      ).rejects.toMatchObject(forbidden);
      await expect(local.admin.contentQueue.rejectBatch({ batchId, reason })).rejects.toMatchObject(
        forbidden,
      );
      await expect(
        local.admin.contentQueue.withdrawDrafts({ batchId, records: [], reason }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    },
  );

  it('lets an Адмін reject a held Batch, and refuses an Агент token, no session and no reason', async () => {
    const { client, agent, adminUser, clientWith } = await queueBackend();
    const { batchId } = await agentBatch(client, agent);
    const reason = 'Причина';

    await expect(agent.admin.contentQueue.batches({})).rejects.toMatchObject(forbidden);
    // A batch's records are the one read the Агент has, to redo a returned Draft (ADR 0220).
    await expect(agent.admin.contentQueue.batchRecords({ batchId })).resolves.toBeDefined();
    await expect(agent.admin.contentQueue.flags({})).rejects.toMatchObject(forbidden);
    await expect(agent.admin.contentQueue.reports({})).rejects.toMatchObject(forbidden);
    await expect(agent.admin.contentQueue.rejectBatch({ batchId, reason })).rejects.toMatchObject(
      forbidden,
    );
    await expect(
      agent.admin.contentQueue.resolveFlag({ id: 1, decision: 'accept', reason }),
    ).rejects.toMatchObject(forbidden);
    await expect(
      agent.admin.contentQueue.resolveReport({ id: batchId, reason }),
    ).rejects.toMatchObject(forbidden);
    await expect(clientWith({}).admin.contentQueue.batches({})).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    await expect(
      adminUser.admin.contentQueue.rejectBatch({ batchId, reason: ' ' }),
    ).rejects.toMatchObject({ status: 400 });

    const answer = await adminUser.admin.contentQueue.rejectBatch({ batchId, reason });
    expect(answer.returned).toHaveLength(3);
    await expect(
      adminUser.admin.contentQueue.rejectBatch({ batchId, reason }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
