import { describe, expect, it } from 'vitest';

import type { ErrorReport } from '../error-reporter';
import { tellCommandFailed } from './command-failure';
import type { TelegramResult } from './telegram-bot';

/** The owner's bot and Sentry as a command sees them, keeping what they were given. */
function ports(answer: TelegramResult | 'throws' = 'sent') {
  const reports: ErrorReport[] = [];
  const messages: { chatId: string; text: string }[] = [];
  let flushed = 0;
  return {
    reports,
    messages,
    flushed: () => flushed,
    reporter: {
      report(report: ErrorReport) {
        reports.push(report);
      },
      flush() {
        flushed += 1;
        return Promise.resolve();
      },
    },
    bot: {
      chatId: '42',
      telegram: {
        sendMessage(chatId: string, text: string) {
          if (answer === 'throws') return Promise.reject(new Error('Telegram is down'));
          messages.push({ chatId, text });
          return Promise.resolve(answer);
        },
      },
    },
  };
}

const quiet = { warn: () => undefined };

describe('tellCommandFailed', () => {
  it('reports the failure to Sentry, tagged with the command, and waits for it to leave', async () => {
    const owner = ports();

    await tellCommandFailed('quote-check', new TypeError('fetch failed'), {
      ...owner,
      logger: quiet,
    });

    expect(owner.reports).toEqual([
      expect.objectContaining({
        name: 'TypeError',
        message: 'fetch failed',
        requestId: 'quote-check',
      }),
    ]);
    expect(owner.flushed()).toBe(1);
  });

  it("tells the owner's Telegram chat which command failed, with no message that could quote data", async () => {
    const owner = ports();

    await tellCommandFailed('recordings', new Error('row anna@mail.com is broken'), {
      ...owner,
      logger: quiet,
    });

    expect(owner.messages).toHaveLength(1);
    expect(owner.messages[0]?.chatId).toBe('42');
    expect(owner.messages[0]?.text).toContain('recordings');
    expect(owner.messages[0]?.text).not.toContain('anna@mail.com');
  });

  it('still reports to Sentry with no bot set up, and never throws when Telegram fails', async () => {
    const unset = ports();
    await tellCommandFailed('cron', new Error('boom'), {
      reporter: unset.reporter,
      bot: undefined,
      logger: quiet,
    });
    expect(unset.reports).toHaveLength(1);

    const down = ports('throws');
    await expect(
      tellCommandFailed('cron', new Error('boom'), { ...down, logger: quiet }),
    ).resolves.toBeUndefined();
    expect(down.reports).toHaveLength(1);
  });

  it('sends no second message when the owner was told already, and still reports to Sentry', async () => {
    const owner = ports();

    await tellCommandFailed('cron', new Error('boom'), {
      reporter: owner.reporter,
      bot: 'told',
      logger: quiet,
    });

    expect(owner.reports).toHaveLength(1);
    expect(owner.messages).toEqual([]);
  });
});
