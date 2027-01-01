const { existsSync, mkdirSync, writeFileSync } = require('node:fs');
const { basename, dirname, extname, join } = require('node:path');

const { require: tsxRequire } = require('tsx/cjs/api');

const { appMetroConfig } = require('./metro-app-config.cjs');

// The Edition folder module is TypeScript, which tsx loads, as for app.config.ts.
const { APP_CONFIG_FILE, EDITIONS_DIR, REPO_DIR, openAppConfig, openEditionWithoutRecords } =
  tsxRequire('@slovo/language-pack/edition', __filename);
const { STARTER_MEDIA_DIR, starterMediaFiles, starterWordIds } = tsxRequire(
  '@slovo/language-pack/starter-media',
  __filename,
);
const { packMetadataOf } = tsxRequire('@slovo/language-pack', __filename);

/**
 * The Editions the app bundles (ADR 0065), as the one module `slovo-editions`
 * the app's Edition registry reads, so the app code never names an Edition.
 * The build bundles the AppConfig's default Edition.
 */
const app = openAppConfig(REPO_DIR);
const defaultId = app.config.defaultEdition;
const bundledIds = [defaultId];

/** The AppConfig and the native splash it names, as `slovo-app/*` (ADR 0065). */
const appModules = {
  'slovo-app/config': join(REPO_DIR, APP_CONFIG_FILE),
  'slovo-app/splash': app.path('splash'),
};

// SLOVO_CORE_TOKENS=1 draws the app with the Core's neutral tokens and Decor
// instead of the Edition's, to check the Core look. Restart Metro with --clear
// after changing it.
const useCoreTokens = process.env.SLOVO_CORE_TOKENS === '1';

/** Where the generated modules lie; git ignores node_modules. */
const GENERATED_DIR = `${__dirname}/node_modules/.cache/slovo-editions`;

/** Writes a generated module and gives its path. */
function generated(fileName, source) {
  const filePath = `${GENERATED_DIR}/${fileName}`;
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, source);
  return filePath;
}

const required = (file) => `require(${JSON.stringify(file)})`;

/** An optional file of the Edition, or undefined when it has none or the Core look is on. */
function optional(edition, file) {
  const path = edition.path(file);
  return useCoreTokens || !existsSync(path) ? 'undefined' : required(path);
}

/** A file the Edition must have, else the bundle fails with what to do. */
function mandatory(edition, file, missing = '') {
  const path = edition.path(file);
  if (!existsSync(path)) {
    throw new Error(`Edition "${edition.config.id}" has no ${path}. ${missing}`);
  }
  return required(path);
}

/**
 * The Starter Media of an Edition (ADR 0099): the Recordings and the
 * Illustrations of its first Words, which the Edition build downloads to its
 * `starter-media/` folder. The rest the app downloads from the Media Store.
 */
function starterMedia(edition) {
  const files = Object.entries(starterMediaFiles(join(edition.dir, STARTER_MEDIA_DIR)))
    .map(([path, file]) => `      ${JSON.stringify(path)}: ${required(file)},`)
    .join('\n');
  return `{\n${files}\n    }`;
}

/**
 * The Interface sounds of an Edition: each of
 * `assets/sounds/{shout,right,wrong,tap}.wav` it brings.
 */
function sounds(edition) {
  const lines = ['shout', 'right', 'wrong', 'tap']
    .map((sound) => [sound, join(edition.dir, 'assets/sounds', `${sound}.wav`)])
    .filter(([, file]) => existsSync(file))
    .map(([sound, file]) => `      ${sound}: ${required(file)},`);
  return `{\n${lines.join('\n')}\n    }`;
}

/**
 * The content version of the Language Pack the build bundles, read from the
 * built pack itself: at EAS the pack is built from the API's snapshot, whose
 * version the Edition folder does not record. The app compares it with the
 * patched pack at launch without copying the bundled one out of its asset.
 */
function bundledContentVersion(edition) {
  return packMetadataOf(edition.path('languagePack')).contentVersion;
}

/** The files of one bundled Edition, which the app validates at startup. */
function bundledEdition(edition) {
  const id = edition.config.id;
  return `  ${JSON.stringify(id)}: {
    config: ${mandatory(edition, 'config')},
    strings: ${mandatory(edition, 'strings')},
    tokens: ${optional(edition, 'tokens')},
    decor: ${optional(edition, 'decor')},
    sounds: ${sounds(edition)},
    starterMedia: ${starterMedia(edition)},
    starterWords: ${JSON.stringify(starterWordIds(join(edition.dir, STARTER_MEDIA_DIR)))},
    languagePack: ${mandatory(edition, 'languagePack', `Run \`pnpm build:pack ${id}\` to build the Language Pack first.`)},
    bundledContentVersion: ${String(bundledContentVersion(edition))},
  },`;
}

const editions = bundledIds.map((id) => openEditionWithoutRecords(EDITIONS_DIR, id));

const registryModule = () =>
  generated(
    'editions.js',
    `module.exports = {\n  defaultId: ${JSON.stringify(defaultId)},\n  editions: {\n${editions
      .map(bundledEdition)
      .join('\n')}\n  },\n};\n`,
  );

/**
 * The CLDR plural rules of a bundled Edition's language for the
 * `Intl.PluralRules` polyfill, which Hermes needs (see
 * src/shell/intl-polyfill.ts): the data of its locale, or of the locale's
 * language when the polyfill has no data for the locale itself.
 */
function pluralRulesData(edition) {
  const { locale } = edition.config;
  for (const tag of [locale, locale.split('-')[0]]) {
    try {
      return require.resolve(`@formatjs/intl-pluralrules/locale-data/${tag}.js`, {
        paths: [__dirname],
      });
    } catch {
      // Try the language next.
    }
  }
  throw new Error(`The Intl.PluralRules polyfill has no plural rules for "${locale}".`);
}

const pluralRulesModule = () =>
  generated(
    'plural-rules.js',
    editions.map((edition) => `${required(pluralRulesData(edition))};\n`).join(''),
  );

/**
 * The fonts of every bundled Edition by file name without the extension, for
 * Expo Go, which lacks the fonts the `expo-font` plugin embeds in a build.
 */
const fontsModule = () => fontFilesModule('fonts.js', (edition) => edition.fonts());

/** The Word Fonts besides the default, which every build loads from JavaScript. */
const wordFontsModule = () => fontFilesModule('word-fonts.js', (edition) => edition.wordFonts());

/** The photo and the preview of every Feed Background, by its id in the Edition tokens. */
const feedBackgroundsModule = () =>
  generated(
    'feed-backgrounds.js',
    `module.exports = {\n${editions
      .flatMap((edition) =>
        (edition.readIfPresent('tokens')?.feedBackgrounds ?? []).map(({ id }) => {
          const { photo, preview } = edition.feedBackground(id);
          return `  ${JSON.stringify(id)}: { photo: ${required(photo)}, preview: ${required(preview)} },`;
        }),
      )
      .join('\n')}\n};\n`,
  );

/** The file of every Feed Music, by its id in the Edition tokens. */
const feedMusicModule = () =>
  generated(
    'feed-music.js',
    `module.exports = {\n${editions
      .flatMap((edition) =>
        (edition.readIfPresent('tokens')?.feedMusic?.pieces ?? []).map(
          ({ id }) => `  ${JSON.stringify(id)}: ${required(edition.feedMusic(id))},`,
        ),
      )
      .join('\n')}\n};\n`,
  );

/** A module of font files by name without the extension. */
const fontFilesModule = (fileName, filesOf) =>
  generated(
    fileName,
    `module.exports = {\n${editions
      .flatMap(filesOf)
      .map((font) => `  ${JSON.stringify(basename(font, extname(font)))}: ${required(font)},`)
      .join('\n')}\n};\n`,
  );

/**
 * The app icons the reader may choose, from the AppConfig's list: the
 * default one's id and each icon's id with its small preview picture, never
 * the 1024 one (plugins/app-icons.ts draws both).
 */
const appIconsModule = () => {
  const listFile = app.path('appIcons');
  const list = JSON.parse(require('node:fs').readFileSync(listFile, 'utf8'));
  const icons = list.icons
    .map(
      ({ id }) =>
        `    { id: ${JSON.stringify(id)}, preview: ${required(join(dirname(listFile), `${id}-preview.png`))} },`,
    )
    .join('\n');
  return generated(
    'app-icons.js',
    `module.exports = {\n  default: ${JSON.stringify(list.default)},\n  icons: [\n${icons}\n  ],\n};\n`,
  );
};

/** The generated modules, written once when Metro starts. */
const generatedModules = {
  'slovo-editions': registryModule(),
  'slovo-editions/plural-rules': pluralRulesModule(),
  'slovo-editions/fonts': fontsModule(),
  'slovo-editions/word-fonts': wordFontsModule(),
  'slovo-editions/feed-backgrounds': feedBackgroundsModule(),
  'slovo-editions/feed-music': feedMusicModule(),
  'slovo-app/icons': appIconsModule(),
};

module.exports = appMetroConfig(__dirname, { ...appModules, ...generatedModules });
