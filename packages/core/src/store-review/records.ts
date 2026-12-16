import { declareRecord, InstantSchema } from '../user-state/user-state-record';

/** The records of the App Store rating request. */
export const storeReviewRecords = {
  /**
   * The instant the app last showed the system request for a rating, so it
   * asks at most once in `STORE_REVIEW_PAUSE_DAYS`. It stays on the device:
   * the system keeps its own limits per device. A new key, so no migration.
   */
  storeReviewAskedAt: declareRecord('storeReview.askedAt', InstantSchema, { sync: 'device-only' }),
};
