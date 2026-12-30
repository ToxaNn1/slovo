import type { Composition } from '@slovo/core';

import { editionStrings } from '../edition/edition';
import { deviceWidget, deviceWidgetLinkKey } from './device-widget';
import { createWidgetSnapshotWriter } from './widget-snapshot';
import { createWidgetWishesHandover } from './widget-wishes';

/** The Widget Snapshot's writer of the device; the widget writes a Synonym Row's and a Tip's text in the Edition's words. */
const writeSnapshot = createWidgetSnapshotWriter(deviceWidget, deviceWidgetLinkKey);

/**
 * Writes the Widget Snapshot of `widget` for the device's widget: the
 * lifecycle asks at the launch and each time the app goes to the background,
 * and the composition after a read again that changed it (ADR 0237).
 */
export function writeDeviceWidgetSnapshot(widget: Composition['widget']): void {
  writeSnapshot(() => widget.snapshot(editionStrings.notificationBody));
}

/**
 * Takes the device widget's Widget Wishes over from the App Group and
 * answers those applied (`createWidgetWishesHandover`); none without the
 * native modules.
 */
export const takeDeviceWidgetWishes = createWidgetWishesHandover(deviceWidget?.container);
