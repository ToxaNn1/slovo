import { ALERT_THRESHOLD_KEYS, type AlertThresholdKey } from '@slovo/contracts/admin-api';
import { ALERT_THRESHOLD_DEFAULTS } from '@slovo/server-core';
import type { AlertSettings, AlertStore } from '@slovo/server-core';

import { alertText } from '../alerts/owner-chat';
import { adminImplementer, writeOf } from './admin-procedures-parts';

/** How many of the newest alerts Огляд lists. */
const LATEST_ALERTS = 20;

const thresholdView = (key: AlertThresholdKey, value: number) => ({
  key,
  value,
  default: ALERT_THRESHOLD_DEFAULTS[key],
});

/** The owner's alerts: their thresholds and the newest alerts Огляд lists. */
export function alertsProcedures({
  alertSettings,
  alertStore,
}: {
  readonly alertSettings: AlertSettings;
  readonly alertStore: AlertStore;
}) {
  const os = adminImplementer();
  return {
    alertThresholds: os.alertThresholds.handler(async () => {
      const values = await alertSettings.thresholds();
      return { thresholds: ALERT_THRESHOLD_KEYS.map((key) => thresholdView(key, values[key])) };
    }),

    setAlertThreshold: os.setAlertThreshold.handler(async ({ context, input }) => {
      const write = writeOf(context.caller, input.reason);
      await alertSettings.set(input.key, input.value, write);
      return { threshold: thresholdView(input.key, input.value) };
    }),

    latestAlerts: os.latestAlerts.handler(async () => {
      const kept = await alertStore.latest(LATEST_ALERTS);
      return {
        alerts: kept.map(({ id, at, alert, sentAt }) => ({
          id,
          at: at.toISOString(),
          kind: alert.kind,
          text: alertText(alert),
          sentAt: sentAt?.toISOString() ?? null,
        })),
      };
    }),
  };
}
