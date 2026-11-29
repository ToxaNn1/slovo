import { StoppedAnswer, type TokenUsage } from '../studio-ports';

/** The model the studio writes Scenarios with. */
export const STUDIO_MODEL = 'claude-opus-5-5';

/** Its price in dollars per million tokens; a 5-minute cache write costs 1.25× input. */
const PRICE_PER_MILLION = {
  input: 4,
  output: 20,
  cacheRead: 0.2,
  cacheWrite: 5,
} as const satisfies Record<keyof TokenUsage, number>;

/** What a model call cost, in dollars. */
export function costUsd(usage: TokenUsage): number {
  return (
    (usage.input * PRICE_PER_MILLION.input +
      usage.output * PRICE_PER_MILLION.output +
      usage.cacheRead * PRICE_PER_MILLION.cacheRead +
      usage.cacheWrite * PRICE_PER_MILLION.cacheWrite) /
    1_000_000
  );
}

/** Two calls' tokens together: a Generation and its repair retry. */
export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
  };
}

export const NO_USAGE: TokenUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** The tokens a failed call was still paid for: those of an answer the model stopped short. */
export const paidUsage = (cause: unknown): TokenUsage =>
  cause instanceof StoppedAnswer ? cause.usage : NO_USAGE;
