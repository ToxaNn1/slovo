import { describe, expect, it } from 'vitest';

import { WEB_ANALYTICS_FRESH_FOR_MS } from '../analytics/web-analytics';
import { passTime, signedInAdmin, testApp } from '../test-support';

const PERIOD = { from: '2026-10-31', to: '2026-11-29' };

const TOTALS = {
  visits: 50,
  pageViews: 150,
  visitsByDay: [
    { key: '2026-11-28', count: 20 },
    { key: '2026-11-29', count: 30 },
  ],
  pages: [
    { key: '/', count: 120 },
    { key: '/privacy', count: 30 },
  ],
  referrers: [
    { key: 'www.google.com', count: 30 },
    { key: '', count: 20 },
  ],
  countries: [{ key: 'UA', count: 50 }],
};

/** A backend and an Адмін signed in to it. */
async function landingBackend(options: Parameters<typeof testApp>[0] = {}) {
  const app = testApp(options);
  // The admin is on once a Власник exists; an Адмін reads the Аналітика.
  await signedInAdmin(app, 'owner');
  const { client } = await signedInAdmin(app, 'admin');
  return { app, client };
}

describe('the landing visits read', () => {
  it('answers Cloudflare Web Analytics of the period, with when it was read', async () => {
    const { app, client } = await landingBackend();
    app.cloudflare.answer(TOTALS);

    const visits = await client.admin.landingVisits(PERIOD);

    expect(visits).toEqual({ state: 'ready', ...TOTALS, fetchedAt: new Date().toISOString() });
    expect(app.cloudflare.asked).toEqual([PERIOD]);
  });

  it('calls Cloudflare at most once per period in 15 minutes', async () => {
    const { app, client } = await landingBackend();
    app.cloudflare.answer(TOTALS);
    const first = await client.admin.landingVisits(PERIOD);

    passTime(WEB_ANALYTICS_FRESH_FOR_MS - 1000);
    const kept = await client.admin.landingVisits(PERIOD);
    expect(kept).toEqual(first);
    expect(app.cloudflare.asked).toHaveLength(1);

    passTime(2000);
    const fresh = await client.admin.landingVisits(PERIOD);
    expect(app.cloudflare.asked).toHaveLength(2);
    expect(fresh).toEqual({ ...first, fetchedAt: new Date().toISOString() });
  });

  it('answers unavailable while Cloudflare is down, and keeps no failure', async () => {
    const { app, client } = await landingBackend();
    app.cloudflare.down(true);

    expect(await client.admin.landingVisits(PERIOD)).toEqual({ state: 'unavailable' });

    app.cloudflare.down(false);
    app.cloudflare.answer(TOTALS);
    expect(await client.admin.landingVisits(PERIOD)).toMatchObject({ state: 'ready', visits: 50 });
  });

  it('answers off while the token or the account is unset', async () => {
    const { client } = await landingBackend({ cloudflare: 'unset' });

    expect(await client.admin.landingVisits(PERIOD)).toEqual({ state: 'off' });
  });
});
