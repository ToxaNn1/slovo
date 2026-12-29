import { z } from 'zod';

/**
 * An item in the queue and the Session the reader wrote it in: the tag of
 * that Session, or `null` when the reader was signed out. It goes out with
 * that Session alone: one written signed out goes out with none, even after a
 * sign-in, and one written signed in is dropped unsent once that Session is
 * no longer the device's, by a sign-out, the Account's deletion or another
 * sign-in. A tag, never the token, which the Keychain alone keeps.
 */
export interface Queued<Item> {
  readonly item: Item;
  readonly session: string | null;
}

/**
 * The schema of a queued item. An app before this one kept the item bare,
 * with no Session: it parses as written signed out.
 */
export function queuedSchemaOf<Item>(item: z.ZodType<Item>): z.ZodType<Queued<Item>> {
  return z.union([
    z.object({ item, session: z.string().nullable() }),
    item.transform((bare): Queued<Item> => ({ item: bare, session: null })),
  ]);
}
