import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';

import type * as EditionFolders from '@slovo/language-pack/edition';
import type * as UiTokens from '@slovo/ui/tokens';
import type * as Contracts from '@slovo/contracts';
import type * as Core from '@slovo/core';
import type { ConfigContext, ExpoConfig } from 'expo/config';
import type * as ConfigPlugins from 'expo/config-plugins';
import { require as tsxRequire } from 'tsx/cjs/api';

import type * as AppIcons from './plugins/app-icons';
import type * as AppIntents from './plugins/app-intents';
import type * as FontFamily from './plugins/font-family';
import type * as NotificationSound from './plugins/notification-sound';
import type * as SplashBackground from './plugins/splash-background';
import type * as ClockDialogAccent from './plugins/clock-dialog-accent';
import type * as AndroidWidget from './plugins/android-widget';
import type * as LaunchLink from './plugins/launch-link';
import type * as WidgetExtension from './plugins/widget-extension';

type EditionFolder = EditionFolders.EditionFolder;
type AppFolder = EditionFolders.AppFolder;

/** The options of the `expo-splash-screen` config plugin that the config sets. */
interface SplashPluginOptions {
  backgroundColor: string;
  dark: { backgroundColor: string };
}

// Expo evaluates this file with plain Node, which cannot load the TypeScript
// sources of the workspace packages (their relative imports have no file
// extension). tsx loads them, so the Edition is read by the same module, and
// checked by the same schemas, as the Language Pack build and the app.
const { EditionFolderError, listEditions, openAppConfig, openEditionWithoutRecords } = tsxRequire(
  '@slovo/language-pack/edition',
  import.meta.url,
) as typeof EditionFolders;
const { loadDecor } = tsxRequire('@slovo/core', import.meta.url) as typeof Core;
const { UpdateChannelSchema } = tsxRequire('@slovo/contracts', import.meta.url) as typeof Contracts;
const { AndroidConfig, IOSConfig, withAndroidStyles, withDangerousMod, withXcodeProject } =
  tsxRequire('expo/config-plugins', import.meta.url) as typeof ConfigPlugins;
const { alternateIconBuildSettings, alternateIconSets, readAppIcons } = tsxRequire(
  './plugins/app-icons.ts',
  import.meta.url,
) as typeof AppIcons;
const { appIntentTitles, dailyWallpaperIntentTexts, writeAppIntents } = tsxRequire(
  './plugins/app-intents.ts',
  import.meta.url,
) as typeof AppIntents;
const { readFontFamily, readFontWeight } = tsxRequire(
  './plugins/font-family.ts',
  import.meta.url,
) as typeof FontFamily;
const { readNotificationSound } = tsxRequire(
  './plugins/notification-sound.ts',
  import.meta.url,
) as typeof NotificationSound;
const { withSplashBackground } = tsxRequire(
  './plugins/splash-background.ts',
  import.meta.url,
) as typeof SplashBackground;
const { withClockDialogAccent } = tsxRequire(
  './plugins/clock-dialog-accent.ts',
  import.meta.url,
) as typeof ClockDialogAccent;
const { designTokens } = tsxRequire('@slovo/ui/tokens', import.meta.url) as typeof UiTokens;
const { withLaunchLink } = tsxRequire(
  './plugins/launch-link.ts',
  import.meta.url,
) as typeof LaunchLink;
const { writeAndroidWidget } = tsxRequire(
  './plugins/android-widget.ts',
  import.meta.url,
) as typeof AndroidWidget;
const { writeWidgetExtension } = tsxRequire(
  './plugins/widget-extension.ts',
  import.meta.url,
) as typeof WidgetExtension;

/** The Edition's accent in each Theme, for the native controls the app does not draw. */
function editionAccent(edition: EditionFolder): { light: string; dark: string } {
  const { colors } = designTokens(edition.readIfPresent('tokens') ?? {});
  return { light: colors.light.accent, dark: colors.dark.accent };
}

/** The native splash the AppConfig names: a plain colour in each Theme. */
function appSplash(app: AppFolder): SplashPluginOptions {
  const { light, dark } = app.splash();
  return {
    backgroundColor: light.backgroundColor,
    dark: { backgroundColor: dark.backgroundColor },
  };
}

/**
 * The Android side of the one app (ADR 0249): the package is the bundle id,
 * the icon is the AppConfig's adaptive icon, and the permissions are only
 * those the app uses. Notifications may ask for the exact alarm, which the
 * reader allows on the system page the local module `modules/exact-alarm`
 * opens (#2888); Google Play keeps `USE_EXACT_ALARM` for alarm clocks. Each Edition's
 * Collection Links, `https://<domain>/<edition>/c/<id>`, open in the app,
 * verified against the domain's assetlinks.json (ADR 0065). A file the app
 * shares goes to the chooser through the local Android-only module
 * `modules/share-chooser`, which autolinking adds with no config here, as it
 * adds `modules/exact-alarm`.
 */
function androidConfig(
  app: AppFolder,
  projectRoot: string,
  editionIds: readonly string[],
): NonNullable<ExpoConfig['android']> {
  const { foreground, monochrome, backgroundColor } = app.adaptiveIcon();
  return {
    package: app.config.bundleId,
    // The reader's data stays on the phone, as the privacy policy says.
    allowBackup: false,
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: editionIds.map((id) => ({
          scheme: 'https',
          host: app.config.domain,
          pathPrefix: `/${id}/c/`,
        })),
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    adaptiveIcon: {
      foregroundImage: relative(projectRoot, foreground),
      backgroundColor,
      monochromeImage: relative(projectRoot, monochrome),
    },
    // The screen shrinks above the keyboard, so a focused field stays in view.
    softwareKeyboardLayoutMode: 'resize',
    permissions: [
      'android.permission.INTERNET',
      'android.permission.POST_NOTIFICATIONS',
      // Scheduled reminders come back after the phone restarts.
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.VIBRATE',
      // Each notification at its minute, once the reader allows it (#2888).
      'android.permission.SCHEDULE_EXACT_ALARM',
    ],
    blockedPermissions: [
      // expo-file-system and the prebuild template bring these; the app keeps
      // its files in its own folder and draws over no other app.
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.RECORD_AUDIO',
      'android.permission.USE_EXACT_ALARM',
      // expo-secure-store asks for the fingerprint and expo-notifications'
      // ShortcutBadger for the launchers' badges; the app reads no fingerprint,
      // sets no badge and adds no shortcut.
      'android.permission.USE_BIOMETRIC',
      'android.permission.USE_FINGERPRINT',
      'android.permission.READ_APP_BADGE',
      'com.android.launcher.permission.INSTALL_SHORTCUT',
      'com.android.launcher.permission.UNINSTALL_SHORTCUT',
      'com.android.launcher.permission.READ_SETTINGS',
      'com.android.launcher.permission.WRITE_SETTINGS',
      'com.anddoes.launcher.permission.UPDATE_COUNT',
      'com.htc.launcher.permission.READ_SETTINGS',
      'com.htc.launcher.permission.UPDATE_SHORTCUT',
      'com.huawei.android.launcher.permission.CHANGE_BADGE',
      'com.huawei.android.launcher.permission.READ_SETTINGS',
      'com.huawei.android.launcher.permission.WRITE_SETTINGS',
      'com.majeur.launcher.permission.UPDATE_BADGE',
      'com.oppo.launcher.permission.READ_SETTINGS',
      'com.oppo.launcher.permission.WRITE_SETTINGS',
      'com.sec.android.provider.badge.permission.READ',
      'com.sec.android.provider.badge.permission.WRITE',
      'com.sonyericsson.home.permission.BROADCAST_BADGE',
      'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
      'me.everything.badger.permission.BADGE_COUNT_READ',
      'me.everything.badger.permission.BADGE_COUNT_WRITE',
    ],
  };
}

/**
 * The Edition's notification sound, which the expo-notifications plugin bundles
 * so a local notification can name it. The file is checked here, at build time,
 * because iOS falls back to the default sound without a word when the format is
 * wrong or the sound is too long. Without a sound, notifications use the system
 * default.
 */
function editionNotificationSounds(edition: EditionFolder, projectRoot: string): string[] {
  const { notificationSound } = edition.config;
  if (notificationSound === undefined) return [];
  const file = edition.asset(notificationSound);
  if (!existsSync(file)) {
    throw new Error(
      `${edition.path('config')} names no notification sound that exists: expected ${file}`,
    );
  }
  let format: string;
  try {
    ({ format } = readNotificationSound(readFileSync(file)));
  } catch (error) {
    throw new Error(
      `${file} is not a valid notification sound: ${error instanceof Error ? error.message : String(error)}`,
      {
        cause: error,
      },
    );
  }
  if (!notificationSound.endsWith(`.${format}`)) {
    throw new Error(
      `${file} is a ${format.toUpperCase()} file but its name says otherwise; rename it to .${format}`,
    );
  }
  return [relative(projectRoot, file)];
}

/** The app theme's `TextView` style. */
const MEASURED_TEXT_VIEW = 'MeasuredTextView';

/**
 * Lays every text out on Android as React Native measured it. React Native
 * measures a text by its glyphs' advances, then draws it in a `TextView`; on
 * Android 15 and later, for an app that targets SDK 35 or later, a `TextView`
 * breaks its lines by the glyphs' drawn bounds and sets them at the elegant
 * height. A heavy face's last letter reaches past its advance, so a line that
 * measured whole wrapped in the view: a word broke inside itself («Мист /
 * ецтво»), a label lost its end («✓ У», «суржи») and a wrapped title its
 * second line (#2867, #2868, #2869, #2870). The app theme's `TextView` style
 * turns both off, as React Native's own layout has them. It lives here, not in
 * `./plugins`: the fingerprint hashes every module the app config loads, and
 * an Android resource must leave the iOS runtime version as it is.
 */
export function withMeasuredTextView(config: ExpoConfig): ExpoConfig {
  const { assignStylesValue, getAppThemeGroup } = AndroidConfig.Styles;
  return withAndroidStyles(config, (mod) => {
    const parent = { name: MEASURED_TEXT_VIEW, parent: 'android:Widget.Material.TextView' };
    let styles = mod.modResults;
    for (const name of ['android:useBoundsForWidth', 'android:elegantTextHeight']) {
      styles = assignStylesValue(styles, { add: true, parent, name, value: 'false' });
    }
    mod.modResults = assignStylesValue(styles, {
      add: true,
      parent: getAppThemeGroup(),
      name: 'android:textViewStyle',
      value: `@style/${MEASURED_TEXT_VIEW}`,
    });
    return mod;
  });
}

/**
 * Writes what Android's Word widget takes from the Edition into its module's
 * generated resources (`modules/widget`) at prebuild, so its Kotlin code
 * holds no Edition data.
 */
function withAndroidWidget(
  config: ExpoConfig,
  resDir: string,
  edition: AndroidWidget.AndroidWidgetEdition,
): ExpoConfig {
  return withDangerousMod(config, [
    'android',
    (modConfig) => {
      writeAndroidWidget(resDir, edition);
      return Promise.resolve(modConfig);
    },
  ]);
}

/** An Android font family as the `expo-font` config plugin declares it. */
interface AndroidFontFamily {
  fontFamily: string;
  fontDefinitions: { path: string; weight: number }[];
}

/**
 * The Edition's fonts as Android font families. Android finds an embedded
 * font by its file name alone, so a text set in a family and a weight (ADR
 * 0006) would draw in the system font; declared as families, each file is
 * the family it names inside at the weight it names inside, as iOS reads
 * them, and Android picks the face by the text's `fontWeight`.
 */
function androidFontFamilies(edition: EditionFolder, projectRoot: string): AndroidFontFamily[] {
  const families = new Map<string, Map<number, string>>();
  for (const file of edition.fonts()) {
    const bytes = readFileSync(file);
    const family = readFontFamily(bytes);
    const weight = readFontWeight(bytes);
    if (family === undefined || weight === undefined) {
      throw new Error(`${file} has no family name or weight: is it a font?`);
    }
    const faces = families.get(family) ?? new Map<number, string>();
    const taken = faces.get(weight);
    if (taken !== undefined) {
      throw new Error(
        `${taken} and ${file} are both the family ${family} at weight ${String(weight)}, which Android cannot tell apart; remove one of them`,
      );
    }
    families.set(family, faces.set(weight, androidCopy(file)));
  }
  return [...families].map(([family, faces]) => ({
    // eslint-disable-next-line no-restricted-syntax -- the expo-font plugin's option, not a text style
    fontFamily: family,
    fontDefinitions: [...faces]
      .toSorted(([a], [b]) => a - b)
      .map(([weight, file]) => ({ path: relative(projectRoot, file), weight })),
  }));
}

/** Every font of the Edition as Android draws it, by the family and the weight it names inside. */
const androidFonts = (edition: EditionFolder): AndroidWidget.AndroidFont[] =>
  androidFontFamilies(edition, '/').flatMap((family) =>
    family.fontDefinitions.map(({ path, weight }) => ({
      family: family.fontFamily,
      weight,
      file: join('/', path),
    })),
  );

/**
 * The font Android draws for an Edition font: its copy in the fonts' `android`
 * folder where the Edition brings one, or the font itself. Android shapes a
 * Stress mark by the font's anchors alone, so a font without one for a vowel
 * draws the mark after it (#2861) where iOS sets it over; the copy adds the
 * anchors, and iOS keeps the font as it is.
 */
function androidCopy(font: string): string {
  const copy = join(dirname(font), 'android', basename(font));
  return existsSync(copy) ? copy : font;
}

/**
 * The family of the Word of the Day font the Edition names, which the app
 * sets the Lemma on the Word of the Day card in (ADR 0006). It is one of
 * the Edition's own fonts, never one of the Core's (ADR 0006).
 */
function wordOfTheDayFontFamily(edition: EditionFolder): string {
  const name = edition.config.wordOfTheDayFont;
  const file = edition.fonts().find((font) => basename(font) === name);
  if (file === undefined) {
    throw new Error(
      `${edition.path('config')} names a wordOfTheDayFont that is not among the Edition's fonts: ${name}`,
    );
  }
  const family = readFontFamily(readFileSync(file));
  if (family === undefined) throw new Error(`${file} has no family name: is it a font?`);
  return family;
}

/**
 * What the widget extension takes from the Edition, checked here so a broken
 * Edition stops the config rather than the native build. The files
 * themselves are made at prebuild (`widget-extension.ts`).
 */
function widgetEdition(
  edition: EditionFolder,
  { scheme, appGroup }: AppFolder['config'],
): WidgetExtension.WidgetEdition {
  // The example the widget gallery shows must be there and be a valid Widget
  // Snapshot of this Edition, since the widget shows only the Edition's own.
  const example = edition.read('widgetSnapshotExample');
  if (example.editionId !== edition.config.id) {
    throw new Error(
      `${edition.path('widgetSnapshotExample')} is the Widget Snapshot of the Edition "${example.editionId}", not of "${edition.config.id}"`,
    );
  }
  const tokens = designTokens(edition.readIfPresent('tokens') ?? {});
  // The widget draws in the word and UI families alone, so the Word of the Day font stays out.
  const families = new Set(Object.values(tokens.fontFamilies));
  return {
    config: edition.config,
    scheme,
    appGroup,
    strings: edition.read('strings').widget,
    tokens,
    mascot: loadDecor(edition.readIfPresent('decor')).mascot,
    fontFiles: edition.fonts().filter((font) => {
      const family = readFontFamily(readFileSync(font));
      return family !== undefined && families.has(family);
    }),
    exampleSnapshot: edition.path('widgetSnapshotExample'),
  };
}

/**
 * Writes the widget extension's Edition files into `apps/widget` at
 * prebuild, before the Apple targets plugin links the folder into the Xcode
 * project as the extension's target.
 */
function withWidgetExtension(
  config: ExpoConfig,
  widgetDir: string,
  edition: WidgetExtension.WidgetEdition,
): ExpoConfig {
  return withDangerousMod(config, [
    'ios',
    (modConfig) => {
      writeWidgetExtension(widgetDir, edition);
      return Promise.resolve(modConfig);
    },
  ]);
}

/**
 * Compiles the App Intents and their App Shortcuts, made from the Edition's
 * strings, into the app's target at prebuild.
 */
function withAppIntents(config: ExpoConfig, edition: AppIntents.AppIntentsEdition): ExpoConfig {
  return withXcodeProject(config, (modConfig) => {
    const { platformProjectRoot, projectName = '' } = modConfig.modRequest;
    writeAppIntents({ iosDir: platformProjectRoot, projectName }, edition, (filepath) => {
      // Expo skips a file already in the group, from an earlier prebuild.
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
        filepath,
        groupName: projectName,
        project: modConfig.modResults,
      });
    });
    return modConfig;
  });
}

/**
 * Adds the app icons the reader may choose (Settings › «Іконка застосунку»)
 * to the app's asset catalog as alternate icons, and names them to Xcode in
 * the app target's build settings, at prebuild.
 */
function withAlternateIcons(config: ExpoConfig, listFile: string): ExpoConfig {
  const { list, icons } = readAppIcons(listFile);
  const written = withDangerousMod(config, [
    'ios',
    (modConfig) => {
      const { platformProjectRoot, projectName = '' } = modConfig.modRequest;
      const catalog = join(platformProjectRoot, projectName, 'Images.xcassets');
      for (const [path, contents] of alternateIconSets(icons, list.default)) {
        const file = join(catalog, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, contents);
      }
      return Promise.resolve(modConfig);
    },
  ]);
  return withXcodeProject(written, (modConfig) => {
    const { projectName = '' } = modConfig.modRequest;
    const settings = alternateIconBuildSettings(icons, list.default);
    for (const configuration of Object.values(
      modConfig.modResults.pbxXCBuildConfigurationSection(),
    )) {
      // The app target's own configurations: those that read its Info.plist.
      if (typeof configuration === 'string') continue;
      const plistFile = String(configuration.buildSettings['INFOPLIST_FILE'] ?? '');
      if (plistFile.includes(`${projectName}/Info.plist`))
        Object.assign(configuration.buildSettings, settings);
    }
    return modConfig;
  });
}

/** The build's Google client id for iOS, as `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` names it (ADR 0047). */
const GOOGLE_CLIENT_ID_VARIABLE = 'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID';
const GOOGLE_CLIENT_ID_SUFFIX = '.apps.googleusercontent.com';

/**
 * Google's sign-in SDK with the URL scheme its sheet returns to, the client
 * id reversed, when the build has a Google client id for iOS; nothing
 * without one, and «Увійти через Google» stays hidden. The id comes from the
 * build's environment, never the repository.
 */
function googleSignIn(): NonNullable<ExpoConfig['plugins']> {
  // Expo types every environment variable as `any`; narrow it here.
  const value: unknown = process.env[GOOGLE_CLIENT_ID_VARIABLE];
  if (typeof value !== 'string' || value === '') return [];
  if (!value.endsWith(GOOGLE_CLIENT_ID_SUFFIX)) {
    throw new Error(
      `${GOOGLE_CLIENT_ID_VARIABLE} is not a Google client id for iOS: expected one ending in ${GOOGLE_CLIENT_ID_SUFFIX}`,
    );
  }
  const iosUrlScheme = `com.googleusercontent.apps.${value.slice(0, -GOOGLE_CLIENT_ID_SUFFIX.length)}`;
  return [['@react-native-google-signin/google-signin', { iosUrlScheme }]];
}

/** A variable of the build's environment, or undefined when it is unset or empty. */
function environmentVariable(name: string): string | undefined {
  // Expo types every environment variable as `any`; narrow it here.
  const value: unknown = process.env[name];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * Sentry's Android Gradle plugin on every Android build, so a store build
 * uploads its R8 mapping and native symbols beside the bundle's source map and
 * an Android crash reads as plainly as an iOS one. It uploads only when the
 * build uploads at all (`disableAutoUpload` off); no other part of it runs.
 */
const ANDROID_SYMBOLS = {
  enableAndroidGradlePlugin: true,
  includeProguardMapping: true,
  autoUploadProguardMapping: true,
  uploadNativeSymbols: true,
  autoUploadNativeSymbols: true,
  includeNativeSources: true,
};

/**
 * Sentry's build phases (ADR 0048), which upload the dSYM and the bundle's
 * source map so a crash report shows readable stacks. The org and project come
 * from the build's environment and the auth token, read by sentry-cli itself,
 * from the secret SENTRY_AUTH_TOKEN, never from the repository. Without either,
 * the phases skip the upload with a log line instead of failing the build.
 */
function sentry(): NonNullable<ExpoConfig['plugins']>[number] {
  const organization = environmentVariable('SENTRY_ORG');
  const project = environmentVariable('SENTRY_PROJECT');
  const named = organization !== undefined && project !== undefined;
  const upload = named && environmentVariable('SENTRY_AUTH_TOKEN') !== undefined;
  return [
    '@sentry/react-native/expo',
    {
      ...(named
        ? { organization, project, disableAutoUpload: !upload }
        : { disableAutoUpload: true }),
      experimental_android: ANDROID_SYMBOLS,
    },
  ];
}

/** The backend's address the bundle carries (`src/api.ts`). */
const API_URL_VARIABLE = 'EXPO_PUBLIC_SLOVO_API_URL';

/** How the app is being built: by EAS with a profile, or by Metro outside EAS. */
type Build = { kind: 'release' | 'development'; profile: string } | { kind: 'metro' };

/**
 * Every EAS build profile but a development one (`development…`) builds a
 * release; without a profile, Metro (or `eas update`) runs outside an EAS build.
 */
function currentBuild(): Build {
  // Expo types every environment variable as `any`; narrow it here.
  const profile: unknown = process.env['EAS_BUILD_PROFILE'];
  if (typeof profile !== 'string' || profile === '') return { kind: 'metro' };
  return { kind: profile.startsWith('development') ? 'development' : 'release', profile };
}

/**
 * Refuses a release build that would talk to localhost or over plain HTTP:
 * a release must carry an `https://` API address. Development builds and
 * Metro outside EAS keep the localhost fallback.
 */
function requireReleaseApiUrl(build: Build): void {
  if (build.kind !== 'release') return;
  const { profile } = build;
  const value: unknown = process.env[API_URL_VARIABLE];
  if (typeof value !== 'string' || value === '') {
    throw new Error(
      `${API_URL_VARIABLE} is not set, so the release build "${profile}" would talk to localhost: set it to the backend's https:// address`,
    );
  }
  if (!value.startsWith('https://')) {
    throw new Error(
      `${API_URL_VARIABLE} is "${value}", but the release build "${profile}" needs an https:// address`,
    );
  }
}

/**
 * Refuses a release build whose profile in `eas.json` names no Update channel
 * or one that is neither `beta` nor `production` (ADR 0167). EAS writes the
 * profile's channel into the native project, so the channel never enters this
 * config and both store profiles get the same fingerprint (ADR 0167).
 */
function requireReleaseChannel(build: Build, projectRoot: string): void {
  if (build.kind !== 'release') return;
  const { profile } = build;
  const channel = profileChannel(projectRoot, profile);
  const channels = UpdateChannelSchema.options.join(', ');
  if (channel === undefined) {
    throw new Error(
      `The release build "${profile}" names no Update channel: give its profile in eas.json a "channel", one of ${channels}`,
    );
  }
  if (!UpdateChannelSchema.safeParse(channel).success) {
    throw new Error(
      `The release build "${profile}" names the Update channel ${JSON.stringify(channel)} in eas.json, but a release listens to one of ${channels}`,
    );
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * The `channel` the build profile names in `eas.json`, itself or through the
 * profiles it `extends`, unchecked, or undefined.
 */
function profileChannel(projectRoot: string, profile: string): unknown {
  const eas: unknown = JSON.parse(readFileSync(join(projectRoot, 'eas.json'), 'utf8'));
  const profiles = isRecord(eas) ? eas['build'] : undefined;
  const seen = new Set<string>();
  let name: unknown = profile;
  while (typeof name === 'string' && !seen.has(name)) {
    seen.add(name);
    const settings = isRecord(profiles) ? profiles[name] : undefined;
    if (!isRecord(settings)) return undefined;
    if (settings['channel'] !== undefined) return settings['channel'];
    name = settings['extends'];
  }
  return undefined;
}

/** The EAS project @slovo-app/slovo. */
const EAS_PROJECT_ID = 'e2401ef2-2a47-407e-b0ff-03706421b71c';

/**
 * OTA updates (ADR 0167): on launch the app checks its build's
 * Update channel, which EAS writes into the native project from the build
 * profile, waits a few seconds at most and otherwise starts the code it has;
 * it accepts only an update made for its native code (the fingerprint runtime
 * version). Updates are unsigned (ADR 0167): the app trusts the EAS project.
 *
 * The block is the same for every build, so the fingerprint eas-cli computes
 * on the laptop, where no `EAS_BUILD_PROFILE` is set, matches the one the EAS
 * build computes (#1498). A development build names no channel and takes
 * no update: its Debug configuration loads the bundle from Metro through the
 * development client.
 */
function updates(): Pick<ExpoConfig, 'runtimeVersion' | 'updates'> {
  return {
    runtimeVersion: { policy: 'fingerprint' },
    updates: {
      enabled: true,
      url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 3000,
    },
  };
}

/**
 * Opens the Edition the app bundles, the AppConfig's default Edition (ADR
 * 0065): every build of the one app bundles the same one, so no build names
 * an Edition.
 */
function bundledEdition(editionsDir: string, app: AppFolder): EditionFolder {
  const id = app.config.defaultEdition;
  try {
    return openEditionWithoutRecords(editionsDir, id);
  } catch (error) {
    if (error instanceof EditionFolderError && error.reason === 'unknown') {
      throw new Error(
        `app/app.json names the defaultEdition "${id}", which is not an Edition.\nKnown Editions: ${listEditions(editionsDir).join(', ')}`,
        { cause: error },
      );
    }
    throw error;
  }
}

/**
 * Opens the AppConfig, the identity of the one app (ADR 0065). A release
 * build refuses its placeholders, such as the `slovo.example` domain and an
 * empty Apple Team ID.
 */
function openApp(repoDir: string, build: Build): AppFolder {
  const app = openAppConfig(repoDir, {
    build: build.kind === 'release' ? 'release' : 'development',
  });
  const icon = app.path('icon');
  if (!existsSync(icon)) throw new Error(`The app has no icon: expected ${icon}`);
  const notificationIcon = app.path('notificationIcon');
  if (!existsSync(notificationIcon))
    throw new Error(`The app has no notification icon: expected ${notificationIcon}`);
  const { foreground, monochrome } = app.adaptiveIcon();
  for (const layer of [foreground, monochrome]) {
    if (!existsSync(layer)) throw new Error(`The app's adaptive icon has no layer ${layer}`);
  }
  return app;
}

export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
  const build = currentBuild();
  requireReleaseApiUrl(build);
  requireReleaseChannel(build, projectRoot);
  const repoDir = join(projectRoot, '../..');
  const app = openApp(repoDir, build);
  const edition = bundledEdition(join(repoDir, 'editions'), app);
  const { name, scheme, bundleId, appGroup, domain, appleTeamId } = app.config;
  const [language] = edition.config.locale.split('-');

  const widget = widgetEdition(edition, app.config);
  const strings = edition.read('strings');
  const appIntents: AppIntents.AppIntentsEdition = {
    editionId: edition.config.id,
    displayName: edition.config.displayName,
    strings: strings.appIntents,
  };

  const expoConfig: ExpoConfig = {
    ...config,
    name,
    slug: 'slovo',
    owner: 'slovo-app',
    version: '1.1.0',
    // Named outright: Expo otherwise adds 'web' when it finds react-dom (used by
    // the site), which differs between this Mac and EAS and breaks the fingerprint.
    platforms: ['ios', 'android'],
    scheme,
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    icon: relative(projectRoot, app.path('icon')),
    // Memoises components and hooks at build time; modules with Reanimated or
    // gesture code opt out with 'use no memo'.
    experiments: { reactCompiler: true },
    ...updates(),
    ios: {
      bundleIdentifier: bundleId,
      supportsTablet: false,
      // Sign in with Apple (ADR 0047): the bundle id is SLOVO's client id at Apple.
      usesAppleSignIn: true,
      infoPlist: {
        CFBundleDevelopmentRegion: language,
        CFBundleLocalizations: [language],
        ITSAppUsesNonExemptEncryption: false,
        // The local Spotlight module (`modules/spotlight`) opens a
        // tapped search result as the link `<scheme>://<route>`.
        SlovoLinkScheme: scheme,
        // «Шпалери зі словом дня» (`modules/spotlight/app-intents`) reads the
        // daily wallpaper file from this App Group.
        SlovoAppGroup: appGroup,
        // The local Photos module (`modules/photos`) adds a Share Card's image to
        // the photo library; the app never reads it, so it has no text for that.
        NSPhotoLibraryAddUsageDescription: strings.share.photosPermission,
        // `<StatusBar>` follows the Theme through the view controllers: an app
        // built with the iOS 27 SDK can no longer set the status bar app-wide,
        // so with NO it kept the system's style under a forced Theme.
        UIViewControllerBasedStatusBarAppearance: true,
      },
      entitlements: {
        // The widget extension gets the same App Group from the Apple targets plugin.
        'com.apple.security.application-groups': [appGroup],
        // Collection Links, https://<domain>/<edition>/c/<id>, open in the app.
        'com.apple.developer.associated-domains': [`applinks:${domain}`],
        // «Увійти через Apple» on the SLOVO ID screen (ADR 0047).
        'com.apple.developer.applesignin': ['Default'],
      },
    },
    android: androidConfig(app, projectRoot, listEditions(join(repoDir, 'editions'))),
    // The App Intents' titles and texts, which their Swift code names by key.
    locales: {
      [language ?? edition.config.locale]: {
        ios: {
          'Localizable.strings': {
            ...appIntentTitles(appIntents.strings),
            ...dailyWallpaperIntentTexts(strings.share.wallpaper.daily),
          },
        },
      },
    },
    plugins: [
      'expo-router',
      'expo-sqlite',
      // The Edition's fonts, embedded in the native app; the Core brings none (ADR 0006).
      // iOS knows each by the family inside it, Android by the families declared here.
      [
        'expo-font',
        {
          ios: { fonts: edition.fonts().map((font) => relative(projectRoot, font)) },
          android: { fonts: androidFontFamilies(edition, projectRoot) },
        },
      ],
      ['expo-splash-screen', appSplash(app)],
      // Android's small notification icon, tinted with the accent of the adaptive icon.
      [
        'expo-notifications',
        {
          icon: relative(projectRoot, app.path('notificationIcon')),
          color: app.config.adaptiveIcon.backgroundColor,
          sounds: editionNotificationSounds(edition, projectRoot),
        },
      ],
      // The Interface sounds play in the foreground only and record nothing.
      [
        'expo-audio',
        { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false },
      ],
      '@react-native-community/datetimepicker',
      ['expo-build-properties', { ios: { deploymentTarget: '17.0' } }],
      // The widget extension, from apps/widget/expo-target.config.json.
      // The Team ID signs the extension and keeps the plugin quiet on an Android prebuild.
      ['@bacons/apple-targets', { root: '..', match: 'widget', appleTeamId }],
      sentry(),
      ...googleSignIn(),
    ],
    extra: {
      // The app chooses its active Edition at launch (ADR 0065), so the build names none here.
      edition: { wordOfTheDayFontFamily: wordOfTheDayFontFamily(edition) },
      eas: { projectId: EAS_PROJECT_ID },
    },
  };
  return withAppIntents(
    withWidgetExtension(
      // The launch screen in the splash colour, once expo-splash-screen has written it.
      withAlternateIcons(
        withSplashBackground(
          withAndroidWidget(
            withMeasuredTextView(
              withLaunchLink(withClockDialogAccent(expoConfig, editionAccent(edition))),
            ),
            join(projectRoot, 'modules/widget/android/generated/res'),
            {
              ...widget,
              fonts: androidFonts(edition),
              preview: {
                light: join(edition.dir, 'assets/widget-preview/light.png'),
                dark: join(edition.dir, 'assets/widget-preview/dark.png'),
              },
            },
          ),
        ),
        app.path('appIcons'),
      ),
      join(projectRoot, '../widget'),
      widget,
    ),
    appIntents,
  );
};
