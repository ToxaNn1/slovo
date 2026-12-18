import { normScenario, type GenerationRequest, type Scenario } from '@slovo/contracts/studio';
import type { Clock } from '@slovo/server-core';
import { onTestFinished } from 'vitest';

import { createDatabase, type Database } from '../../database/database';
import { studioGenerations, studioRenders } from '../../database/schema';
import { importedDatabases, silentLogger } from '../../test-support';
import { createStudioLimits } from '../limits/studio-limits';
import { createModelSteps } from '../model-step';
import { createRenderPost } from '../render/render-post';
import { createRenderQueue } from '../render/render-queue';
import { createFakeStudioPorts, memoryStudioFiles } from '../studio-fakes';
import { studioLibraryApi } from './library-api';

const ownDatabase = importedDatabases();

/** A clock a test moves by hand. */
function handClock(start: string): Clock & { set(at: string): void } {
  let now = new Date(start);
  return {
    now: () => now,
    set: (at) => {
      now = new Date(at);
    },
  };
}

export const scenario = (title: string): Scenario => normScenario({ title, caption: title });

/**
 * The library's HTTP API over a database of the test's own (the UA Edition
 * imported), with the R2 folder in memory and a hand-moved clock.
 */
export async function libraryBackend(start = '2026-11-01T10:00:00.000Z') {
  const own = await ownDatabase();
  onTestFinished(() => own.drop());
  const database = createDatabase(own.url, silentLogger);
  onTestFinished(() => database.close());
  const files = memoryStudioFiles();
  const clock = handClock(start);
  const ports = { ...createFakeStudioPorts(), files };
  const limits = createStudioLimits({ database, clock, messenger: ports.messenger });
  const queue = createRenderQueue({
    database,
    clock,
    ports,
    limits,
    callbackUrl: 'https://studio.test/api/render-callback',
    post: createRenderPost({
      database,
      ports,
      steps: createModelSteps({ database, clock, writer: ports.writer, limits }),
      studioUrl: (path) => `https://studio.test${path}`,
    }),
    freestyleRuntime: 'runtime-a',
  });
  const api = studioLibraryApi({ database, clock, files, renders: queue.renders });
  const request = (path: string, init?: RequestInit) =>
    api.request(new Request(new URL(path, 'https://studio.test'), init));
  return {
    database,
    files,
    clock,
    request,
    get: (path: string) => request(path),
    put: (path: string, body: unknown) =>
      request(path, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    seed: seeder(database),
  };
}

/** Rows the Generation and Render tickets write; here a test lays them down itself. */
function seeder({ db }: Database) {
  return {
    async generation({
      subject,
      at,
      scenarios = [scenario('a'), scenario('b'), scenario('c')],
    }: {
      subject: GenerationRequest['subject'];
      at: string;
      scenarios?: Scenario[];
    }): Promise<string> {
      const request: GenerationRequest = {
        subject,
        tone: 'auto',
        length: 'medium',
        format: 'auto',
        mascot: 'auto',
        notes: '',
        references: [],
      };
      const [row] = await db
        .insert(studioGenerations)
        .values({
          createdAt: new Date(at),
          request,
          wordId: subject.kind === 'word' ? subject.wordId : null,
          status: 'ready',
          scenarios,
          costUsd: 0.12,
        })
        .returning({ id: studioGenerations.id });
      if (row === undefined) throw new Error('no Generation was written');
      return row.id;
    },
    async render({
      generationId,
      scenario: index = 0,
      at,
      status = 'done',
      videoKey = status === 'done' ? `studio/videos/${generationId}-${String(index)}.mp4` : null,
    }: {
      generationId: string;
      scenario?: number;
      at: string;
      status?: 'queued' | 'rendering' | 'done' | 'failed';
      videoKey?: string | null;
    }): Promise<string> {
      const [row] = await db
        .insert(studioRenders)
        .values({
          generationId,
          scenario: index,
          size: '9:16',
          createdAt: new Date(at),
          status,
          renderer: status === 'done' ? 'server' : null,
          progress: status === 'rendering' ? 0.5 : 0,
          finishedAt: status === 'done' ? new Date(at) : null,
          videoKey,
          videoBytes: videoKey === null ? null : 1000,
          videoSeconds: videoKey === null ? null : 12,
          error: status === 'failed' ? 'the render broke' : null,
        })
        .returning({ id: studioRenders.id });
      if (row === undefined) throw new Error('no Render was written');
      return row.id;
    },
  };
}
