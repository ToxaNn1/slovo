import { NoAnswerError } from '@slovo/contracts/api';
import type { Schedule } from '@slovo/core';
import { describe, expect, it } from 'vitest';

import { REQUEST_TIMEOUT } from '../api';
import { createMediaFetcher, type MediaFetch } from './media-fetcher';

/** A schedule whose time moves only when the test says. */
function fakeSchedule() {
  let now = 0;
  let timers: { at: number; run: () => void }[] = [];
  const schedule: Schedule = (run, delay) => {
    const timer = { at: now + delay, run };
    timers.push(timer);
    return () => {
      timers = timers.filter((other) => other !== timer);
    };
  };
  return {
    schedule,
    pending: () => timers.length,
    elapse(ms: number) {
      now += ms;
      const due = timers.filter((timer) => timer.at <= now);
      timers = timers.filter((timer) => timer.at > now);
      for (const timer of due) timer.run();
    },
  };
}

type Answer = Awaited<ReturnType<MediaFetch>>;

/** A fetch whose answer comes only when the test gives it, and the signals it was sent. */
function heldFetch() {
  const signals: AbortSignal[] = [];
  let answer: (response: Answer) => void = () => undefined;
  const fetch: MediaFetch = (_url, init) => {
    signals.push(init.signal);
    return new Promise<Answer>((resolve) => {
      answer = resolve;
    });
  };
  return {
    fetch,
    signals,
    answer: (response: Answer) => {
      answer(response);
    },
  };
}

const URL = 'https://media.example/uk/audio/slovo.m4a';

describe('The media fetcher', () => {
  it('downloads a file whole', async () => {
    const time = fakeSchedule();
    const { fetch, answer } = heldFetch();
    const fetcher = createMediaFetcher({ fetch, schedule: time.schedule });

    const download = fetcher.download(URL);
    answer(new Response(new Uint8Array([1, 2, 3])));

    expect(await download).toEqual(new Uint8Array([1, 2, 3]));
    expect(time.pending()).toBe(0);
  });

  it('rejects a failed response', async () => {
    const time = fakeSchedule();
    const { fetch, answer } = heldFetch();
    const fetcher = createMediaFetcher({ fetch, schedule: time.schedule });

    const download = fetcher.download(URL);
    answer(new Response(null, { status: 404 }));

    await expect(download).rejects.toThrow('404');
    expect(time.pending()).toBe(0);
  });

  it('gives a download up as no answer and aborts it once it has waited the request timeout', async () => {
    const time = fakeSchedule();
    const { fetch, signals } = heldFetch();
    const fetcher = createMediaFetcher({ fetch, schedule: time.schedule });

    const download = fetcher.download(URL);
    time.elapse(REQUEST_TIMEOUT - 1);
    expect(signals[0]?.aborted).toBe(false);
    time.elapse(1);

    await expect(download).rejects.toBeInstanceOf(NoAnswerError);
    expect(signals[0]?.aborted).toBe(true);
  });

  it('gives a download up when its body stops coming before the request timeout', async () => {
    const time = fakeSchedule();
    const { fetch, answer, signals } = heldFetch();
    const fetcher = createMediaFetcher({ fetch, schedule: time.schedule });

    const download = fetcher.download(URL);
    answer({ ok: true, status: 200, arrayBuffer: () => new Promise<ArrayBuffer>(() => undefined) });
    await Promise.resolve();
    time.elapse(REQUEST_TIMEOUT);

    await expect(download).rejects.toBeInstanceOf(NoAnswerError);
    expect(signals[0]?.aborted).toBe(true);
  });
});
