import { z } from 'zod';

import { declareRecord, declareRecords, LocalDateKeySchema } from '../user-state/user-state-record';
import { FEED_NOTICES, RETIRED_NOTICE, withoutRetired } from '../feed-notice';

/** A card's Entry and the local date it was on screen. */
const EntryOnDateSchema = z.object({ entryId: z.string(), date: LocalDateKeySchema });

/** The records of the Feed. The Cycle and the Word of the Day keep the `feed.` keys from 0.2, when the Feed held them. */
export const feedRecords = {
  /** That the Feed's retired swipe hint was shown on this device; kept so the key stays known, read by nothing. */
  swipeHintShown: declareRecord('feed.swipeHintShown', z.literal(true), { sync: 'device-only' }),
  /**
   * That the Feed's gestures hint sheet, which shows the swipe marks, was
   * shown on this device. A new key, so a reader who saw the swipe hint sees
   * the sheet once too.
   */
  gesturesHintShown: declareRecord('feed.gesturesHintShown', z.literal(true), {
    sync: 'device-only',
  }),
  /**
   * How many times a Word Chip was opened on this device, up to 3, when the
   * Chip hop turns rare; it counts no further (ADR 0246).
   */
  wordChipsOpened: declareRecord('feed.wordChipsOpened', z.number().int().min(0).max(3), {
    sync: 'device-only',
  }),
  /**
   * The Feed Notices the reader swiped past on this device and the local
   * date they are closed for; on another date none is closed.
   */
  feedNoticesClosed: declareRecord(
    'feed.noticesClosed',
    z.object({
      date: LocalDateKeySchema,
      notices: z.array(z.enum([...FEED_NOTICES, RETIRED_NOTICE])).transform(withoutRetired),
    }),
    { sync: 'device-only' },
  ),
  /**
   * The level milestones whose Feed Notice the reader swiped past on this
   * device: each comes from the day its Level is reached until then, once
   * (ADR 0066). It stays on the device like the other closed Feed Notices.
   */
  levelMilestonesClosed: declareRecord(
    'feed.levelMilestonesClosed',
    z.array(z.number().int().positive()),
    { sync: 'device-only' },
  ),
  /**
   * The local dates the save-progress Feed Notice came on, at most two: it
   * comes on no third day (ADR 0066). It stays on the device, which has no
   * Account to sync it while the Notice comes.
   */
  saveProgressOffered: declareRecord(
    'feed.saveProgressOffered',
    z.array(LocalDateKeySchema).max(2),
    {
      sync: 'device-only',
    },
  ),
  /**
   * The Community Word the backend answered on the local date `date`, kept so
   * the week is read once a day; `null`, none. It stays on the
   * device; a new key needs no migration.
   */
  communityWord: declareRecord(
    'feed.communityWord',
    z.object({
      date: LocalDateKeySchema,
      communityWord: z.object({ entryId: z.string(), adds: z.number() }).nullable(),
    }),
    { sync: 'device-only' },
  ),
  /**
   * The card the reader was on last on this device, and the local date they
   * were on it, with the Entries of the Feed's cards before it then, oldest
   * first, so the Feed reopens the same day with the same cards before it;
   * the ones from `cycleFrom` on were of the current Cycle, the ones before
   * it of an earlier one. A record kept before the list has none.
   */
  feedPosition: declareRecord(
    'feed.position',
    EntryOnDateSchema.extend({
      before: z.array(z.string()).optional(),
      cycleFrom: z.number().int().nonnegative().optional(),
    }),
    { sync: 'device-only' },
  ),
  /**
   * The current Cycle: its number and the seed of its shuffle. Sync keeps the
   * further of two devices' Cycles, so the first Cycle a new install opens
   * never replaces the Account's; of the same Cycle, the Account's seed.
   */
  cycle: declareRecord(
    'feed.cycle',
    z.object({ id: z.number().int().positive(), seed: z.number().int().nonnegative() }),
    { sync: 'highest', height: ({ id }) => id },
  ),
  /**
   * The Entries Seen, one record per Entry, by Entry id: the id of the Cycle
   * it was Seen in. Only the current Cycle's count, so a mark another device
   * kept in an older Cycle never carries into this one. Sync keeps the mark
   * of the further Cycle, so one a new install wrote in its first Cycle never
   * replaces the Account's.
   */
  seen: declareRecords('feed.seen.', z.number().int().positive(), {
    sync: 'highest',
    height: (cycleId) => cycleId,
  }),
  /**
   * The Word of the Day pinned for its local date, the date, the Word of the
   * Day of the date before it, so a Word chosen in its stead is not the day
   * before's (none in a record kept before it was there), and the Word that
   * stands in for the pinned one while it is not eligible, such as Hidden,
   * if one was chosen. It stays on the device: it is the Word of the morning
   * notification this device's own plan Reserves.
   */
  wordOfTheDay: declareRecord(
    'feed.wordOfTheDay',
    EntryOnDateSchema.extend({ dayBefore: z.string().optional(), standIn: z.string().optional() }),
    { sync: 'device-only' },
  ),
};
