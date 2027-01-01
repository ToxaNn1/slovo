import { ANALYTICS_EVENT as E, ANALYTICS_PROPERTY as P } from '@slovo/contracts';
import type { AnalyticsAudience } from '@slovo/contracts/admin-api';

import type { AnalyticsRow } from '../../ports';
import { eventsBy, figure, type Tab, type TabFigures } from './figure';
import { byCount } from './rows';

type NotificationPermission = NonNullable<AnalyticsAudience['notificationPermission']>;

/** The readers by their last answer (`true`, `false`), as who allowed of who answered. */
function notificationPermissionOf(rows: readonly AnalyticsRow[]): NotificationPermission | null {
  const of = (answer: string) => rows.find(({ key }) => key === answer)?.count ?? 0;
  const allowed = of('true');
  const answered = allowed + of('false');
  return answered === 0 ? null : { allowed, answered };
}

/** «Аудиторія», but the countries, which the backend estimates from the time zones. */
export const AUDIENCE: TabFigures<Omit<Tab<AnalyticsAudience>, 'countries'>> = {
  devices: figure({ figure: 'devices', kind: 'peopleBy', by: '$os' }, (rows) => [...rows]),
  appVersions: figure({ figure: 'appVersions', kind: 'peopleBy', by: '$app_version' }, (rows) => [
    ...rows,
  ]),
  languages: figure(
    { figure: 'languages', kind: 'personsBy', by: '$locale', among: { with: '$locale' } },
    byCount,
  ),
  timeZones: figure(
    { figure: 'timeZones', kind: 'personsBy', by: '$timezone', among: { with: '$timezone' } },
    byCount,
  ),
  osVersions: figure(
    {
      figure: 'osVersions',
      kind: 'personsBy',
      by: { joined: ['$os_name', '$os_version'] },
      among: { with: '$os_version' },
    },
    byCount,
  ),
  screenSizes: figure({ kind: 'screenSizes' }, byCount),
  signIns: figure(
    { figure: 'signIns', kind: 'personsBy', by: P.method, among: { event: E.signedIn } },
    byCount,
  ),
  notificationPermission: figure({ kind: 'notificationPermission' }, notificationPermissionOf),
  notificationsOpened: figure(
    eventsBy('notificationsOpened', E.notificationOpened, P.kind),
    byCount,
  ),
};
