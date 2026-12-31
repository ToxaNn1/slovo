import { z } from 'zod';

import { EditionIdSchema } from '../../edition';

/** An Edition the admin's global Edition filter offers. */
export const AdminEditionSchema = z.object({
  id: EditionIdSchema,
  /** The Edition's `displayName` from its config. */
  displayName: z.string().min(1),
});

export type AdminEdition = z.infer<typeof AdminEditionSchema>;

/** The periods of the admin's global period filter, shortest first. */
export const ADMIN_PERIODS = ['1d', '7d', '30d', '90d'] as const;

export const AdminPeriodSchema = z.enum(ADMIN_PERIODS);

export type AdminPeriod = z.infer<typeof AdminPeriodSchema>;

/** How many days each period covers. */
export const PERIOD_DAYS: Readonly<Record<AdminPeriod, number>> = {
  '1d': 1,
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

/** A count on one Kyiv day `YYYY-MM-DD`, as the charts of the admin draw them. */
export const DayCountSchema = z.object({
  date: z.iso.date(),
  count: z.number().int().nonnegative(),
});
