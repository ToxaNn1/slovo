import type { CommandFailureConfig } from '../config';
import { reportOf, type ErrorReporter } from '../error-reporter';
import { createSentryReporter } from '../sentry-reporter';
import { ownerBotOf } from './owner-chat';
import type { TelegramPort } from './telegram-bot';

/** Sentry as a command uses it: a report, then a wait for it to leave before the process exits. */
export interface CommandReporter extends ErrorReporter {
  flush(): Promise<void>;
}

/** The owner's Telegram bot and chat, or none while the bot is not set up. */
export type OwnerBot = { readonly telegram: TelegramPort; readonly chatId: string } | undefined;

/** The message the owner reads when a command fails: the command and the error's kind alone. */
export function commandFailedText(command: string, kind: string): string {
  return `🛠️ Команда «${command}» упала (${kind}). Подробиці — у Sentry і в логах Railway.`;
}

/**
 * Tells of a Cron command's failed run: a report to Sentry, tagged with the
 * command and scrubbed as a 500's is, then a message to the owner's Telegram
 * chat straight over the bot, so a database out of reach does not keep it
 * back. The message names the command and the error's kind, never its text,
 * which may quote a value. Nothing here throws: a failure to tell is a warning.
 */
export async function tellCommandFailed(
  command: string,
  error: unknown,
  {
    reporter,
    bot,
    logger,
  }: {
    reporter: CommandReporter;
    /** The owner's bot, or `told` when the owner was told of this failure already. */
    bot: OwnerBot | 'told';
    logger: { warn: (details: object, message: string) => void };
  },
): Promise<void> {
  const report = reportOf(error, command);
  try {
    reporter.report(report);
    await reporter.flush();
  } catch (reportError) {
    logger.warn({ err: reportError }, `${command}: the failure did not reach Sentry`);
  }
  if (bot === 'told') return;
  if (bot === undefined) {
    logger.warn({ command }, `${command}: the Telegram bot is not set up`);
    return;
  }
  try {
    const result = await bot.telegram.sendMessage(
      bot.chatId,
      commandFailedText(command, report.name),
    );
    if (result !== 'sent') logger.warn({ result }, `${command}: the failure message did not leave`);
  } catch (sendError) {
    logger.warn({ err: sendError }, `${command}: the failure message did not leave`);
  }
}

/**
 * How a command of the environment `config` tells its failed run: Sentry of
 * `SENTRY_DSN` under the Deployment's environment, loaded only on a failure,
 * and the owner's bot, unless the owner was told already (`ownerTold`), as
 * the Cron's `runTold` does of a failed alert run.
 */
export function commandFailureOf(
  config: CommandFailureConfig,
  logger: { warn: (details: object, message: string) => void },
): (command: string, error: unknown, options?: { ownerTold?: boolean }) => Promise<void> {
  return async (command, error, { ownerTold = false } = {}) => {
    const reporter = await createSentryReporter(config.SENTRY_DSN, config.DEPLOYMENT, {
      // A command sends its failure, never request timings.
      tracesSampleRate: 0,
    });
    const bot = ownerTold ? 'told' : ownerBotOf(config);
    await tellCommandFailed(command, error, { reporter, bot, logger });
  };
}
