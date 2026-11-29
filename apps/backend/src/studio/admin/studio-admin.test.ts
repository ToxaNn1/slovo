import { MONTHLY_USD } from '@slovo/contracts/studio';
import { describe, expect, it } from 'vitest';

import { studioSessions, studioSettings } from '../../database/schema';
import { signedInAdmin, TEST_STUDIO_PASSWORD, testApp } from '../../test-support';
import { studio } from '../auth/studio-test-support';

/** A studio with no device signed in yet, its Власник and an Адмін. */
async function admin() {
  const backend = testApp({ studio: {} });
  await backend.database.db.delete(studioSessions);
  await backend.database.db.delete(studioSettings);
  const owner = await signedInAdmin(backend, 'owner');
  return { ...studio(backend), owner: owner.client };
}

const refusalOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'answered',
    (error: unknown) => (error as { code?: string }).code,
  );

describe('the admin «Студія» block', () => {
  it('shows the server render, its failures, the devices and the monthly cap', async () => {
    const { owner, device } = await admin();
    await device();
    await device();
    expect(await owner.admin.studio()).toEqual({
      studio: { serverRender: true, failuresInRow: 0, signedInDevices: 2, monthlyUsd: MONTHLY_USD },
    });
  });

  it('signs every device out', async () => {
    const { owner, device, signedIn } = await admin();
    const phone = await device();
    const laptop = await device();
    const { studio: after } = await owner.admin.studioAction({ action: 'sign-out-everywhere' });
    expect(after.signedInDevices).toBe(0);
    expect(await signedIn(phone)).toBe(false);
    expect(await signedIn(laptop)).toBe(false);
    // A device signs in again with the same password.
    await device();
  });

  it('changes the studio password: the new one signs in, the old one no more', async () => {
    const { owner, signIn, device, signedIn } = await admin();
    const phone = await device();
    await owner.admin.studioAction({
      action: 'change-password',
      password: 'a brand new studio password',
    });
    expect((await signIn(TEST_STUDIO_PASSWORD)).status).toBe(401);
    await device('a brand new studio password');
    // A device signed in before keeps its session; «Вийти з усіх пристроїв» ends it.
    expect(await signedIn(phone)).toBe(true);
  });

  it('turns the server render back on and clears its failures in a row', async () => {
    const { owner, backend } = await admin();
    await backend.database.db
      .insert(studioSettings)
      .values({ id: 1, serverRender: false, renderFailuresInRow: 3 });
    expect((await owner.admin.studio()).studio).toMatchObject({
      serverRender: false,
      failuresInRow: 3,
    });
    const { studio: after } = await owner.admin.studioAction({ action: 'enable-server-render' });
    expect(after).toMatchObject({ serverRender: true, failuresInRow: 0 });
  });

  it('sets the monthly cap, and keeps it', async () => {
    const { owner } = await admin();
    const { studio: after } = await owner.admin.setStudioMonthlyLimit({ monthlyUsd: 45 });
    expect(after.monthlyUsd).toBe(45);
    expect((await owner.admin.studio()).studio.monthlyUsd).toBe(45);
    expect(await refusalOf(owner.admin.setStudioMonthlyLimit({ monthlyUsd: 0 }))).toBe(
      'BAD_REQUEST',
    );
  });

  it('refuses a short new password', async () => {
    const { owner } = await admin();
    expect(
      await refusalOf(owner.admin.studioAction({ action: 'change-password', password: 'short' })),
    ).toBe('BAD_REQUEST');
  });

  it("is the Власник's alone", async () => {
    const { backend } = await admin();
    const other = (await signedInAdmin(backend, 'admin')).client;
    expect(await refusalOf(other.admin.studio())).toBe('FORBIDDEN');
    expect(await refusalOf(other.admin.studioAction({ action: 'sign-out-everywhere' }))).toBe(
      'FORBIDDEN',
    );
    expect(await refusalOf(other.admin.setStudioMonthlyLimit({ monthlyUsd: 50 }))).toBe(
      'FORBIDDEN',
    );
    expect(await refusalOf(backend.client.admin.studio())).toBe('UNAUTHORIZED');
  });

  it('is not found while the studio is off', async () => {
    const backend = testApp();
    const owner = (await signedInAdmin(backend, 'owner')).client;
    expect(await refusalOf(owner.admin.studio())).toBe('NOT_FOUND');
    expect(await refusalOf(owner.admin.studioAction({ action: 'enable-server-render' }))).toBe(
      'NOT_FOUND',
    );
  });
});
