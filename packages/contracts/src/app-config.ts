import { z } from 'zod';

import { HexColorSchema } from './shared';

/**
 * A domain such as `slovo.example`: dot-separated lower-case labels of letters,
 * digits and inner hyphens, ending in a top-level domain of letters.
 */
export const DomainSchema = z
  .string()
  .regex(
    /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/,
    'Expected a lower-case domain such as slovo.example',
  );

/**
 * The domains reserved for examples and tests (RFC 2606), the top-level ones
 * and the second-level `example.com`, `example.net` and `example.org`, such as
 * the placeholder `slovo.example`: no link to them, or to a name under them,
 * opens anywhere.
 */
const RESERVED_DOMAINS = [
  'example',
  'test',
  'invalid',
  'localhost',
  'example.com',
  'example.net',
  'example.org',
];

/** Whether the domain is a reserved one or a name under it. */
const isReservedDomain = (domain: string) =>
  RESERVED_DOMAINS.some((reserved) => domain === reserved || domain.endsWith(`.${reserved}`));

/** A message for a placeholder domain a release build refuses. */
const placeholderDomainMessage = (domain: string) =>
  `"${domain}" is a placeholder: a release build needs the real domain`;

/** A path to a file, relative to the repository root, such as `editions/uk/assets/icon.png`. */
const RepoFileSchema = z
  .string()
  .regex(
    /^(?!\/)(?!.*(^|\/)\.\.?(\/|$))[A-Za-z0-9._/-]+$/,
    'Expected a path relative to the repository root, without . or .. segments',
  );

/** The name of an EAS build profile in `eas.json`. */
const BuildProfileSchema = z.string().regex(/^[a-z][a-z0-9-]*$/, 'Expected an EAS build profile');

/** The EAS build profiles of one platform: one development profile and one store profile per Update channel. */
const PlatformBuildProfilesSchema = z.strictObject({
  development: BuildProfileSchema,
  release: z.strictObject({ beta: BuildProfileSchema, production: BuildProfileSchema }),
});

/**
 * The Update channels of the app (ADR 0167): `production` for readers and
 * `beta` for the owner's testers. A store build listens to the one its build
 * profile names; a development build and Metro listen to none.
 */
export const UpdateChannelSchema = z.enum(['beta', 'production']);

export type UpdateChannel = z.infer<typeof UpdateChannelSchema>;

/**
 * The identity of the one SLOVO app (ADR 0065): everything that is the same
 * for every Edition inside it. Adding an Edition never touches it; everything
 * per language stays in the EditionConfig.
 */
export const AppConfigSchema = z
  .strictObject({
    /** The app's name on the home screen and in the store. */
    name: z.string().min(1),
    /** The URL scheme of the app's links, `<scheme>://<route>`. */
    scheme: z.string().regex(/^[a-z][a-z0-9+.-]*$/, 'Expected a lower-case URL scheme'),
    /** The bundle id, also SLOVO's client id at Apple for Sign in with Apple (ADR 0047). */
    bundleId: z
      .string()
      .regex(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/, 'Expected a reverse-DNS bundle id'),
    /**
     * The Apple Developer Team ID the app is signed with: the backend's
     * app-site-association file names the app by it. Empty until the owner
     * fills it in; a release build refuses it empty.
     */
    appleTeamId: z
      .string()
      .regex(/^([A-Z0-9]{10})?$/, 'Expected an Apple Team ID of ten upper-case letters and digits'),
    /** The app's id in App Store Connect, which TestFlight uploads name. Empty until the app is created. */
    appStoreConnectAppId: z
      .string()
      .regex(/^(\d+)?$/, 'Expected the App Store Connect app id, a number'),
    /**
     * Whether the app is out on Google Play, so its Play page exists: the
     * Collection Link page offers it to an Android visitor. False until the
     * owner turns it on after the first release there.
     */
    onGooglePlay: z.boolean(),
    /**
     * The app's one domain (ADR 0065), which its associated domains entitlement
     * claims. `slovo.example` until the name is chosen; a release build refuses
     * a placeholder.
     */
    domain: DomainSchema,
    /** The app icon, a 1024×1024 PNG. */
    icon: RepoFileSchema,
    /**
     * The Android adaptive icon: the app mark drawn on a transparent layer, its
     * background colour behind it, and a one-colour layer the launcher tints
     * for a themed icon.
     */
    adaptiveIcon: z.strictObject({
      foreground: RepoFileSchema,
      backgroundColor: HexColorSchema,
      monochrome: RepoFileSchema,
    }),
    /**
     * Android's small notification icon: the app mark in white on
     * transparency, which Android tints with the adaptive icon's background
     * colour.
     */
    notificationIcon: RepoFileSchema,
    /** The app icons the reader may choose on iOS, an `app-icons.json` (`AppIconsSchema`). */
    appIcons: RepoFileSchema,
    /** The native splash, a `splash.json` of its colour in each Theme. */
    splash: RepoFileSchema,
    /**
     * The Edition the app bundles and opens when no Edition matches the
     * device language (ADR 0065). Every build and the Language Pack build
     * without an id take it, so no build names an Edition of its own.
     */
    defaultEdition: z.string().regex(/^[a-z][a-z0-9-]*$/, 'Expected an Edition id'),
    /**
     * The EAS build profiles of each platform: one development profile and one
     * store profile per Update channel, which `eas.json` binds to it (ADR 0167).
     */
    buildProfiles: z.strictObject({
      ios: PlatformBuildProfilesSchema,
      android: PlatformBuildProfilesSchema,
    }),
  })
  // The App Group the app shares with its widget, derived from the
  // bundle id, never authored.
  .transform((config) => ({ ...config, appGroup: `group.${config.bundleId}` }));

export type AppConfig = z.infer<typeof AppConfigSchema>;

/** A colour as `#RRGGBB`. */
const HexColourSchema = z.string().regex(/^#[0-9A-F]{6}$/, 'Expected a colour as #RRGGBB');

/**
 * The app icons the reader may choose in Settings › «Іконка застосунку»,
 * in the order the screen shows them, and the default one, which is the app
 * icon itself. Each is the SLOVO mark in its colours (the square, the
 * slanted wedge, the S) or the Mascot on a square. Beside the list lie the
 * pictures `generate-icon.mjs` draws: `<id>.png` at 1024 × 1024 for iOS and
 * `<id>-preview.png` for the screen. Its name is the Edition's string
 * `appIcons.names.<id>`.
 */
export const AppIconsSchema = z
  .strictObject({
    default: z.string(),
    icons: z
      .array(
        z.union([
          z.strictObject({
            id: z.string().regex(/^[a-z][a-z0-9]*$/, 'Expected a lower-case icon id'),
            mark: z.strictObject({
              background: HexColourSchema,
              wedge: HexColourSchema,
              letter: HexColourSchema,
            }),
          }),
          z.strictObject({
            id: z.string().regex(/^[a-z][a-z0-9]*$/, 'Expected a lower-case icon id'),
            mascot: z.strictObject({
              background: HexColourSchema,
              body: HexColourSchema,
              ink: HexColourSchema,
            }),
          }),
        ]),
      )
      .min(1),
  })
  .refine(({ icons }) => new Set(icons.map(({ id }) => id)).size === icons.length, {
    error: 'Each icon id must be listed once',
  })
  .refine(({ icons, default: id }) => icons.some((icon) => icon.id === id), {
    error: 'The default icon must be listed',
  });

export type AppIcons = z.infer<typeof AppIconsSchema>;

/**
 * The site of an Edition under the app's one domain, `https://<domain>/<edition>`
 * (ADR 0065): its legal pages and Collection Links live under it.
 */
export const editionSite = (domain: string, editionId: string) => `https://${domain}/${editionId}`;

/** The app's page on Google Play, by its Android package, the bundle id (ADR 0239). */
export const googlePlayAddress = (bundleId: string) =>
  `https://play.google.com/store/apps/details?id=${bundleId}`;

/** A field of a config that a release build refuses, and why. */
export interface ReleaseProblem<Field extends string> {
  readonly field: Field;
  readonly message: string;
}

/**
 * What a release build refuses in a valid AppConfig: the placeholders a
 * development build keeps, a domain reserved for examples and an empty Team
 * ID. Empty when the app is ready for release.
 */
export function appReleaseProblems({
  domain,
  appleTeamId,
}: AppConfig): ReleaseProblem<'domain' | 'appleTeamId'>[] {
  const problems: ReleaseProblem<'domain' | 'appleTeamId'>[] = [];
  if (isReservedDomain(domain)) {
    problems.push({ field: 'domain', message: placeholderDomainMessage(domain) });
  }
  if (appleTeamId === '') {
    problems.push({
      field: 'appleTeamId',
      message: 'Empty: a release build needs the Apple Team ID the app is signed with',
    });
  }
  return problems;
}
