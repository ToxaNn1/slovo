import type { ApiClient } from '@slovo/contracts/api';
import { createAdminAccess, systemClock } from '@slovo/server-core';
import { sql } from 'drizzle-orm';
import { describe, expect, it, onTestFinished } from 'vitest';

import { runAdminCommand } from '../admin/admin-command';
import { createAdminStore, hashToken } from '../admin/admin-store';
import { createDatabase } from '../database/database';
import { systemRandom } from '../random';
import {
  adminCommandDeps,
  importedDatabases,
  signedInAdmin,
  silentLogger,
  testApp,
} from '../test-support';
import { editSeen, publishSeen } from './seen-drafts.test-support';

const importedDatabase = importedDatabases();

/** The backend with the UA Edition imported, an Агент's client and a signed-in Власник. */
async function heldBackend() {
  const own = await importedDatabase();
  onTestFinished(() => own.drop());
  const database = createDatabase(own.url, silentLogger);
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
  const deps = adminCommandDeps(admin, database);
  await runAdminCommand(['owner', 'add', 'first-owner@example.com'], deps, io);
  await runAdminCommand(['agent', 'add', 'claude-content'], deps, io);
  await runAdminCommand(['agent', 'add', 'claude-other'], deps, io);
  const [token, otherToken] = out.filter((line) => line.startsWith('slovo_agent_'));
  if (token === undefined || otherToken === undefined) throw new Error('no Агент token');
  const ownerEmail = 'owner@example.com';
  const owner = (await signedInAdmin(backend, 'owner', ownerEmail)).client;
  return {
    ...backend,
    agent: backend.clientOf(token),
    other: backend.clientOf(otherToken),
    owner,
    ownerEmail,
    database,
  };
}

const snapshotOf = (client: ApiClient) => client.content.snapshot({ editionId: 'uk' });

async function liveWords(client: ApiClient) {
  const snapshot = await snapshotOf(client);
  // Words no Curated Collection names, which a retire would leave naming a Retired Entry.
  const named = new Set(snapshot.curatedCollections.flatMap(({ entryIds }) => entryIds));
  const words = snapshot.words.filter((word) => !word.retired && !named.has(word.id));
  const [first, second, third] = words;
  if (first === undefined || second === undefined || third === undefined) {
    throw new Error('too few Words');
  }
  return { first, second, third };
}

/** An Агент Batch that creates one Word and edits two live ones. */
async function heldBatch(client: ApiClient, agent: ApiClient) {
  const { first, second, third } = await liveWords(client);
  const { batchId } = await agent.admin.content.openBatch({
    editionId: 'uk',
    description: 'Нові слова про ремесла',
  });
  const { id: _id, ...fields } = first;
  const created = await agent.admin.content.create({
    editionId: 'uk',
    kind: 'word',
    batchId,
    fields: { ...fields, lemma: 'обручик', stress: [3] },
  });
  const edits = [];
  for (const word of [first, second]) {
    edits.push(
      await agent.admin.content.edit({
        editionId: 'uk',
        kind: 'word',
        id: word.id,
        batchId,
        recordVersion: 1,
        fields: { ...word, primaryDefinition: `Змінено: ${word.primaryDefinition}` },
      }),
    );
  }
  return { batchId, created, edits, first, second, third };
}

describe('an Агент Batch held for the owner (ADR 0220)', () => {
  it('holds an Агент write as a Draft: the content version and the live record stay', async () => {
    const { client, agent } = await heldBackend();
    const before = await snapshotOf(client);

    const { created, edits, first } = await heldBatch(client, agent);

    expect(created).toMatchObject({
      status: 'held',
      recordVersion: 1,
      contentVersion: before.contentVersion,
    });
    expect(edits[0]).toMatchObject({ status: 'held', recordVersion: 2 });
    const after = await snapshotOf(client);
    expect(after.contentVersion).toBe(before.contentVersion);
    expect(after.words.find(({ id }) => id === first.id)).toEqual(first);
    expect(after.words.some(({ id }) => id === created.id)).toBe(false);
  });

  it('checks a write against the live content with the Batch’s earlier Drafts applied', async () => {
    const { client, agent } = await heldBackend();
    const { batchId, created, first } = await heldBatch(client, agent);
    const { id: _id, ...fields } = first;

    // A second Word with the Lemma the Batch's Draft took is refused.
    await expect(
      agent.admin.content.create({
        editionId: 'uk',
        kind: 'word',
        batchId,
        fields: { ...fields, lemma: 'обручик', stress: [3] },
      }),
    ).rejects.toMatchObject({ code: 'REFUSED' });
    // A Draft's new record is edited again from the version it will publish at.
    const again = await agent.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: created.id,
      batchId,
      recordVersion: 1,
      fields: { ...fields, lemma: 'обручик', stress: [3], primaryDefinition: 'Кружечок.' },
    });
    expect(again).toMatchObject({ status: 'held', id: created.id });
  });

  it('lists a held Batch with its description, counts and limit, and its Drafts with the live fields', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId, created, first } = await heldBatch(client, agent);

    const { batches } = await owner.admin.contentQueue.batches({ editionId: 'uk' });
    expect(batches).toEqual([
      expect.objectContaining({
        id: batchId,
        author: 'claude-content',
        description: 'Нові слова про ремесла',
        added: 1,
        changed: 2,
        overLimit: false,
      }),
    ]);
    const { records } = await owner.admin.contentQueue.batchRecords({ batchId });
    expect(records.map(({ id, change, outcome }) => [id, change, outcome])).toEqual([
      [created.id, 'added', 'held'],
      [first.id, 'changed', 'held'],
      [expect.any(String), 'changed', 'held'],
    ]);
    expect(records[0]).toMatchObject({ label: 'обручик', before: null });
    expect(records[1]).toMatchObject({
      label: first.lemma,
      line: `Змінено: ${first.primaryDefinition}`,
      before: { primaryDefinition: first.primaryDefinition },
      fields: { primaryDefinition: `Змінено: ${first.primaryDefinition}` },
    });
  });

  it('publishes only the ticked Drafts as one content version, skips a stale one and returns the rest', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId, created, first, second } = await heldBatch(client, agent);
    // The owner changes the second Word after the Агент's Draft of it.
    const own = await owner.admin.content.openBatch({ editionId: 'uk' });
    const saved = await owner.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: second.id,
      batchId: own.batchId,
      recordVersion: 1,
      fields: { ...second, primaryDefinition: 'Правка власника.' },
    });
    expect(saved).toMatchObject({ status: 'published', recordVersion: 2 });
    const before = await snapshotOf(client);

    const answer = await publishSeen(owner, {
      batchId,
      records: [
        { kind: 'word', id: first.id },
        { kind: 'word', id: second.id },
      ],
      reason: 'Добрі правки',
    });

    expect(answer).toEqual({
      contentVersion: before.contentVersion + 1,
      published: [first.id],
      skipped: [second.id],
      returned: [created.id],
    });
    const after = await snapshotOf(client);
    expect(after.contentVersion).toBe(before.contentVersion + 1);
    expect(after.words.find(({ id }) => id === first.id)?.primaryDefinition).toBe(
      `Змінено: ${first.primaryDefinition}`,
    );
    expect(after.words.find(({ id }) => id === second.id)?.primaryDefinition).toBe(
      'Правка власника.',
    );
    expect(after.words.some(({ id }) => id === created.id)).toBe(false);
    const { actions } = await owner.admin.actions({ editionId: 'uk' });
    const publishes = actions.filter(({ what }) => what === 'content.batch.publish');
    expect(publishes).toHaveLength(1);
    expect(publishes[0]?.reason).toBe('Добрі правки');
    expect((await owner.admin.contentQueue.batches({ editionId: 'uk' })).batches).toEqual([]);
    // A returned Draft stays readable for the Агент to redo.
    const { records } = await owner.admin.contentQueue.batchRecords({ batchId });
    expect(records.map(({ id, outcome }) => [id, outcome])).toEqual([
      [created.id, 'returned'],
      [first.id, 'published'],
      [second.id, 'skipped'],
    ]);
    // A closed Batch takes no more writes, and is not published twice.
    await expect(
      publishSeen(owner, { batchId, records: [], reason: 'Ще раз' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      agent.admin.content.edit({
        editionId: 'uk',
        kind: 'word',
        id: first.id,
        batchId,
        recordVersion: 2,
        fields: { ...first, primaryDefinition: 'Пізніше.' },
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      agent.admin.content.flag({
        editionId: 'uk',
        kind: 'word',
        id: first.id,
        batchId,
        reason: 'Пізніше',
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      owner.admin.contentQueue.rejectBatch({ batchId, reason: 'Пізніше' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  // Bug hunt 25.12, finding 2.
  it('publishes a Draft the Агент wrote again from the newer record version', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId, second } = await heldBatch(client, agent);
    const own = await owner.admin.content.openBatch({ editionId: 'uk' });
    await owner.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: second.id,
      batchId: own.batchId,
      recordVersion: 1,
      fields: { ...second, primaryDefinition: 'Правка власника.' },
    });
    const rewritten = await agent.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: second.id,
      batchId,
      recordVersion: 2,
      fields: { ...second, primaryDefinition: 'Правка Агента після власника.' },
    });
    expect(rewritten).toMatchObject({ status: 'held' });

    const answer = await publishSeen(owner, {
      batchId,
      records: [{ kind: 'word', id: second.id }],
      reason: 'Після правки власника',
    });

    expect(answer).toMatchObject({ published: [second.id], skipped: [] });
    expect(
      (await snapshotOf(client)).words.find(({ id }) => id === second.id)?.primaryDefinition,
    ).toBe('Правка Агента після власника.');
  });

  it('retires the record as the owner left it, not as an older Draft of the Batch had it', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId, second } = await heldBatch(client, agent);
    const own = await owner.admin.content.openBatch({ editionId: 'uk' });
    await owner.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: second.id,
      batchId: own.batchId,
      recordVersion: 1,
      fields: { ...second, primaryDefinition: 'Правка власника.' },
    });
    await agent.admin.content.retire({
      editionId: 'uk',
      kind: 'word',
      id: second.id,
      batchId,
      recordVersion: 2,
    });

    await publishSeen(owner, {
      batchId,
      records: [{ kind: 'word', id: second.id }],
      reason: 'Вилучення',
    });

    expect((await snapshotOf(client)).words.find(({ id }) => id === second.id)).toMatchObject({
      retired: true,
      primaryDefinition: 'Правка власника.',
    });
  });

  it('skips a Draft the checks now refuse: a retire naming a new Word left unticked', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId, created, third } = await heldBatch(client, agent);
    const retired = await agent.admin.content.retire({
      editionId: 'uk',
      kind: 'word',
      id: third.id,
      batchId,
      recordVersion: 1,
      replacedBy: created.id,
    });
    expect(retired).toMatchObject({ status: 'held' });

    const answer = await publishSeen(owner, {
      batchId,
      records: [{ kind: 'word', id: third.id }],
      reason: 'Лише виведення',
    });

    expect(answer.published).toEqual([]);
    expect(answer.skipped).toEqual([third.id]);
    expect((await snapshotOf(client)).words.find(({ id }) => id === third.id)?.retired).not.toBe(
      true,
    );
  });

  it('publishes a new Word and the retire that names it when both are ticked', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId, created, third } = await heldBatch(client, agent);
    await agent.admin.content.retire({
      editionId: 'uk',
      kind: 'word',
      id: third.id,
      batchId,
      recordVersion: 1,
      replacedBy: created.id,
    });

    const answer = await publishSeen(owner, {
      batchId,
      records: [
        { kind: 'word', id: third.id },
        { kind: 'word', id: created.id },
      ],
      reason: 'Заміна',
    });

    expect(answer.published).toEqual([created.id, third.id]);
    const words = (await snapshotOf(client)).words;
    expect(words.find(({ id }) => id === created.id)?.lemma).toBe('обручик');
    expect(words.find(({ id }) => id === third.id)).toMatchObject({
      retired: true,
      replacedBy: created.id,
    });
  });

  // Bug hunt 25.12, finding 3: the retire's Draft stays in the place of its
  // earlier edit, before the Word it names.
  it('publishes a retire that names a Word the Batch creates after it', async () => {
    const { client, agent, owner } = await heldBackend();
    const { first, third } = await liveWords(client);
    const { batchId } = await agent.admin.content.openBatch({
      editionId: 'uk',
      description: 'Заміна слова',
    });
    await agent.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: third.id,
      batchId,
      recordVersion: 1,
      fields: { ...third, primaryDefinition: `Змінено: ${third.primaryDefinition}` },
    });
    const { id: _id, ...fields } = first;
    const created = await agent.admin.content.create({
      editionId: 'uk',
      kind: 'word',
      batchId,
      fields: { ...fields, lemma: 'обручик', stress: [3] },
    });
    await agent.admin.content.retire({
      editionId: 'uk',
      kind: 'word',
      id: third.id,
      batchId,
      recordVersion: 1,
      replacedBy: created.id,
    });

    const answer = await publishSeen(owner, {
      batchId,
      records: [
        { kind: 'word', id: third.id },
        { kind: 'word', id: created.id },
      ],
      reason: 'Заміна',
    });

    expect(answer).toMatchObject({ published: [created.id, third.id], skipped: [] });
    expect((await snapshotOf(client)).words.find(({ id }) => id === third.id)).toMatchObject({
      retired: true,
      replacedBy: created.id,
    });
  });

  it('rejects a Batch: every Draft returns, nothing is published', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId } = await heldBatch(client, agent);
    const before = await snapshotOf(client);

    const answer = await owner.admin.contentQueue.rejectBatch({ batchId, reason: 'Не те' });

    expect(answer.returned).toHaveLength(3);
    expect((await snapshotOf(client)).contentVersion).toBe(before.contentVersion);
    const { records } = await owner.admin.contentQueue.batchRecords({ batchId });
    expect(records.every(({ outcome }) => outcome === 'returned')).toBe(true);
    const { actions } = await owner.admin.actions({ editionId: 'uk' });
    expect(actions.filter(({ what }) => what === 'content.batch.reject')).toHaveLength(1);
    await expect(
      agent.admin.content.edit({
        editionId: 'uk',
        kind: 'word',
        id: records[1]?.id ?? '',
        batchId,
        recordVersion: 1,
        fields: records[1]?.fields ?? {},
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('logs the edit of a Draft under the Admin user who made it', async () => {
    const { client, agent, owner, ownerEmail } = await heldBackend();
    const { batchId, first } = await heldBatch(client, agent);

    await editSeen(owner, {
      batchId,
      kind: 'word',
      id: first.id,
      fields: { ...first, primaryDefinition: 'Правка чернетки.' },
    });

    const { actions } = await owner.admin.actions({ editionId: 'uk' });
    const edits = actions.filter(({ what }) => what === 'content.draft.edit');
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({
      who: { kind: 'admin-user', email: ownerEmail },
      before: { batchId, kind: 'word', id: first.id },
      after: { batchId, kind: 'word', id: first.id },
    });
  });

  it('edits a Draft, checked as a write, and it stays unpublished', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId, first } = await heldBatch(client, agent);
    const before = await snapshotOf(client);

    await expect(
      editSeen(owner, {
        batchId,
        kind: 'word',
        id: first.id,
        fields: { ...first, categoryId: 'no-such-category' },
      }),
    ).rejects.toMatchObject({ code: 'REFUSED' });
    await editSeen(owner, {
      batchId,
      kind: 'word',
      id: first.id,
      fields: { ...first, primaryDefinition: 'Правка чернетки.' },
    });

    expect((await snapshotOf(client)).contentVersion).toBe(before.contentVersion);
    const { records } = await owner.admin.contentQueue.batchRecords({ batchId });
    expect(records.find(({ id }) => id === first.id)?.fields['primaryDefinition']).toBe(
      'Правка чернетки.',
    );
    await expect(
      editSeen(owner, {
        batchId,
        kind: 'word',
        id: 'w_nosuch',
        fields: first,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('lets the Агент withdraw its own Drafts: they return, the rest stay held', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId, created, first } = await heldBatch(client, agent);
    const before = await snapshotOf(client);

    const answer = await agent.admin.contentQueue.withdrawDrafts({
      batchId,
      records: [
        { kind: 'word', id: created.id },
        { kind: 'word', id: 'w_nosuch' },
      ],
      reason: 'Копія вже є в ранішій пачці',
    });

    expect(answer).toEqual({ returned: [created.id], closed: false });
    expect((await snapshotOf(client)).contentVersion).toBe(before.contentVersion);
    const { records } = await owner.admin.contentQueue.batchRecords({ batchId });
    expect(records.find(({ id }) => id === created.id)?.outcome).toBe('returned');
    expect(records.filter(({ outcome }) => outcome === 'held')).toHaveLength(2);
    const { batches } = await owner.admin.contentQueue.batches({ editionId: 'uk' });
    expect(batches.find(({ id }) => id === batchId)).toMatchObject({ added: 0, changed: 2 });
    const { actions } = await owner.admin.actions({ editionId: 'uk' });
    expect(actions.filter(({ what }) => what === 'content.draft.withdraw')).toMatchObject([
      {
        who: { kind: 'agent', name: 'claude-content' },
        after: { returned: [created.id], closed: false },
        reason: 'Копія вже є в ранішій пачці',
      },
    ]);
    // The withdrawn Draft is out: the owner publishes the rest.
    const published = await publishSeen(owner, {
      batchId,
      records: records.map(({ kind, id }) => ({ kind, id })),
      reason: 'Так',
    });
    expect(published.published).toEqual([first.id, records[2]?.id]);
  });

  it('closes a Batch the Агент withdraws every Draft of', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId } = await heldBatch(client, agent);
    const { records } = await agent.admin.contentQueue.batchRecords({ batchId });

    const answer = await agent.admin.contentQueue.withdrawDrafts({
      batchId,
      records: records.map(({ kind, id }) => ({ kind, id })),
      reason: 'Усе копії',
    });

    expect(answer).toMatchObject({ closed: true });
    expect(answer.returned).toHaveLength(3);
    const { batches } = await owner.admin.contentQueue.batches({ editionId: 'uk' });
    expect(batches.some(({ id }) => id === batchId)).toBe(false);
    await expect(
      agent.admin.contentQueue.withdrawDrafts({ batchId, records: [], reason: 'Ще раз' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('lets the owner withdraw from any held Batch, and no other Агент', async () => {
    const { client, agent, other, owner } = await heldBackend();
    const { batchId, created } = await heldBatch(client, agent);
    const records = [{ kind: 'word' as const, id: created.id }];

    await expect(
      other.admin.contentQueue.withdrawDrafts({ batchId, records, reason: 'Чужа' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const answer = await owner.admin.contentQueue.withdrawDrafts({
      batchId,
      records,
      reason: 'Дублікат',
    });

    expect(answer).toEqual({ returned: [created.id], closed: false });
  });

  it('refuses the Агент the publish, the reject and the edit of a Draft', async () => {
    const { client, agent } = await heldBackend();
    const { batchId, first } = await heldBatch(client, agent);
    const forbidden = { code: 'FORBIDDEN' };

    await expect(
      agent.admin.contentQueue.publishBatch({ batchId, records: [], reason: 'Сам' }),
    ).rejects.toMatchObject(forbidden);
    await expect(
      agent.admin.contentQueue.rejectBatch({ batchId, reason: 'Сам' }),
    ).rejects.toMatchObject(forbidden);
    await expect(
      agent.admin.contentQueue.editDraft({ batchId, kind: 'word', id: first.id, fields: first }),
    ).rejects.toMatchObject(forbidden);
    // An Illustration publishes at once, so only an Admin user uploads one.
    await expect(
      agent.admin.content.uploadIllustration({ editionId: 'uk', id: first.id, png: 'AAAA' }),
    ).rejects.toMatchObject(forbidden);
  });
});

const draftsOf = async (client: ApiClient, batchId: string) =>
  (await client.admin.contentQueue.batchRecords({ batchId })).records.map(
    ({ kind, id, revision }) => ({ kind, id, revision }),
  );

describe('a Batch published as the owner read it', () => {
  it('publishes nothing when a ticked Draft changed since it was read, and names it', async () => {
    const { client, agent, owner } = await heldBackend();
    const { batchId, first } = await heldBatch(client, agent);
    const read = await draftsOf(owner, batchId);
    const listed = await owner.admin.contentQueue.batches({});
    await agent.admin.content.edit({
      editionId: 'uk',
      kind: 'word',
      id: first.id,
      batchId,
      recordVersion: 1,
      fields: { ...first, primaryDefinition: 'Інше, ніж прочитав власник.' },
    });
    const before = await snapshotOf(client);
    const changed = { code: 'CHANGED', data: { records: [{ kind: 'word', id: first.id }] } };

    const publish = (records: typeof read) =>
      owner.admin.contentQueue.publishBatch({ batchId, records, reason: 'Добре' });
    await expect(publish(read)).rejects.toMatchObject(changed);
    await expect(
      publish([{ kind: 'word', id: first.id, revision: undefined }]),
    ).rejects.toMatchObject(changed);
    const { id: _id, ...fields } = first;
    const revision = read.find(({ id }) => id === first.id)?.revision;
    await expect(
      owner.admin.contentQueue.editDraft({ batchId, kind: 'word', id: first.id, fields, revision }),
    ).rejects.toMatchObject(changed);

    expect((await snapshotOf(client)).contentVersion).toBe(before.contentVersion);
    const now = await owner.admin.contentQueue.batches({});
    expect(now.batches[0]?.revision).not.toBe(listed.batches[0]?.revision);
    expect((await owner.admin.contentQueue.batchRecords({ batchId })).revision).toBe(
      now.batches[0]?.revision,
    );
    expect((await publish(await draftsOf(owner, batchId))).published).toHaveLength(3);
  });

  it('publishes a chain of Words each replaced by the next in one pass, the named first', async () => {
    const { client, agent, owner } = await heldBackend();
    const { first } = await liveWords(client);
    const words = (await snapshotOf(client)).words;
    const collected = new Set(
      (await snapshotOf(client)).curatedCollections.flatMap(({ entryIds }) => entryIds),
    );
    const retired = words
      .filter(({ id, retired: gone }) => !gone && !collected.has(id))
      .slice(0, 7);
    const { batchId } = await agent.admin.content.openBatch({ editionId: 'uk' });
    const { id: _id, ...fields } = first;
    const created = await agent.admin.content.create({
      editionId: 'uk',
      kind: 'word',
      batchId,
      fields: { ...fields, lemma: 'обручик', stress: [3] },
    });
    for (const { id } of retired) {
      await agent.admin.content.retire({
        editionId: 'uk',
        kind: 'word',
        id,
        batchId,
        recordVersion: 1,
        replacedBy: created.id,
      });
    }
    const answer = await publishSeen(owner, {
      batchId,
      records: (await draftsOf(owner, batchId)).reverse(),
      reason: 'Заміна',
    });
    expect(answer.published[0]).toBe(created.id);
    expect(answer.published).toHaveLength(8);
  });
});

describe('the limits of what one Агент keeps waiting', () => {
  it('refuses a Draft over the most a Batch keeps, and still takes a rewrite of a kept one', async () => {
    const { client, agent, database } = await heldBackend();
    const { batchId, first, third } = await heldBatch(client, agent);
    await database.db.execute(sql`
      insert into content_drafts (batch_id, kind, id, position, op, fields, outcome, changed_at)
      select ${batchId}, 'word', 'w_x' || n, 10 + n, 'create', '{}', 'returned', now()
      from generate_series(1, 4997) n`);
    const edit = (word: typeof first) =>
      agent.admin.content.edit({
        editionId: 'uk',
        kind: 'word',
        id: word.id,
        batchId,
        recordVersion: 1,
        fields: { ...word, primaryDefinition: 'Нове тлумачення.' },
      });

    await expect(edit(third)).rejects.toMatchObject({
      code: 'REFUSED',
      data: { refusals: [{ rule: 'limit' }] },
    });
    expect(await edit(first)).toMatchObject({ status: 'held' });
  });

  it('refuses a Draft once the fields the Batch keeps hold too many bytes', async () => {
    const { client, agent, owner, database } = await heldBackend();
    const { batchId, third } = await heldBatch(client, agent);
    const fill = (n: number) =>
      database.db.execute(sql`
        insert into content_drafts (batch_id, kind, id, position, op, fields, outcome, changed_at)
        select ${batchId}, 'word', 'w_x' || ${n}::int, 10 + ${n}::int, 'create',
          jsonb_build_object('history', repeat('a', 16 * 1024 * 1024 - 20480)), 'returned', now()`);
    const edit = (primaryDefinition: string) =>
      agent.admin.content.edit({
        editionId: 'uk',
        kind: 'word',
        id: third.id,
        batchId,
        recordVersion: 1,
        fields: { ...third, primaryDefinition },
      });

    await fill(1);
    expect(await edit('Нове тлумачення.')).toMatchObject({ status: 'held' });
    await fill(2);
    await database.db.execute(sql`
      update content_drafts set fields = jsonb_build_object('history', repeat('a', 16 * 1024 * 1024))
      where batch_id = ${batchId} and outcome = 'returned'`);
    await expect(edit('Ще новіше тлумачення.')).rejects.toMatchObject({
      code: 'REFUSED',
      data: { refusals: [{ rule: 'limit' }] },
    });
    const { records } = await owner.admin.contentQueue.batchRecords({ batchId });
    expect(records.find(({ id }) => id === third.id)?.fields['primaryDefinition']).toBe(
      'Нове тлумачення.',
    );
  });

  it('ends the empty Batches a day old to open another, and refuses when there are none', async () => {
    const { agent, owner, database } = await heldBackend();
    const { batchId } = await agent.admin.content.openBatch({ editionId: 'uk' });
    await database.db.execute(sql`
      insert into content_batches (edition_id, changed_by, created_at, held)
      select edition_id, changed_by, created_at, true from content_batches, generate_series(1, 1999)
      where id = ${batchId}`);

    await expect(agent.admin.content.openBatch({ editionId: 'uk' })).rejects.toMatchObject({
      code: 'REFUSED',
      data: { refusals: [{ rule: 'limit' }] },
    });
    await database.db.execute(sql`
      update content_batches set created_at = now() - interval '2 days' where id = ${batchId}`);
    await agent.admin.content.openBatch({ editionId: 'uk' });
    const { batches } = await owner.admin.contentQueue.batches({});
    expect(batches).toHaveLength(2000);
    expect(batches.some(({ id }) => id === batchId)).toBe(false);
  });

  it('keeps one row of the same open flag, and refuses a flag over the most open', async () => {
    const { client, agent, owner, database } = await heldBackend();
    const { first } = await liveWords(client);
    const { batchId } = await agent.admin.content.openBatch({ editionId: 'uk' });
    const flag = (reason: string) =>
      agent.admin.content.flag({ editionId: 'uk', kind: 'word', id: first.id, batchId, reason });
    await flag('Перевірити');
    await flag('Перевірити');
    const { flags } = await owner.admin.contentQueue.flags({});
    expect(flags).toHaveLength(1);
    await owner.admin.contentQueue.resolveFlag({
      id: flags[0]?.id ?? 0,
      decision: 'accept',
      reason: 'Так',
    });
    await flag('Перевірити');
    expect((await owner.admin.contentQueue.flags({})).flags).toHaveLength(1);
    await database.db.execute(sql`
      insert into action_log (who, at, what, after, reason, edition_id)
      select who, at, what, after, reason || n, edition_id from action_log, generate_series(1, 999) n
      where what = 'content.word.flag' and id = (select max(id) from action_log)`);

    await expect(flag('Ще одне')).rejects.toMatchObject({
      code: 'REFUSED',
      data: { refusals: [{ rule: 'limit' }] },
    });
    expect((await owner.admin.contentQueue.flags({})).flags).toHaveLength(500);
  });
});
