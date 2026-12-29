import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';

import { FEEDBACK_PAGE_SIZE } from '@slovo/contracts/admin-api';
import type { Feedback } from '@slovo/contracts';
import type { ApiClient } from '@slovo/contracts/api';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import type { Database } from '../database/database';
import { accounts, feedback } from '../database/schema';
import { createLogger } from '../logger';
import {
  adminHeaders,
  newIp,
  passTime,
  signedInAdmin,
  testApp,
  testEditions,
} from '../test-support';

const DAY = 24 * 60 * 60 * 1000;

/** An email no other test uses. */
const newEmail = () => `reader-${randomUUID()}@example.com`;

/** A text no other test sends, since the tests of the file share their database. */
const newText = () => `Додайте темну тему для віджета ${randomUUID()}`;

/** The client of a new Session of the email's Account on the backend. */
async function signIn(
  { client, clientOf, mailer }: ReturnType<typeof testApp>,
  email = newEmail(),
): Promise<ApiClient> {
  await client.account.requestCode({ email, editionId: 'uk' });
  const { token } = await client.account.verifyCode({ email, code: mailer.codeSentTo(email) });
  return clientOf(token);
}

/** A valid Feedback of the UA Edition. */
const validFeedback = (change: Partial<Feedback> = {}): Feedback => ({
  editionId: 'uk',
  kind: 'idea',
  text: newText(),
  replyEmail: '',
  appVersion: '1.0.1',
  deviceModel: 'iPhone 15 Pro Max',
  supportCode: '7F3K-92QD',
  ...change,
});

/** A Feedback's body as JSON, for a test that sends its own request. */
const post = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

/** Every row the database keeps of Feedbacks with the text. */
const keptOf = ({ db }: Database, text: string) =>
  db.select().from(feedback).where(eq(feedback.text, text));

describe('feedback.send', () => {
  it('keeps a valid Feedback with its time of arrival and answers 202 with no body', async () => {
    const { request, database } = testApp();
    passTime(1000);
    const arrived = new Date();
    const sent = validFeedback({ replyEmail: '  reader@example.com ' });

    const response = await request('/v1/feedback', post(sent));

    expect(response.status).toBe(202);
    await expect(response.text()).resolves.toBe('');
    await expect(keptOf(database, sent.text)).resolves.toEqual([
      {
        id: expect.any(String) as unknown,
        editionId: 'uk',
        kind: 'idea',
        text: sent.text,
        replyEmail: 'reader@example.com',
        appVersion: '1.0.1',
        deviceModel: 'iPhone 15 Pro Max',
        supportCode: '7F3K-92QD',
        receivedAt: arrived,
        readAt: null,
        // Sent with no Session, the Feedback names no Account.
        accountId: null,
      },
    ]);
  });

  it('keeps no reply email when the reader leaves none, and the text trimmed', async () => {
    const { client, database } = testApp();
    const text = newText();

    await client.feedback.send(validFeedback({ text: `  ${text}\n`, kind: 'bug' }));

    const [row] = await keptOf(database, text);
    expect(row).toMatchObject({ kind: 'bug', text, replyEmail: null });
  });

  it('keeps no IP address from a device with no Session', async () => {
    const { request, database } = testApp();
    const sent = validFeedback();

    await request('/v1/feedback', post(sent, { 'x-forwarded-for': '203.0.113.7' }));

    const [row] = await keptOf(database, sent.text);
    expect(JSON.stringify(row)).not.toContain('203.0.113.7');
  });

  it('keeps the Account of a signed-in reader', async () => {
    const backend = testApp();
    const email = newEmail();
    const reader = await signIn(backend, email);
    const sent = validFeedback();

    await reader.feedback.send(sent);

    const [row] = await keptOf(backend.database, sent.text);
    const [account] = await backend.database.db
      .select()
      .from(accounts)
      .where(eq(accounts.email, email));
    expect(row?.accountId).toBe(account?.id);
    expect(JSON.stringify(row)).not.toContain(email);
  });

  it('takes a Feedback with a Session that is not on as anonymous', async () => {
    const { request, database } = testApp();
    const sent = validFeedback();

    const response = await request(
      '/v1/feedback',
      post(sent, { authorization: 'Bearer a-session-token' }),
    );

    expect(response.status).toBe(202);
    const [row] = await keptOf(database, sent.text);
    expect(row?.accountId).toBeNull();
  });

  it('deletes the Feedbacks of an Account once it is deleted, as they may carry its email', async () => {
    const backend = testApp();
    const reader = await signIn(backend);
    const sent = validFeedback({ replyEmail: newEmail() });
    await reader.feedback.send(sent);

    await reader.account.delete();

    await expect(keptOf(backend.database, sent.text)).resolves.toEqual([]);
  });

  it.each([
    ['an unknown kind', { kind: 'praise' }],
    ['an empty text', { text: '   ' }],
    ['a text over 2000 characters', { text: 'а'.repeat(2001) }],
    ['a reply email that is not one', { replyEmail: 'not an email' }],
    ['an app version that is not one', { appVersion: 'latest' }],
    ['a Support code that is not one', { supportCode: 'ABCD' }],
    ['a device id', { deviceId: 'device-1' }],
    ['an Install id', { installId: 'install-1' }],
  ])('refuses a Feedback with %s as 400 and keeps nothing', async (_, change) => {
    const { request, database } = testApp();
    const sent = { ...validFeedback(), ...change };

    const response = await request('/v1/feedback', post(sent));

    expect(response.status).toBe(400);
    if (typeof sent.text === 'string') {
      await expect(keptOf(database, sent.text)).resolves.toEqual([]);
    }
  });

  it('answers an Edition it does not serve as NOT_FOUND', async () => {
    const { client } = testApp();

    await expect(client.feedback.send(validFeedback({ editionId: 'pl' }))).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('answers an Edition with Feedback switched off as NOT_FOUND and keeps nothing', async () => {
    const folder = testEditions(['off'], (config) => ({
      ...config,
      featureSwitches: { ...config.featureSwitches, feedback: 'off' },
    }));
    const { client, database } = testApp({ editions: folder.read() });
    const sent = validFeedback({ editionId: 'off' });

    await expect(client.feedback.send(sent)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(keptOf(database, sent.text)).resolves.toEqual([]);
  });

  it('answers NOT_FOUND once the owner turns Feedback off remotely', async () => {
    const { client, kill } = testApp({ editions: testEditions(['remote']).read() });
    await kill('remote', 'feedback');

    await expect(
      client.feedback.send(validFeedback({ editionId: 'remote' })),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('logs no reply email and no text of a Feedback', async () => {
    const lines: string[] = [];
    const logger = createLogger(
      new Writable({
        write(chunk: Buffer, _encoding, done) {
          lines.push(chunk.toString());
          done();
        },
      }),
    );
    const { client } = testApp({ logger });
    const replyEmail = newEmail();
    const sent = validFeedback({ replyEmail });

    await client.feedback.send(sent);

    expect(lines.join('')).not.toContain(replyEmail);
    expect(lines.join('')).not.toContain(sent.text);
  });
});

describe('the Feedbacks from one IP address', () => {
  it('are at most 5 a day: the 6th is TOO_MANY_REQUESTS with Retry-After, and keeps nothing', async () => {
    const { client, request, database } = testApp();
    for (let sent = 0; sent < 5; sent++) await client.feedback.send(validFeedback());
    passTime(DAY / 2);
    const sixth = validFeedback();

    const response = await request('/v1/feedback', post(sixth));

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe(String(DAY / 2 / 1000));
    await expect(keptOf(database, sixth.text)).resolves.toEqual([]);
  });

  it('hold back no other IP address, nor its Mistake Reports, and are taken again the next day', async () => {
    const { client, clientFrom } = testApp();
    for (let sent = 0; sent < 5; sent++) await client.feedback.send(validFeedback());
    await expect(client.feedback.send(validFeedback())).rejects.toMatchObject({
      code: 'TOO_MANY_REQUESTS',
    });

    await expect(clientFrom(newIp()).feedback.send(validFeedback())).resolves.toBeUndefined();
    await expect(
      client.reports.send({
        editionId: 'uk',
        entryId: 'w_feedback1',
        type: 'typo',
        comment: '',
        appVersion: '1.0.1',
        contentVersion: 1,
      }),
    ).resolves.toBeUndefined();
    passTime(DAY);
    await expect(client.feedback.send(validFeedback())).resolves.toBeUndefined();
  });
});

/** A backend whose admin is on, with a signed-in Власник. */
async function ownerOn(options: Parameters<typeof testApp>[0] = {}) {
  const backend = testApp(options);
  const owner = await signedInAdmin(backend, 'owner');
  return { ...backend, owner };
}

/** A backend of its own Edition, so its «Побажання» list none of another test's. */
async function inboxOf() {
  const editionId = `f${randomUUID().slice(0, 6)}`;
  const backend = await ownerOn({ editions: testEditions([editionId]).read() });
  const sendFeedback = async (change: Partial<Feedback> = {}) => {
    const sent = validFeedback({ editionId, ...change });
    await backend.clientFrom(newIp()).feedback.send(sent);
    return sent;
  };
  return { ...backend, editionId, send: sendFeedback };
}

describe('«Побажання» in the admin', () => {
  it('lists the Feedbacks newest first, each unread, with the count of the unread', async () => {
    const { owner, editionId, send } = await inboxOf();
    const older = await send({ kind: 'bug', replyEmail: 'reader@example.com' });
    passTime(1000);
    const newer = await send();

    const listed = await owner.client.admin.feedback.list({ editionId });

    expect(listed).toEqual({
      feedback: [
        {
          id: expect.any(String) as unknown,
          editionId,
          kind: 'idea',
          text: newer.text,
          replyEmail: null,
          appVersion: '1.0.1',
          deviceModel: 'iPhone 15 Pro Max',
          supportCode: '7F3K-92QD',
          receivedAt: new Date().toISOString(),
          readAt: null,
        },
        expect.objectContaining({ text: older.text, replyEmail: 'reader@example.com' }),
      ],
      total: 2,
      unread: 2,
    });
  });

  it('marks a Feedback read and unread again, and lists only the unread on ask', async () => {
    const { owner, editionId, send } = await inboxOf();
    const read = await send();
    const unread = await send();
    const { feedback: listed } = await owner.client.admin.feedback.list({ editionId });
    const id = listed.find((kept) => kept.text === read.text)?.id ?? '';

    const marked = await owner.client.admin.feedback.markRead({ id, read: true });
    const onlyUnread = await owner.client.admin.feedback.list({ editionId, unread: 'true' });

    expect(marked.readAt).toBe(new Date().toISOString());
    expect(onlyUnread).toMatchObject({ total: 1, unread: 1 });
    expect(onlyUnread.feedback.map((kept) => kept.text)).toEqual([unread.text]);

    await owner.client.admin.feedback.markRead({ id, read: false });
    await expect(owner.client.admin.feedback.list({ editionId })).resolves.toMatchObject({
      unread: 2,
    });
  });

  it('answers NOT_FOUND to mark a Feedback that is not kept', async () => {
    const { owner } = await inboxOf();

    await expect(
      owner.client.admin.feedback.markRead({ id: randomUUID(), read: true }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('lists a page at a time, with the count of all on each, and none past the last', async () => {
    const { owner, editionId, send } = await inboxOf();
    for (let sent = 0; sent < FEEDBACK_PAGE_SIZE + 1; sent++) await send();

    const first = await owner.client.admin.feedback.list({ editionId });
    const second = await owner.client.admin.feedback.list({ editionId, page: 2 });
    const past = await owner.client.admin.feedback.list({ editionId, page: 3 });

    expect(first.feedback).toHaveLength(FEEDBACK_PAGE_SIZE);
    expect(second.feedback).toHaveLength(1);
    expect(past.feedback).toEqual([]);
    expect([first.total, second.total, past.total]).toEqual([51, 51, 51]);
  });

  it('writes nothing to the Action log for reading or marking', async () => {
    const { owner, editionId, send } = await inboxOf();
    await send();
    const before = (await owner.client.admin.actions({})).actions;

    const { feedback: listed } = await owner.client.admin.feedback.list({ editionId });
    await owner.client.admin.feedback.markRead({ id: listed[0]?.id ?? '', read: true });

    expect((await owner.client.admin.actions({})).actions).toEqual(before);
  });

  it('refuses an Адмін and an Агент', async () => {
    const backend = await ownerOn();
    const adminUser = await signedInAdmin(backend, 'admin');
    const { token } = await backend.owner.client.admin.issueAgentToken({
      name: `agent-${randomUUID().slice(0, 8)}`,
      reason: 'content',
    });
    const agent = backend.clientWith({ ...adminHeaders(), authorization: `Bearer ${token}` });

    for (const caller of [adminUser.client, agent]) {
      await expect(caller.admin.feedback.list({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(
        caller.admin.feedback.markRead({ id: randomUUID(), read: true }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
  });
});
