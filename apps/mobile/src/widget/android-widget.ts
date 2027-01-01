import type { WidgetDevice } from './widget-snapshot';

/** The app's Android-only module `modules/widget`: the widget's private folder and its redraw. */
export interface AndroidWidgetModule {
  readonly write: (name: string, text: string) => Promise<void>;
  readonly replace: (from: string, to: string) => Promise<void>;
  /** The text of the named file, or null when there is no such file. */
  readonly read: (name: string) => Promise<string | null>;
  readonly remove: (name: string) => Promise<void>;
  readonly reload: () => void;
}

/** Android's side of the widget, on the native module. */
export function createAndroidWidget(module: AndroidWidgetModule): WidgetDevice {
  return {
    container: {
      write: (name, text) => module.write(name, text),
      replace: (from, to) => module.replace(from, to),
      read: async (name) => (await module.read(name)) ?? undefined,
      remove: (name) => module.remove(name),
    },
    reloadTimelines: () => {
      module.reload();
    },
  };
}
