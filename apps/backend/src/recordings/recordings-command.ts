// `pnpm recordings`: records the Words of every Edition that miss a Recording
// on the database DATABASE_URL names, puts the files in the Media Store,
// deletes the files of rows retired 30 days ago, prints the counts and exits.
// After two runs in a row whose generator made no file it stops for the
// Edition and tells the owner in Telegram. A failed run is reported to Sentry
// and to the owner's Telegram chat.
// The Railway Cron service «recordings» runs it hourly from
// recordings.Dockerfile, which holds the voice models (docs/deploy.md):
// HolosTTS reads Соломія and ukrainian-tts the four first Narrator Voices.
import { fileURLToPath } from 'node:url';

import { systemClock } from '@slovo/server-core';

import { commandFailureOf } from '../alerts/command-failure';
import { ownerAlertsOf } from '../alerts/owner-chat';
import { readConfig, RecordingsConfigSchema } from '../config';
import { createDatabase } from '../database/database';
import { reachDatabase } from '../database/reach-database';
import { readEditions } from '../edition/edition-folders';
import { createLogger } from '../logger';
import { memoryMediaStore, r2MediaStore } from '../media/media-store';
import { engineGenerator, GENERATOR_TIMEOUT_MS, scriptGenerator } from './generator';
import { createRecordings } from './recordings';

const GENERATE_SCRIPT = fileURLToPath(new URL('../../recordings/generate.py', import.meta.url));

/** The Narrator Voices each engine of `generate.py` reads, as the script names them. */
const UKRAINIAN_TTS_VOICES = ['oksana', 'taras', 'marta', 'ostap'];
const HOLOS_VOICES = ['solomiia'];

/** The engines read one after another, so each gets half of a run's time limit. */
const ENGINE_TIMEOUT_MS = GENERATOR_TIMEOUT_MS / 2;

async function main(): Promise<number> {
  const config = readConfig(RecordingsConfigSchema, process.env);
  const logger = createLogger();
  const database = createDatabase(config.DATABASE_URL, logger);
  try {
    await reachDatabase(database, logger);
    const counts = await createRecordings({
      database,
      clock: systemClock,
      store:
        config.r2 === undefined
          ? memoryMediaStore()
          : r2MediaStore(config.r2, { clock: systemClock }),
      generator: engineGenerator([
        {
          voices: HOLOS_VOICES,
          generator: scriptGenerator({
            command: [config.RECORDINGS_HOLOS_PYTHON, '-I', GENERATE_SCRIPT, '--engine', 'holos'],
            modelDir: config.RECORDINGS_HOLOS_MODEL_DIR,
            timeoutMs: ENGINE_TIMEOUT_MS,
          }),
        },
        {
          voices: UKRAINIAN_TTS_VOICES,
          generator: scriptGenerator({
            command: [config.RECORDINGS_PYTHON, '-I', GENERATE_SCRIPT],
            modelDir: config.RECORDINGS_MODEL_DIR,
            timeoutMs: ENGINE_TIMEOUT_MS,
          }),
        },
      ]),
      editions: readEditions(config.EDITIONS_DIR),
      alerts: ownerAlertsOf(database, config, logger),
      deployment: config.RAILWAY_DEPLOYMENT_ID,
      batch: config.RECORDINGS_BATCH,
    }).run();
    console.log(
      `recordings: ${String(counts.recorded)} Words recorded, ${String(counts.failed)} failed, ` +
        `${String(counts.stalled)} Editions stopped, ${String(counts.deleted)} retired files deleted`,
    );
    return 0;
  } catch (error) {
    console.error(`recordings failed: ${error instanceof Error ? error.message : String(error)}`);
    await commandFailureOf(config, logger)('recordings', error);
    return 1;
  } finally {
    await database.close();
  }
}

process.exitCode = await main();
