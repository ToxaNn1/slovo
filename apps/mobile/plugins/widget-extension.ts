import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

import plist from '@expo/plist';
import {
  type ColorTokens,
  type EditionConfig,
  type EditionStrings,
  type MascotFigure,
  type MascotShape,
  type Plural,
  PluralSchema,
} from '@slovo/contracts';
import { splashMotion, type DesignTokens } from '@slovo/ui/tokens';

/**
 * What the home-screen widget takes from the Edition at build time, so its
 * Swift code holds no Edition data: only the layout.
 */
export interface WidgetEdition {
  readonly config: EditionConfig;
  /** The app's URL scheme, which the widget's links open. */
  readonly scheme: string;
  /** The App Group the app shares with its widget. */
  readonly appGroup: string;
  readonly strings: EditionStrings['widget'];
  readonly tokens: DesignTokens;
  /** The Mascot's vector, drawn on the large widget and the empty medium one; none for an Edition without one. */
  readonly mascot: MascotFigure | undefined;
  /** The font files the extension bundles, as absolute paths. */
  readonly fontFiles: readonly string[];
  /** The Edition's example Widget Snapshot, which the gallery preview shows. */
  readonly exampleSnapshot: string;
}

/**
 * The widget's colours, from the design's boards (`XWidgets`, variant c, and
 * `XOut` o2): the tile and the empty tile, the ink, the second line, the muted
 * text (an empty overline, the date, the example), the tile's border and the
 * dashed edge of an empty widget, the red of the bar, the hard shadow and the
 * play square with its ▶, the fill of the sticker and «Далі →» with the text
 * on it, never the red (ADR 0248), the S of the SLOVO mark, and
 * the Widget Quiz's right answer with the ink on it.
 */
const WIDGET_COLORS = [
  'background',
  'emptyBackground',
  'ink',
  'inkSecondary',
  'mute',
  'border',
  'edge',
  'accent',
  'onAccent',
  'fill',
  'onFill',
  'markLetter',
  'correct',
  'onCorrect',
] as const;
type WidgetColors = Record<(typeof WIDGET_COLORS)[number], string>;

/** A background's colours in the light and the dark appearance, the same for a fixed «Тло». */
interface Appearances {
  readonly light: WidgetColors;
  readonly dark: WidgetColors;
}

const inBothAppearances = (colors: WidgetColors): Appearances => ({ light: colors, dark: colors });

/**
 * The opacity of the ink for the second line in the dark appearance, the
 * board's #E5D3C0 on the dark tile, which the colour tokens have no name for.
 */
const DARK_SECOND_LINE_OPACITY = 0.85;

/**
 * The opacities of the one text colour of Пергамент and Синій for the second
 * line, the muted text and the dashed edge of an empty widget.
 */
const PALETTE_OPACITY = { inkSecondary: 0.72, mute: 0.56, edge: 0.32 } as const;

/** A `#RRGGBB` colour at an opacity, as a colour token. */
function withOpacity(color: string, opacity: number): string {
  const [red, green, blue] = rgba(color);
  return `rgba(${String(red)}, ${String(green)}, ${String(blue)}, ${String(opacity)})`;
}

/**
 * The widget's backgrounds («Тло»), each with the colours the widget draws on
 * it in the light and the dark appearance, one look for every family. Авто
 * is the boards' widget in the phone's appearance: the surface as the tile,
 * the Theme's tile under an empty widget with the tile edge dashed round it,
 * the ink, the tagline (or, dark, the ink at 85%) for the second line, the
 * muted colour, the ink (or, dark, the line colour) as the border. Світлий
 * and Темний take one of those appearances in both. Пергамент and Синій
 * take the Edition's widget palette: its background and its text colour, the
 * second line, the muted text and the edge fainter, and fills its sticker with
 * that text colour. Every «Тло» keeps the red accent with the ▶ on it and the mark's S in the light Theme's
 * cream, as the boards draw them on both themes.
 */
function widgetBackgrounds({ config, tokens }: WidgetEdition): Record<string, Appearances> {
  const { parchment, blue, quizCorrect } = config.widgetPalette;
  const { light, dark } = tokens.colors;
  const red = {
    accent: light.accent,
    onAccent: light.onAccent,
    markLetter: light.background,
    // The Widget Quiz's right answer takes the palette's own colour.
    correct: quizCorrect?.background ?? light.fill,
    onCorrect: quizCorrect?.text ?? light.onFill,
  };
  const lightTheme: WidgetColors = {
    background: light.surface,
    emptyBackground: light.tile,
    ink: light.ink,
    inkSecondary: light.tagline,
    mute: light.muted,
    border: light.ink,
    edge: light.tileEdge,
    fill: light.fill,
    onFill: light.onFill,
    ...red,
  };
  const darkTheme: WidgetColors = {
    background: dark.surface,
    emptyBackground: dark.tile,
    ink: dark.ink,
    inkSecondary: withOpacity(dark.ink, DARK_SECOND_LINE_OPACITY),
    mute: dark.muted,
    border: dark.line,
    edge: dark.tileEdge,
    fill: dark.fill,
    onFill: dark.onFill,
    ...red,
  };
  const fromPalette = ({ background, text }: { background: string; text: string }) => ({
    background,
    emptyBackground: background,
    ink: text,
    inkSecondary: withOpacity(text, PALETTE_OPACITY.inkSecondary),
    mute: withOpacity(text, PALETTE_OPACITY.mute),
    border: text,
    edge: withOpacity(text, PALETTE_OPACITY.edge),
    fill: text,
    onFill: background,
    ...red,
  });
  return {
    Auto: { light: lightTheme, dark: darkTheme },
    Light: inBothAppearances(lightTheme),
    Dark: inBothAppearances(darkTheme),
    Parchment: inBothAppearances(fromPalette(parchment)),
    Blue: inBothAppearances(fromPalette(blue)),
  };
}

/** The folder of the extension that holds every file made from the Edition. */
const GENERATED = 'Generated';

const ASSET_INFO = { author: 'xcode', version: 1 };
const DARK = [{ appearance: 'luminosity', value: 'dark' }];

const asJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** A colour token (`#RRGGBB` or `rgba(r, g, b, a)`) as its red, green, blue and opacity. */
function rgba(color: string): [red: number, green: number, blue: number, alpha: number] {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (hex !== null) {
    const [red, green, blue] = hex.slice(1).map((pair) => parseInt(pair, 16));
    return [red ?? 0, green ?? 0, blue ?? 0, 1];
  }
  const functional = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)$/.exec(color);
  if (functional === null) throw new Error(`Not a colour token: ${color}`);
  const [red, green, blue, alpha] = functional.slice(1).map(Number);
  return [red ?? 0, green ?? 0, blue ?? 0, alpha ?? 1];
}

/** A colour as an asset catalog writes it. */
function catalogColor(color: string) {
  const [red, green, blue, alpha] = rgba(color);
  const unit = (channel: number) => (channel / 255).toFixed(3);
  return {
    'color-space': 'srgb',
    components: { red: unit(red), green: unit(green), blue: unit(blue), alpha: alpha.toFixed(3) },
  };
}

/** A colour with an opacity as SVG attributes: the hex value, and the opacity, the shape's included, when below 1. */
function svgPaint(attribute: 'fill' | 'stroke', color: string, opacity = 1): string {
  const [red, green, blue, colorAlpha] = rgba(color);
  const alpha = colorAlpha * opacity;
  const hex = [red, green, blue]
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  const paint = `${attribute}="#${hex}"`;
  return alpha === 1 ? paint : `${paint} ${attribute}-opacity="${String(alpha)}"`;
}

/**
 * The Mascot as the large widget and the empty medium one draw it on the
 * tile, as an SVG document, waiting or, once the Word of the Day is Seen,
 * asleep with its sleep marks, as the design's boards draw it: the body and
 * the accent in red and the ink in the Theme's ink of `colors`, as the app
 * draws it on its own ground.
 */
function mascotSvg(mascot: MascotFigure, state: 'waits' | 'sleeps', colors: ColorTokens): string {
  const paints = { body: colors.accent, ink: colors.ink, accent: colors.accent };
  const paintOf = (paint: string) =>
    paint === 'body' || paint === 'ink' || paint === 'accent' ? paints[paint] : paint;
  const path = (shape: MascotShape) =>
    'fill' in shape
      ? `<path d="${shape.path}" ${svgPaint('fill', paintOf(shape.fill), shape.opacity)}/>`
      : `<path d="${shape.path}" fill="none" ${svgPaint('stroke', paintOf(shape.stroke), shape.opacity)} stroke-width="${String(shape.width)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const { width, height } = mascot;
  const size = `width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}"`;
  const shapes = [
    ...mascot.figure,
    ...mascot.shine,
    ...mascot.eyes[state],
    ...mascot.hat,
    ...(state === 'sleeps' ? mascot.sleepMarks : []),
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size}>${shapes.map(path).join('')}</svg>\n`;
}

/** The SLOVO mark's box, in which its wedge and its S are drawn. */
const MARK_BOX = 100;

/**
 * The two parts of the SLOVO mark, the wedge and its S, each a template
 * image in black the widget tints: red and cream on the home screen, the S
 * cut out of the wedge on the lock screen.
 */
function markSvgs(): Record<'markWedge' | 'markLetter', string> {
  const { wedge, s } = splashMotion;
  const box = `width="${String(MARK_BOX)}" height="${String(MARK_BOX)}" viewBox="0 0 ${String(MARK_BOX)} ${String(MARK_BOX)}"`;
  const svg = (shape: string) => `<svg xmlns="http://www.w3.org/2000/svg" ${box}>${shape}</svg>\n`;
  return {
    markWedge: svg(`<polygon points="${wedge.points}" fill="#000"/>`),
    markLetter: svg(
      `<path d="${s.path}" fill="none" stroke="#000" stroke-width="${String(s.stroke)}"/>`,
    ),
  };
}

/** A string in a `.strings` file: quoted, with its quotes, backslashes and line breaks escaped. */
const quoted = (value: string) =>
  `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n')}"`;

/**
 * A plural string as a `.stringsdict` entry: each form with its `{count}` as
 * the number iOS formats, and a `%` in the text kept as one.
 */
function stringsdictPlural(plural: Plural) {
  const forms = Object.fromEntries(
    Object.entries(plural).flatMap(([form, text]) =>
      text === undefined ? [] : [[form, text.replaceAll('%', '%%').replaceAll('{count}', '%ld')]],
    ),
  );
  return {
    NSStringLocalizedFormatKey: '%#@count@',
    count: {
      NSStringFormatSpecTypeKey: 'NSStringPluralRuleType',
      NSStringFormatValueTypeKey: 'ld',
      ...forms,
    },
  };
}

/**
 * The files the prebuild writes into the widget extension's folder
 * (`apps/widget`), by path in that folder: the colours of each «Тло» as
 * colour sets, with a dark appearance where it differs; the SLOVO mark's
 * wedge and S as template images; the Mascot, when the Edition has one, as a
 * vector image, light and dark; the widget's strings in the Edition's language; the fonts; the example
 * Widget Snapshot for the gallery; and the Info.plist, which names the
 * fonts, the App Group, the URL scheme, the Edition id and the font families. None of them
 * is kept in git.
 */
export function widgetExtensionFiles(edition: WidgetEdition): Map<string, string | Buffer> {
  const { config, tokens, mascot } = edition;
  const [language = config.locale] = config.locale.split('-');
  const assets = `${GENERATED}/Assets.xcassets`;
  const files = new Map<string, string | Buffer>();

  files.set(`${assets}/Contents.json`, asJson({ info: ASSET_INFO }));
  for (const [name, { light, dark }] of Object.entries(widgetBackgrounds(edition))) {
    for (const token of WIDGET_COLORS) {
      const lightColor = { idiom: 'universal', color: catalogColor(light[token]) };
      const darkColor = { idiom: 'universal', appearances: DARK, color: catalogColor(dark[token]) };
      files.set(
        `${assets}/${token}${name}.colorset/Contents.json`,
        asJson({
          colors: light[token] === dark[token] ? [lightColor] : [lightColor, darkColor],
          info: ASSET_INFO,
        }),
      );
    }
  }

  // The SLOVO mark in two template images, which the widget tints.
  for (const [name, svg] of Object.entries(markSvgs())) {
    files.set(
      `${assets}/${name}.imageset/Contents.json`,
      asJson({
        images: [{ idiom: 'universal', filename: `${name}.svg` }],
        info: ASSET_INFO,
        properties: {
          'preserves-vector-representation': true,
          'template-rendering-intent': 'template',
        },
      }),
    );
    files.set(`${assets}/${name}.imageset/${name}.svg`, svg);
  }

  if (mascot !== undefined) {
    const { light, dark } = tokens.colors;
    // The waiting Mascot as `mascot`, the sleeping one, for a Seen Word of the Day, as `mascotSleeps`.
    for (const [name, state] of [
      ['mascot', 'waits'],
      ['mascotSleeps', 'sleeps'],
    ] as const) {
      files.set(
        `${assets}/${name}.imageset/Contents.json`,
        asJson({
          images: [
            { idiom: 'universal', filename: `${name}-light.svg` },
            { idiom: 'universal', filename: `${name}-dark.svg`, appearances: DARK },
          ],
          info: ASSET_INFO,
          properties: { 'preserves-vector-representation': true },
        }),
      );
      // On the tile the Mascot takes the ink of each appearance.
      files.set(`${assets}/${name}.imageset/${name}-light.svg`, mascotSvg(mascot, state, light));
      files.set(`${assets}/${name}.imageset/${name}-dark.svg`, mascotSvg(mascot, state, dark));
    }
  }

  files.set(
    `${GENERATED}/${language}.lproj/Localizable.strings`,
    // The widget's own lines are plain text; the guide the app shows in Settings is a group and stays out.
    Object.entries(edition.strings)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      .map(([key, value]) => `${quoted(key)} = ${quoted(value)};\n`)
      .join(''),
  );
  // A count in its plural forms, which iOS picks by the language's rules.
  files.set(
    `${GENERATED}/${language}.lproj/Localizable.stringsdict`,
    plist.build(
      Object.fromEntries(
        Object.entries(edition.strings).flatMap(([key, value]) => {
          const plural = PluralSchema.safeParse(value);
          return plural.success ? [[key, stringsdictPlural(plural.data)]] : [];
        }),
      ),
    ),
  );

  // Xcode copies the extension's resources flat into its bundle, so a font is named by its file.
  const fonts = edition.fontFiles.map((file) => basename(file));
  for (const file of edition.fontFiles)
    files.set(`${GENERATED}/${basename(file)}`, readFileSync(file));
  files.set(`${GENERATED}/widget-snapshot.example.json`, readFileSync(edition.exampleSnapshot));

  const { word, ui } = tokens.fontFamilies;
  files.set(
    'Info.plist',
    plist.build({
      CFBundleDevelopmentRegion: language,
      CFBundleDisplayName: config.displayName,
      CFBundleLocalizations: [language],
      NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' },
      UIAppFonts: fonts,
      SLOVOAppGroup: edition.appGroup,
      SLOVOURLScheme: edition.scheme,
      SLOVOEditionId: config.id,
      // The widget extension offers the lock-screen families only while the Edition's switch is 'on'.
      SLOVOLockScreenWidget: config.featureSwitches.lockScreenWidget === 'on',
      // The Widget Quiz is in the gallery only while its switch is 'on'.
      SLOVOWidgetQuiz: config.featureSwitches.widgetQuiz === 'on',
      ...(word === undefined ? {} : { SLOVOWordFont: word }),
      ...(ui === undefined ? {} : { SLOVOUIFont: ui }),
    }),
  );
  return files;
}

/**
 * Writes the widget extension's Edition files into its folder, replacing
 * those of an earlier prebuild, so no other Edition's file stays behind.
 */
export function writeWidgetExtension(widgetDir: string, edition: WidgetEdition): void {
  rmSync(join(widgetDir, GENERATED), { recursive: true, force: true });
  for (const [path, contents] of widgetExtensionFiles(edition)) {
    const file = join(widgetDir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, contents);
  }
}
