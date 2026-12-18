import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { createAdminStore } from '../admin/admin-store';
import { alertText } from '../alerts/owner-chat';
import { adminHeaders, newIp, passTime, signedInAdmin, testApp } from '../test-support';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** The alerts of the sign-in blocks a backend sent the owner. */
const blockAlerts = (backend: ReturnType<typeof testApp>) =>
  backend.alerts.sent.filter((alert) => alert.kind === 'sign-in-blocks');

// The counts of an hour are the database's, so each test starts a day later.
describe('the owner is told of the sign-in blocks', () => {
  it('of the readers once an hour, past 100 refusals', async () => {
    passTime(24 * HOUR);
    const backend = testApp();
    const client = backend.clientFrom(newIp());
    const check = () =>
      client.account.verifyCode({ email: `reader-${randomUUID()}@example.com`, code: '000000' });
    // 30 checks from one IP address in 10 minutes pass the limit, the rest are refused.
    for (let checked = 0; checked < 130; checked++) {
      await check().catch(() => undefined);
    }
    expect(blockAlerts(backend)).toEqual([]);

    await expect(check()).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
    for (let checked = 0; checked < 50; checked++) {
      await check().catch(() => undefined);
    }

    expect(blockAlerts(backend)).toEqual([
      { kind: 'sign-in-blocks', of: 'reader', threshold: 100 },
    ]);
    expect(alertText({ kind: 'sign-in-blocks', of: 'reader', threshold: 100 })).toBe(
      '🔒 Вхід читачів: понад 100 відмов лімітів за годину. Схоже, хтось підбирає коди або не дає людям увійти; подробиці в «Безпеці».',
    );

    // The next hour tells again, once it is past the threshold again.
    passTime(HOUR + MINUTE);
    for (let checked = 0; checked < 131; checked++) {
      await check().catch(() => undefined);
    }
    expect(blockAlerts(backend)).toHaveLength(2);
  });

  it('of the admin once an hour, past 10 refusals', async () => {
    passTime(2 * 24 * HOUR);
    const backend = testApp();
    await signedInAdmin(backend, 'owner');
    const email = `fresh-${randomUUID()}@example.com`;
    await createAdminStore(backend.database).addAdminUser({
      email,
      role: 'owner',
      createdAt: new Date(),
    });
    const attacker = backend.clientWith(adminHeaders(), newIp());
    const guess = () => attacker.admin.verifyCode({ email, code: '000000' }).catch(() => undefined);
    // The first two are wrong codes; the third blocks, and each after it is refused.
    for (let attempt = 0; attempt < 12; attempt++) await guess();
    expect(blockAlerts(backend)).toEqual([]);

    await guess();
    for (let attempt = 0; attempt < 10; attempt++) await guess();

    expect(blockAlerts(backend)).toEqual([{ kind: 'sign-in-blocks', of: 'admin', threshold: 10 }]);
    expect(alertText({ kind: 'sign-in-blocks', of: 'admin', threshold: 10 })).toBe(
      '🔒 Вхід в адмінку: понад 10 відмов лімітів за годину. Схоже, хтось підбирає коди або не дає людям увійти; подробиці в «Безпеці».',
    );
  });
});
