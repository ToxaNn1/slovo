/** The app icon module (`modules/app-icon`): iOS's alternate icon name, nil for the default icon. */
export interface AppIconNativeModule {
  current(): Promise<string | null>;
  choose(name: string | null): Promise<void>;
}

/** The AppConfig's list of the app icons: the default one's id and every icon's id. */
export interface AppIconList {
  readonly default: string;
  readonly icons: readonly { readonly id: string }[];
}

/** The icon on this device's home screen, which iOS keeps; nothing syncs it. */
export interface AppIcons {
  /** The id of the icon on the home screen now. */
  current(): Promise<string>;
  /** Puts the icon on the home screen; false when iOS refuses it. */
  choose(id: string): Promise<boolean>;
  /** Calls `listener` with the id of each icon put on the home screen, until the returned function is called. */
  onChosen(listener: (id: string) => void): () => void;
}

/** The asset catalog's name of an alternate icon, as the prebuild writes it (plugins/app-icons.ts). */
const assetName = (id: string) => `AppIcon-${id}`;

/**
 * The app icons through the native module, or undefined where the binary has
 * none (Android, an older build). The default icon is iOS's nil, and a name
 * this build no longer has reads as the default one.
 */
export function createAppIcons(
  native: AppIconNativeModule | undefined,
  list: AppIconList,
): AppIcons | undefined {
  if (native === undefined) return undefined;
  const listeners = new Set<(id: string) => void>();
  return {
    async current() {
      const name = await native.current();
      return list.icons.find(({ id }) => assetName(id) === name)?.id ?? list.default;
    },
    async choose(id) {
      return native.choose(id === list.default ? null : assetName(id)).then(
        () => {
          for (const listener of listeners) listener(id);
          return true;
        },
        () => false,
      );
    },
    onChosen(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
