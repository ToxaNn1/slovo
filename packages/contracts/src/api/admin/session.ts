/**
 * The custom header every admin write carries (a CSRF guard, ADR 0088): a
 * page of another site cannot set it on a request that sends the cookie.
 */
export const ADMIN_WRITE_HEADER = 'x-slovo-admin';

/** The cookie of an admin session: `HttpOnly`, `Secure`, `SameSite=Strict`, under the admin API's path. */
export const ADMIN_SESSION_COOKIE = 'slovo_admin_session';
