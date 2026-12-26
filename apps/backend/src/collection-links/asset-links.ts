import type { AppConfig } from '@slovo/contracts';

/** Where Android looks for the file on the app's domain. */
export const ASSET_LINKS_PATH = '/.well-known/assetlinks.json';

/**
 * The Digital Asset Links file: it lets the one app on Android, whose package
 * is the AppConfig's bundle id (ADR 0239), open the verified links of its
 * domain, the Collection Links its intent filter claims, under each
 * certificate it is signed with. With no certificate there is no app to
 * name, so there is no file.
 */
export function assetLinks({ bundleId }: AppConfig, fingerprints: readonly string[]) {
  if (fingerprints.length === 0) return undefined;
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: bundleId,
        sha256_cert_fingerprints: [...new Set(fingerprints)],
      },
    },
  ];
}
