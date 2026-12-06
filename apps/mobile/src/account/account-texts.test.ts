import { createMemorySessionStore, openAccount, systemRandom, type Account } from '@slovo/core';
import {
  createFakeAppleSignInSheet,
  createFakeBackend,
  createFakeGoogleSignInSheet,
  seedUserState,
} from '@slovo/core/testing';
import { describe, expect, it } from 'vitest';

import { accountProblemLine, accountSummary } from './account-texts';
import { count, fakeClock, strings } from '../test-support';

/** 12:00 in Kyiv. */
const noon = '2026-12-06T10:00:00Z';

async function open() {
  const api = createFakeBackend();
  const time = fakeClock(noon);
  const account = await openAccount({
    backend: api.backend,
    edition: { id: 'uk', isFeatureEnabled: () => false },
    googleSheet: createFakeGoogleSignInSheet(),
    appleSheet: createFakeAppleSignInSheet(),
    sessions: createMemorySessionStore(),
    userState: await seedUserState(),
    clock: time.clock,
    schedule: (run) => {
      run();
      return () => undefined;
    },
    random: systemRandom,
  });
  return { account, api, time };
}

const problemOf = ({ state }: Account) =>
  accountProblemLine({ state, strings: strings.account, count, clock: fakeClock(noon).clock });

describe('the Account row of Settings', () => {
  it('reads «Без входу» while signed out, and «Слова синхронізуються» with the email once signed in', async () => {
    const { account, api } = await open();
    const signedOut = { subtitle: 'Без входу', value: undefined };
    expect(accountSummary(account.state, strings.settings.rowSubtitles)).toEqual(signedOut);

    await account.requestCode('anna@mail.com');
    expect(accountSummary(account.state, strings.settings.rowSubtitles)).toEqual(signedOut);
    await account.verifyCode(api.account.sentCodes[0]?.code ?? '');

    expect(accountSummary(account.state, strings.settings.rowSubtitles)).toEqual({
      subtitle: 'Слова синхронізуються',
      value: 'anna@mail.com',
    });
  });

  it('reads nothing while the Account opens', () => {
    expect(accountSummary(undefined, strings.settings.rowSubtitles)).toEqual({
      subtitle: undefined,
      value: undefined,
    });
  });
});

describe('the problem line of the Account screen', () => {
  it('has none while nothing went wrong', async () => {
    const { account } = await open();

    expect(problemOf(account)).toBeUndefined();
  });

  it('asks for an email when none was typed', async () => {
    const { account } = await open();

    await account.requestCode('  ');

    expect(problemOf(account)).toBe('Введи адресу пошти.');
  });

  it('asks to check an email that is not one', async () => {
    const { account } = await open();

    await account.requestCode('anna@');

    expect(problemOf(account)).toBe('Перевір адресу пошти.');
  });

  it('counts the tries a wrong code has left, in their plural form', async () => {
    const { account } = await open();
    await account.requestCode('anna@mail.com');

    await account.verifyCode('999999');
    expect(problemOf(account)).toBe('Код не підходить. Лишилось 4 спроби.');
    await account.verifyCode('999998');
    await account.verifyCode('999997');
    await account.verifyCode('999996');

    expect(problemOf(account)).toBe('Код не підходить. Лишилась 1 спроба.');
  });

  it('asks for a new code once every try is spent, and waits only over the limit', async () => {
    const { account, api } = await open();
    await account.requestCode('anna@mail.com');

    for (let tries = 0; tries < 5; tries++) await account.verifyCode('999999');
    expect(problemOf(account)).toBe('Цей код уже не діє. Попроси новий.');
    api.failNext({ reason: 'too-many-requests', retryAfter: 60 });
    await account.verifyCode('999999');

    expect(problemOf(account)).toBe('Забагато спроб. Спробуй знову о 12:01.');
  });

  it('says from when the limit lets a code be asked for again, to the minute after', async () => {
    const { account, api } = await open();
    api.failNext({ reason: 'too-many-requests', retryAfter: 9 * 60 + 30 });

    await account.requestCode('anna@mail.com');

    expect(problemOf(account)).toBe('Забагато спроб. Спробуй знову о 12:10.');
  });

  it('asks to try later when the limit says not when', async () => {
    const { account, api } = await open();
    api.failNext('too-many-requests');

    await account.requestCode('anna@mail.com');

    expect(problemOf(account)).toBe('Забагато спроб. Спробуй трохи пізніше.');
  });

  it('says a code ran out, and keeps saying there is no connection under the field', async () => {
    const { account, api } = await open();
    await account.requestCode('anna@mail.com');

    api.account.expireCodes();
    await account.verifyCode(api.account.sentCodes[0]?.code ?? '');
    expect(problemOf(account)).toBe('Код більше не діє. Надішли новий.');
    api.failNext('offline', 'offline', 'offline', 'offline');
    await account.verifyCode(api.account.sentCodes[0]?.code ?? '');

    expect(problemOf(account)).toBe('Немає зʼєднання. Спробуй пізніше.');
  });

  it('opens the code with a word that it may be on its way when the request got no answer in time', async () => {
    const { account, api } = await open();
    api.failNext('no-answer');

    await account.requestCode('anna@mail.com');

    expect(account.state.status).toBe('code-sent');
    expect(problemOf(account)).toBe('Код, мабуть, надіслано — перевір пошту.');
  });
});
