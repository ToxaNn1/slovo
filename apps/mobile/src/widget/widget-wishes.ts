import { parseWidgetWishes, type WidgetWish } from '@slovo/contracts';

import { logWarning } from '../diagnostics/log';
import type { SharedContainer } from './widget-snapshot';

/** The file in the App Group the widget appends its Widget Wishes to (ADR 0241). */
export const WIDGET_WISHES_FILE = 'widget-wishes.json';

/**
 * Where the app moves the wishes file before it applies it, so a wish the
 * widget appends meanwhile lands in a new `WIDGET_WISHES_FILE`. Left behind
 * by a run that stopped before it was deleted, it is applied again first:
 * applying is idempotent.
 */
export const TAKEN_WIDGET_WISHES_FILE = 'widget-wishes.taken.json';

/** What of the Core's widget the handover reaches. */
interface WishedWidget {
  applyWishes(wishes: readonly WidgetWish[]): Promise<void>;
}

/**
 * Takes the Widget Wishes over from the App Group, each time it is asked
 * (at opening and on each return to the foreground): first a taken file
 * left from before, then the wishes file, moved over the taken one, read,
 * applied and deleted. Answers every wish applied, so the caller writes the
 * Widget Snapshot again and counts them. A file is deleted only after its
 * wishes were applied, so none is lost; a failure is logged and leaves the
 * rest for the next time, and the handover never throws. Runs go one after
 * the other. Without `container` (no native modules) it takes nothing.
 */
export function createWidgetWishesHandover(
  container: SharedContainer | undefined,
): (widget: WishedWidget) => Promise<readonly WidgetWish[]> {
  if (container === undefined) return () => Promise.resolve([]);
  const shared: SharedContainer = container;
  let running: Promise<unknown> = Promise.resolve();

  /** Applies the taken file, if there is one, and deletes it; adds its wishes to `applied`. */
  async function applyTaken(widget: WishedWidget, applied: WidgetWish[]): Promise<void> {
    const text = await shared.read(TAKEN_WIDGET_WISHES_FILE);
    if (text === undefined) return;
    const wishes = parseWidgetWishes(text);
    if (wishes.length > 0) await widget.applyWishes(wishes);
    applied.push(...wishes);
    await shared.remove(TAKEN_WIDGET_WISHES_FILE);
  }

  async function takeOnce(widget: WishedWidget): Promise<readonly WidgetWish[]> {
    const applied: WidgetWish[] = [];
    try {
      await applyTaken(widget, applied);
      if ((await shared.read(WIDGET_WISHES_FILE)) === undefined) return applied;
      await shared.replace(WIDGET_WISHES_FILE, TAKEN_WIDGET_WISHES_FILE);
      await applyTaken(widget, applied);
    } catch (error) {
      logWarning('Could not take the Widget Wishes over; the next time tries again', error);
    }
    return applied;
  }

  return (widget) => {
    const run = running.then(() => takeOnce(widget));
    running = run;
    return run;
  };
}
