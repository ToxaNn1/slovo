import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';

import { XML } from 'expo/config-plugins';
import { type Plural, PluralSchema } from '@slovo/contracts';

import { type WidgetEdition, widgetExtensionFiles } from './widget-extension';

/** A font file Android draws with, by the family and the weight it names inside. */
export interface AndroidFont {
  readonly family: string;
  readonly weight: number;
  readonly file: string;
}

/** What Android's Word widget takes from the Edition at build time. */
export interface AndroidWidgetEdition extends WidgetEdition {
  readonly fonts: readonly AndroidFont[];
  /** The picture of the widget the system's list of widgets shows, in each appearance. */
  readonly preview: { readonly light: string; readonly dark: string };
}

type Appearance = 'light' | 'dark';

/** The colours the widget draws with, by their colour sets of iOS's widget on the «Тло» Авто. */
const COLORS = {
  background: 'background',
  empty_background: 'emptyBackground',
  ink: 'ink',
  ink_secondary: 'inkSecondary',
  mute: 'mute',
  border: 'border',
  edge: 'edge',
  accent: 'accent',
  on_accent: 'onAccent',
  mark_letter: 'markLetter',
} as const;

/** The widget's lines, by their keys in the Edition's `widget` strings. */
const TEXTS = {
  name: 'galleryName',
  description: 'galleryDescription',
  all_entries: 'allEntries',
  pinned: 'pinned',
  open_app: 'openApp',
  tap_to_listen: 'tapToListen',
  example: 'example',
  listen: 'listen',
  word_of_the_day_seen: 'wordOfTheDaySeen',
} as const;

/** The widget's faces: the family and the weight each asks for, as iOS's `EntryView` does. */
const FACES = {
  headline: ['word', 900],
  sticker: ['word', 800],
  label: ['ui', 600],
  second_line: ['ui', 500],
  example: ['ui', 400],
} as const;

/** The art, by its SVG of iOS's asset catalog, and its width in the widget. */
const MASCOTS = { mascot: ['mascot', 76], mascot_sleeps: ['mascotSleeps', 90] } as const;

const ASSETS = 'Generated/Assets.xcassets';
const HEADER = '<?xml version="1.0" encoding="utf-8"?>\n';
const VECTOR = 'xmlns:android="http://schemas.android.com/apk/res/android"';

interface ColorSet {
  readonly colors: readonly {
    readonly appearances?: unknown;
    readonly color: { readonly components: Record<'red' | 'green' | 'blue' | 'alpha', string> };
  }[];
}

/** A colour of an asset catalog as Android writes it: `#AARRGGBB`. */
function androidColor({ color }: ColorSet['colors'][number]): string {
  const { red, green, blue, alpha } = color.components;
  return `#${[alpha, red, green, blue]
    .map((channel) =>
      Math.round(Number(channel) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

/** The attributes of an SVG element. */
const attributesOf = (element: string): Record<string, string> =>
  Object.fromEntries(
    [...element.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name = '', value = '']) => [name, value]),
  );

/** An SVG shape as a vector drawable's path; `paint` replaces the shape's own colour. */
function vectorPath(element: string, paint?: string): string {
  const { points, d, fill, stroke, ...rest } = attributesOf(element);
  const data = points === undefined ? d : `M${points.replaceAll(' ', ' L')} Z`;
  if (data === undefined) throw new Error(`Not a path or a polygon: ${element}`);
  const attributes: Record<string, string | undefined> =
    stroke === undefined
      ? { fillColor: paint ?? fill, fillAlpha: rest['fill-opacity'] }
      : {
          strokeColor: paint ?? stroke,
          strokeAlpha: rest['stroke-opacity'],
          strokeWidth: rest['stroke-width'],
          strokeLineCap: rest['stroke-linecap'],
          strokeLineJoin: rest['stroke-linejoin'],
        };
  const painted = Object.entries(attributes)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` android:${name}="${value ?? ''}"`)
    .join('');
  return `  <path android:pathData="${data}"${painted} />\n`;
}

const shapesOf = (svg: string): string[] => svg.match(/<(?:path|polygon) [^>]*>/g) ?? [];

/** Shapes drawn in an SVG's box as a vector drawable `width` dp wide. */
function vectorDrawable(svg: string, width: number, paths: string): string {
  const box = attributesOf(/<svg [^>]*>/.exec(svg)?.[0] ?? '');
  const [viewWidth, viewHeight] = [Number(box['width']), Number(box['height'])];
  const height = Number(((width * viewHeight) / viewWidth).toFixed(2));
  return `${HEADER}<vector ${VECTOR}
  android:width="${String(width)}dp"
  android:height="${String(height)}dp"
  android:viewportWidth="${String(viewWidth)}"
  android:viewportHeight="${String(viewHeight)}">
${paths}</vector>
`;
}

/** A font's resource name, the one the `expo-font` config plugin gives the same file in the app. */
const fontResource = (file: string): string =>
  basename(file, extname(file))
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');

/**
 * The files the prebuild writes into the widget module's generated resources,
 * by path in that folder: the colours of «Авто» with their night values, the
 * SLOVO mark and the Mascot as vector drawables, the widget's strings, its
 * faces with their font files, and its picture for the list of widgets. The
 * colours and the art are those of iOS's widget (`widgetExtensionFiles`), so
 * the two never part. None of them is kept in git.
 */
export function androidWidgetFiles(edition: AndroidWidgetEdition): Map<string, string | Buffer> {
  const ios = widgetExtensionFiles(edition);
  const asset = (path: string) => ios.get(`${ASSETS}/${path}`)?.toString();
  const files = new Map<string, string | Buffer>();

  const colors = (appearance: Appearance) =>
    Object.entries(COLORS).map(([name, token]) => {
      const set = JSON.parse(asset(`${token}Auto.colorset/Contents.json`) ?? '') as ColorSet;
      const [light, dark = light] = set.colors;
      const color = appearance === 'light' ? light : dark;
      if (color === undefined) throw new Error(`The widget has no colour ${token}`);
      return `  <color name="slovo_widget_${name}">${androidColor(color)}</color>\n`;
    });

  const text = (name: string, value: string) =>
    `  <string name="slovo_widget_${name}" translatable="false">${XML.escapeAndroidString(value)}</string>\n`;
  const plural = (name: string, forms: Plural) =>
    `  <plurals name="slovo_widget_${name}">\n${Object.entries(forms)
      .flatMap(([quantity, form]) =>
        form === undefined
          ? []
          : [`    <item quantity="${quantity}">${XML.escapeAndroidString(form)}</item>\n`],
      )
      .join('')}  </plurals>\n`;

  const faces = Object.entries(FACES).map(([name, [role, weight]]) => {
    const [nearest] = edition.fonts
      .filter(({ family }) => family === edition.tokens.fontFamilies[role])
      .toSorted((a, b) => Math.abs(a.weight - weight) - Math.abs(b.weight - weight));
    if (nearest === undefined) throw new Error(`The Edition has no ${role} font for its widget`);
    const resource = fontResource(nearest.file);
    files.set(`font/${resource}${extname(nearest.file)}`, readFileSync(nearest.file));
    return `  <item name="slovo_widget_${name}" type="font">@font/${resource}</item>\n`;
  });

  files.set(
    'values/slovo_widget.xml',
    [
      HEADER,
      '<resources>\n',
      ...colors('light'),
      text('edition_id', edition.config.id),
      text('scheme', edition.scheme),
      text('locale', edition.config.locale),
      ...Object.entries(TEXTS).map(([name, key]) => text(name, edition.strings[key])),
      plural('streak_days', PluralSchema.parse(edition.strings.streakDays)),
      ...faces,
      '</resources>\n',
    ].join(''),
  );
  files.set(
    'values-night/slovo_widget.xml',
    [HEADER, '<resources>\n', ...colors('dark'), '</resources>\n'].join(''),
  );

  const wedge = asset('markWedge.imageset/markWedge.svg') ?? '';
  const letter = asset('markLetter.imageset/markLetter.svg') ?? '';
  files.set(
    'drawable/slovo_widget_mark.xml',
    vectorDrawable(
      wedge,
      18,
      [
        ...shapesOf(wedge).map((shape) => vectorPath(shape, '@color/slovo_widget_accent')),
        ...shapesOf(letter).map((shape) => vectorPath(shape, '@color/slovo_widget_mark_letter')),
      ].join(''),
    ),
  );
  for (const [name, [image, width]] of Object.entries(MASCOTS)) {
    for (const [folder, appearance] of [
      ['drawable', 'light'],
      ['drawable-night', 'dark'],
    ] as const) {
      const svg = asset(`${image}.imageset/${image}-${appearance}.svg`);
      // An Edition without a Mascot: a picture of no size, which takes no room.
      const drawable =
        svg === undefined
          ? `${HEADER}<shape ${VECTOR} />\n`
          : vectorDrawable(
              svg,
              width,
              shapesOf(svg)
                .map((shape) => vectorPath(shape))
                .join(''),
            );
      files.set(`${folder}/slovo_widget_${name}.xml`, drawable);
    }
  }

  files.set('drawable-nodpi/slovo_widget_preview.png', readFileSync(edition.preview.light));
  files.set('drawable-night-nodpi/slovo_widget_preview.png', readFileSync(edition.preview.dark));
  return files;
}

/** Writes the widget's Edition resources into `resDir`, in place of an earlier prebuild's. */
export function writeAndroidWidget(resDir: string, edition: AndroidWidgetEdition): void {
  rmSync(resDir, { recursive: true, force: true });
  for (const [path, contents] of androidWidgetFiles(edition)) {
    const file = join(resDir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, contents);
  }
}
