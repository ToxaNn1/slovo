import * as Sentry from '@sentry/node';
import type { NodeOptions } from '@sentry/node';
import { expect, it } from 'vitest';

import { createSentryReporter } from './sentry-reporter';

/** A DSN of no real project: the fake transport sends nothing anywhere. */
const DSN = 'https://public@example.invalid/1';

/** A transport that keeps the payload of every item it would send. */
function keptTransport(sent: unknown[]): NonNullable<NodeOptions['transport']> {
  return () => ({
    send: (envelope) => {
      for (const [, payload] of envelope[1]) sent.push(payload);
      return Promise.resolve({});
    },
    flush: () => Promise.resolve(true),
  });
}

it("sends a served request as a transaction of its route's pattern and status, and nothing of the request", async () => {
  const sent: unknown[] = [];
  const reporter = await createSentryReporter(DSN, 'production', {
    transport: keptTransport(sent),
    tracesSampleRate: 1,
  });
  Sentry.setUser({ email: 'anna@mail.com', ip_address: '10.1.2.3' });

  const startedAt = Date.now() - 120;
  reporter.served({ route: 'POST /v1/*', status: 503, startedAt, ms: 120 });
  await Sentry.flush(2000);

  const text = JSON.stringify(sent);
  expect(text).not.toContain('anna@mail.com');
  expect(text).not.toContain('10.1.2.3');
  const transaction = sent.find(
    (payload) =>
      typeof payload === 'object' &&
      payload !== null &&
      'type' in payload &&
      payload.type === 'transaction',
  );
  expect(transaction).not.toHaveProperty('request');
  expect(transaction).not.toHaveProperty('user');
  expect(transaction).toMatchObject({
    transaction: 'POST /v1/*',
    environment: 'production',
    contexts: {
      trace: { op: 'http.server', status: 'unavailable' },
      response: { status_code: 503 },
    },
  });
  expect(transaction).toHaveProperty('timestamp', (startedAt + 120) / 1000);
});

it('sends no transaction at a rate of 0', async () => {
  const sent: unknown[] = [];
  const reporter = await createSentryReporter(DSN, 'production', {
    transport: keptTransport(sent),
    tracesSampleRate: 0,
  });

  reporter.served({ route: 'GET /v1/*', status: 200, startedAt: Date.now(), ms: 5 });
  await Sentry.flush(2000);

  expect(sent).not.toContainEqual(expect.objectContaining({ type: 'transaction' }));
});

it('sends Sentry the report alone: no request, user or breadcrumbs, the scrubbed message and the frames', async () => {
  const sent: unknown[] = [];
  const reporter = await createSentryReporter(DSN, 'staging', {
    transport: () => ({
      send: (envelope) => {
        // An envelope is its headers and its items, each an item's headers and its payload.
        for (const [, payload] of envelope[1]) sent.push(payload);
        return Promise.resolve({});
      },
      flush: () => Promise.resolve(true),
    }),
  });
  // What an integration or a careless call might have put on the scope.
  Sentry.setUser({ email: 'anna@mail.com', ip_address: '10.1.2.3' });
  Sentry.addBreadcrumb({ message: 'GET /v1/account?email=anna@mail.com' });

  reporter.report({
    name: 'Error',
    message: 'User [email] not found',
    stack: '\n    at signIn (src/account.ts:10:5)',
    requestId: 'req-1',
  });
  await Sentry.flush(2000);

  const text = JSON.stringify(sent);
  expect(text).not.toContain('anna@mail.com');
  expect(text).not.toContain('10.1.2.3');
  const event = sent.find(
    (payload) => typeof payload === 'object' && payload !== null && 'exception' in payload,
  );
  expect(event).not.toHaveProperty('request');
  expect(event).not.toHaveProperty('user');
  expect(event).not.toHaveProperty('breadcrumbs');
  expect(event).toMatchObject({
    environment: 'staging',
    tags: { requestId: 'req-1' },
    exception: {
      values: [
        {
          type: 'Error',
          value: 'User [email] not found',
          stacktrace: { frames: [expect.objectContaining({ function: 'signIn' })] },
        },
      ],
    },
  });
});
