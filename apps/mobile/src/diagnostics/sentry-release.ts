import type { Platform } from '@slovo/contracts';

/** What the native binary says of itself: its package, version and build number. */
export interface NativeBuild {
  /** The bundle id on iOS, the application id on Android: `app.slovo.uk` on both. */
  readonly applicationId: string;
  /** The binary's own version, `1.0.1`; an update never changes it. */
  readonly version: string;
  /** The build number on iOS, the version code on Android. */
  readonly build: string;
}

/** The release and dist a crash report and the uploads of its build are matched by. */
export interface SentryRelease {
  readonly release: string;
  readonly dist: string;
}

/**
 * The Sentry release of a build, the one place it is named. iOS keeps the
 * name Sentry's SDK and Xcode upload give it, `app.slovo.uk@1.0.1+45`, so the
 * App Store releases go on as before; Android, whose application id is the
 * same, gets its own package, `app.slovo.uk.android@1.0.1+45`, so a crash of
 * each platform lands in a release of its own. The dist is the build number.
 * It is built from the binary, never from the update, so a crash in an
 * update stays in the release of the build it runs on.
 */
export function sentryRelease(platform: Platform, build: NativeBuild): SentryRelease {
  const name = platform === 'android' ? `${build.applicationId}.android` : build.applicationId;
  return { release: `${name}@${build.version}+${build.build}`, dist: build.build };
}
