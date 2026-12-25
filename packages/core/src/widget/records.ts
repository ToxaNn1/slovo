import { z } from 'zod';

import { declareRecord, InstantSchema } from '../user-state/user-state-record';

/** The records of the widget. */
export const widgetRecords = {
  /**
   * The Pinned Word: the Entry the reader pinned to the widgets of this
   * device and the instant they did. It stays on the device, whose widgets
   * it is shown on.
   */
  widgetPinned: declareRecord(
    'widget.pinned',
    z.strictObject({ entryId: z.string().min(1), at: InstantSchema }),
    { sync: 'device-only' },
  ),
};
