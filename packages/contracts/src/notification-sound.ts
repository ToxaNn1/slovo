import { z } from 'zod';

/** The containers iOS plays for a local notification's custom sound. */
export type NotificationSoundFormat = 'wav' | 'aiff' | 'caf';

/** The file extension of each format. */
const NOTIFICATION_SOUND_EXTENSIONS: readonly NotificationSoundFormat[] = ['caf', 'wav', 'aiff'];

/**
 * The file name of an Edition's notification sound in its `assets/` folder:
 * a plain name in a format iOS plays for notifications, and a valid Android
 * resource name, which Android bundles it under.
 */
export const NotificationSoundFileSchema = z
  .string()
  .regex(
    /^[a-z][a-z0-9_]*\./,
    'Expected a name of lower-case letters, digits and underscores, starting with a letter, as Android resources are named',
  )
  .regex(
    new RegExp(`^[A-Za-z0-9][A-Za-z0-9._-]*\\.(${NOTIFICATION_SOUND_EXTENSIONS.join('|')})$`),
    `Expected a plain file name ending in ${NOTIFICATION_SOUND_EXTENSIONS.map((extension) => `.${extension}`).join(', ')}`,
  );
