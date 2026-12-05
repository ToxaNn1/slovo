import { declareRecord, LocalDateKeySchema } from '../user-state/user-state-record';

/** The records of Analytics. */
export const analyticsRecords = {
  /**
   * The Monday of the ISO week the weekly snapshot was last sent for, as a
   * local date key; it stays on the device, so each device sends its own.
   */
  weeklySnapshotWeek: declareRecord('analytics.weeklySnapshotWeek', LocalDateKeySchema, {
    sync: 'device-only',
  }),
};
