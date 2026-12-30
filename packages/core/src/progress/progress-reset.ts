import { todayKey } from '../local-date';
import type { Clock } from '../ports';
import type { Edition } from '../edition/edition';
import type { XpRecord } from './records';
import type { XpLogRecords } from './xp-log-records';
import type { XpLogWrites } from './xp-log-writes';

/**
 * The Progress reset: writes a reset marker and the Daily Goal in force
 * after it, so every progress value counts from zero and the goal stays.
 * Nothing with the `progressReset` switch off.
 */
export function progressReset({
  edition,
  goalOn,
  clock,
  log,
  writes,
}: {
  edition: Pick<Edition, 'isFeatureEnabled'>;
  /** Whether the Daily Goal's Feature Switch is on. */
  goalOn: boolean;
  clock: Clock;
  log: Pick<XpLogRecords, 'folded' | 'newId'>;
  writes: Pick<XpLogWrites, 'write'>;
}): () => Promise<void> {
  return async function reset(): Promise<void> {
    // Off while `xpLog` is (DEPENDS_ON).
    if (!edition.isFeatureEnabled('progressReset')) return;
    const at = clock.now();
    const date = todayKey(clock);
    const added = new Map<string, XpRecord>([
      [log.newId(at), { kind: 'reset', date, at: at.toISOString() }],
    ]);
    const inForce = log.folded.wordGoals.findLast((record) => record.date <= date);
    if (goalOn && inForce !== undefined)
      added.set(log.newId(at), {
        kind: 'word-goal',
        date,
        at: at.toISOString(),
        goal: inForce.goal,
      });
    const weekly = log.folded.weekGoalOf(date);
    if (goalOn && weekly !== undefined)
      added.set(log.newId(at), { kind: 'week-goal', date, at: at.toISOString(), goal: weekly });
    await writes.write(added, 'progress-reset');
  };
}
