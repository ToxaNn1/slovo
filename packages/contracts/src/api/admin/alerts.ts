import { z } from 'zod';

/** The alert thresholds the owner sets in Безпека (Round 14, 5A). */
export const ALERT_THRESHOLD_KEYS = [
  'crashFree',
  'issueEvents',
  'apiErrors',
  'batchRecords',
  'activityDrop',
] as const;

export const AlertThresholdKeySchema = z.enum(ALERT_THRESHOLD_KEYS);

export type AlertThresholdKey = z.infer<typeof AlertThresholdKeySchema>;

/** One alert threshold: its value and the default it falls back to. */
export const AlertThresholdSchema = z.object({
  key: AlertThresholdKeySchema,
  value: z.number(),
  default: z.number(),
});

/** An alert the owner was told of, or is still to be told of while `sentAt` is null. */
export const SentAlertSchema = z.object({
  id: z.number().int(),
  at: z.iso.datetime(),
  kind: z.string(),
  /** The message the owner reads in Telegram. */
  text: z.string(),
  sentAt: z.iso.datetime().nullable(),
});
