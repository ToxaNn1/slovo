import { describe, expect, it } from 'vitest';

import type { AnySchema } from '@orpc/contract';

import { nearLimit, servicesContract } from './services';

/** Whether the procedure's input schema takes the value. */
async function takes(
  procedure: { '~orpc': { inputSchema?: AnySchema } },
  value: unknown,
): Promise<boolean> {
  const result = await procedure['~orpc'].inputSchema?.['~standard'].validate(value);
  return result !== undefined && result.issues === undefined;
}

describe('a limit near its end', () => {
  it('is one used to 90 per cent or more', () => {
    expect(nearLimit({ used: 89, limit: 100 })).toBe(false);
    expect(nearLimit({ used: 90, limit: 100 })).toBe(true);
    expect(nearLimit({ used: 120, limit: 100 })).toBe(true);
  });
});

describe('a change of an entry of a Service', () => {
  const change = { id: '0b8a3c8e-4f1d-4c5e-9a7b-2d6f1e3c4b5a', reason: 'Новий пароль' };

  it('names its label, its note or its value, one at least', async () => {
    const { editEntry } = servicesContract;

    expect(await takes(editEntry, { ...change, label: 'Вхід' })).toBe(true);
    expect(await takes(editEntry, { ...change, note: null })).toBe(true);
    expect(await takes(editEntry, { ...change, value: 'секрет' })).toBe(true);
    expect(await takes(editEntry, change)).toBe(false);
  });
});
