import { ANALYTICS_EVENT as E, ANALYTICS_PROPERTY as P } from '@slovo/contracts';
import type { AnalyticsScreens, ScreenTaps } from '@slovo/contracts/admin-api';

import type { AnalyticsRow } from '../../ports';
import { figure, type Tab, type TabFigures } from './figure';
import { mostFirstOf, sumOf } from './rows';

/** How many screens and features the Аналітика names. */
const TOP_SCREENS = 15;

/** How many screens the taps name, and how many controls of each. */
const TOP_TAPPED_SCREENS = 10;
const TOP_CONTROLS = 5;

/** How many screen and control pairs the taps read from PostHog. */
const TAP_ROWS = 500;

/** The rows the most first, at most {@link TOP_SCREENS}. */
const mostFirst = (rows: readonly AnalyticsRow[]) => mostFirstOf(rows).slice(0, TOP_SCREENS);

/**
 * The taps of each screen from the rows of screen and control pairs: the
 * screens with the most taps first, each with its most tapped controls. A row
 * whose key holds no control is no tap and is dropped.
 */
function tapsOf(rows: readonly AnalyticsRow[]): ScreenTaps[] {
  const screens = new Map<string, AnalyticsRow[]>();
  for (const { key, count } of rows) {
    const space = key.indexOf(' ');
    if (space <= 0 || space === key.length - 1) continue;
    const screen = key.slice(0, space);
    const controls = screens.get(screen) ?? [];
    controls.push({ key: key.slice(space + 1), count });
    screens.set(screen, controls);
  }
  return [...screens]
    .map(([screen, controls]) => ({
      screen,
      count: sumOf(controls),
      controls: [...controls]
        .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
        .slice(0, TOP_CONTROLS),
    }))
    .sort((a, b) => b.count - a.count || a.screen.localeCompare(b.screen))
    .slice(0, TOP_TAPPED_SCREENS);
}

/** «Екрани». */
export const SCREENS: TabFigures<Tab<AnalyticsScreens>> = {
  screens: figure(
    {
      figure: 'screens',
      kind: 'mostFrequent',
      event: E.screenViewed,
      by: P.screen,
      limit: TOP_SCREENS,
    },
    mostFirst,
  ),
  features: figure(
    {
      figure: 'features',
      kind: 'mostFrequent',
      event: E.featureUsed,
      by: P.feature,
      limit: TOP_SCREENS,
    },
    mostFirst,
  ),
  // The screen's route and the control's id: neither holds a space.
  taps: figure(
    {
      figure: 'taps',
      kind: 'mostFrequent',
      event: E.controlTapped,
      by: { joined: [P.screen, P.control] },
      limit: TAP_ROWS,
    },
    tapsOf,
  ),
};
