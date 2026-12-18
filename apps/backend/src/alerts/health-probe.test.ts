import { describe, expect, it } from 'vitest';

import { createHealthProbe } from './cron-command';

const URL = 'https://api.example.test/health';

/** A fetch that plays the given outcomes in order: a status, or a thrown error. */
function fetchPlaying(outcomes: (number | Error)[]) {
  const calls: string[] = [];
  const fetchWith = (input: string): Promise<Response> => {
    calls.push(input);
    const outcome = outcomes[calls.length - 1] ?? 200;
    if (outcome instanceof Error) return Promise.reject(outcome);
    return Promise.resolve(new Response(null, { status: outcome }));
  };
  return { fetchWith, calls };
}

const noWait = () => Promise.resolve();

describe('createHealthProbe', () => {
  it('counts the backend as up with no URL', async () => {
    const { fetchWith, calls } = fetchPlaying([]);
    expect(await createHealthProbe(undefined, fetchWith, noWait).up()).toBe(true);
    expect(calls).toEqual([]);
  });

  it('counts the backend as up when the first answer is 2xx', async () => {
    const { fetchWith, calls } = fetchPlaying([200]);
    expect(await createHealthProbe(URL, fetchWith, noWait).up()).toBe(true);
    expect(calls).toEqual([URL]);
  });

  it('asks again after a timeout or a 5xx and counts the backend as up when a later answer is 2xx', async () => {
    const { fetchWith, calls } = fetchPlaying([new Error('timeout'), 503, 200]);
    const waits: number[] = [];
    const probe = createHealthProbe(URL, fetchWith, (ms) => {
      waits.push(ms);
      return Promise.resolve();
    });
    expect(await probe.up()).toBe(true);
    expect(calls).toHaveLength(3);
    expect(waits).toHaveLength(2);
    expect(waits.every((ms) => ms > 0)).toBe(true);
  });

  it('counts the backend as down only when every attempt fails', async () => {
    const { fetchWith, calls } = fetchPlaying([new Error('timeout'), 502, new Error('reset')]);
    expect(await createHealthProbe(URL, fetchWith, noWait).up()).toBe(false);
    expect(calls).toHaveLength(3);
  });
});
