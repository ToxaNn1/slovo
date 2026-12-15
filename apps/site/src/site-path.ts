/**
 * A path on the site from its root, so a link works from the landing and from
 * a Word page alike: `uk/privacy` → `/uk/privacy`.
 */
export function sitePath(path = ''): string {
  return `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${path}`;
}

/** SLOVO's App Store page; Apple sends each visitor to their own country's store. */
export const APP_STORE_URL = 'https://apps.apple.com/app/id6839821318';
