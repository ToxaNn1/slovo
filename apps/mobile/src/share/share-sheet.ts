import type { ShareSheetResult } from './share-card';

/** React Native's `Share`, as the iOS share sheet uses it. */
export interface IosShare {
  readonly sharedAction: string;
  share(content: { url: string; title?: string }): Promise<{ action: string }>;
}

/**
 * The app's Android-only chooser module (`modules/share-chooser`): opens the
 * system chooser with one file and settles once the chooser closes.
 */
export interface AndroidShareChooser {
  open(contentUri: string, mimeType: string, title: string | null): Promise<void>;
}

/**
 * What the device share needs from this platform. iOS takes a file URL in
 * React Native's share sheet; Android ignores a URL there, so it hands the
 * file to its chooser as a content URI the receiving app may read.
 */
export type ShareSheetDevice =
  | { readonly platform: 'ios'; readonly share: IosShare }
  | {
      readonly platform: 'android';
      readonly chooser: AndroidShareChooser;
      /** The content URI of a cache file, from its `file://` URL. */
      readonly contentUriOf: (url: string) => string;
    };

/** Hands a cached file to the system share window, titled `title` where one is given. */
export type OpenShareSheet = (url: string, title?: string) => Promise<ShareSheetResult>;

const mimeTypes: Readonly<Record<string, string>> = {
  png: 'image/png',
  json: 'application/json',
};

/** The MIME type of a shared file, by its extension. */
const mimeTypeOf = (url: string) =>
  mimeTypes[url.slice(url.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';

/**
 * The device share of this platform. Android never says whether the reader
 * sent the file, so it answers `shared` once the chooser closes: a cancelled
 * chooser counts as a share, and the caller deletes the file only after the
 * receiving app had its chance to read it.
 */
export function createShareSheet(device: ShareSheetDevice): OpenShareSheet {
  if (device.platform === 'ios') {
    const { share } = device;
    return async (url, title) => {
      const { action } = await share.share(title === undefined ? { url } : { url, title });
      return action === share.sharedAction ? 'shared' : 'cancelled';
    };
  }
  const { chooser, contentUriOf } = device;
  return async (url, title) => {
    await chooser.open(contentUriOf(url), mimeTypeOf(url), title ?? null);
    return 'shared';
  };
}
