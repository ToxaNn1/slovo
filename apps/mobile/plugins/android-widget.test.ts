import { mkdtempSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadDecor } from '@slovo/core';
import { FONTS_DIR } from '@slovo/language-pack/edition';
import { designTokens } from '@slovo/ui/tokens';
import { describe, expect, it } from 'vitest';

import { strings, ukrainianFolder } from '../src/test-support';

import {
  type AndroidWidgetEdition,
  androidWidgetFiles,
  writeAndroidWidget,
} from './android-widget';

const font = (family: string, weight: number, name: string) => ({
  family,
  weight,
  file: join(ukrainianFolder.dir, FONTS_DIR, name),
});
const picture = (name: string) => join(ukrainianFolder.dir, 'assets/widget-preview', name);

/** The UA Edition as the prebuild hands it to Android's widget. */
const ukrainian: AndroidWidgetEdition = {
  config: ukrainianFolder.config,
  scheme: 'slovo',
  appGroup: 'group.app.slovo.uk',
  strings: strings.widget,
  tokens: designTokens(ukrainianFolder.read('tokens')),
  mascot: loadDecor(ukrainianFolder.read('decor')).mascot,
  fontFiles: [],
  exampleSnapshot: ukrainianFolder.path('widgetSnapshotExample'),
  fonts: [
    font('Onest', 400, 'android/Onest-Regular.ttf'),
    font('Onest', 500, 'android/Onest-Medium.ttf'),
    font('Onest', 700, 'android/Onest-Bold.ttf'),
    font('Unbounded', 800, 'Unbounded-ExtraBold.ttf'),
    font('Unbounded', 900, 'Unbounded-Black.ttf'),
  ],
  preview: { light: picture('light.png'), dark: picture('dark.png') },
};

const text = (files: Map<string, string | Buffer>, path: string) => {
  const contents = files.get(path);
  if (contents === undefined)
    throw new Error(`No file ${path} among ${[...files.keys()].join(', ')}`);
  return contents.toString();
};

describe("the resources of Android's widget", () => {
  const files = androidWidgetFiles(ukrainian);
  const values = text(files, 'values/slovo_widget.xml');
  const night = text(files, 'values-night/slovo_widget.xml');

  it("take the Edition's colours, those of the dark Theme at night", () => {
    expect(values).toContain('<color name="slovo_widget_background">#FFFFFBF5</color>');
    expect(night).toContain('<color name="slovo_widget_background">#FF221714</color>');
    // The dark Theme's second line is its ink at 85%, as on iOS.
    expect(values).toContain('<color name="slovo_widget_ink_secondary">#FF4A3E38</color>');
    expect(night).toContain('<color name="slovo_widget_ink_secondary">#D9FFF4E6</color>');
    const names = (xml: string) =>
      [...xml.matchAll(/<color name="(\w+)"/g)].map(([, name]) => name);
    expect(names(night)).toStrictEqual(names(values));
  });

  it("take the Edition's id, its language, the scheme and the texts, the streak in its plural forms", () => {
    for (const [name, value] of [
      ['edition_id', 'uk'],
      ['locale', 'uk-UA'],
      ['scheme', 'slovo'],
      ['name', 'Рідкісне слово'],
      ['all_entries', 'РІДКІСНЕ СЛОВО'],
      ['open_app', 'Відкрий SLOVO'],
      ['tap_to_listen', 'Торкнись, щоб послухати'],
    ] as const) {
      expect(values).toContain(
        `<string name="slovo_widget_${name}" translatable="false">${value}</string>`,
      );
    }
    expect(values).toContain('<item quantity="few">{count} дні</item>');
  });

  it('escape a text for Android', () => {
    const widget = { ...strings.widget, galleryDescription: "Слова з пам'яті." };
    const escaped = androidWidgetFiles({ ...ukrainian, strings: widget });
    expect(text(escaped, 'values/slovo_widget.xml')).toContain("Слова з пам\\'яті.");
  });

  it('name each face by the family and the nearest weight, under the name the app gives the font', () => {
    expect(values).toContain(
      '<item name="slovo_widget_headline" type="font">@font/unbounded_black</item>',
    );
    // The Edition here has no Onest of 600: the nearest is taken.
    expect(values).toMatch(/slovo_widget_label" type="font">@font\/onest_(medium|bold)</);
    expect(files.get('font/unbounded_black.ttf')).toStrictEqual(
      readFileSync(join(ukrainianFolder.dir, FONTS_DIR, 'Unbounded-Black.ttf')),
    );
    expect(() => androidWidgetFiles({ ...ukrainian, fonts: [] })).toThrow('no word font');
  });

  it("draw the mark in the widget's colours and the Mascot in the ink of each Theme", () => {
    const mark = text(files, 'drawable/slovo_widget_mark.xml');
    expect(mark).toContain(
      'android:pathData="M10,27 L90,9 L90,91 L10,73 Z" android:fillColor="@color/slovo_widget_accent"',
    );
    expect(mark).toMatch(
      /strokeColor="@color\/slovo_widget_mark_letter" android:strokeWidth="11.5"/,
    );

    const [light, dark] = ['drawable', 'drawable-night'].map((folder) =>
      text(files, `${folder}/slovo_widget_mascot.xml`),
    );
    expect(light).toContain('android:width="76dp"');
    expect(light).toContain('android:fillColor="#140C0A"');
    expect(light).toContain('android:fillAlpha="0.22"');
    // The Mascot's pupils keep their own near-black; its hat takes the Theme's ink.
    expect(dark).toContain(
      'android:pathData="M8 44 L30 46 L30 66 L8 68 Z" android:fillColor="#FFF4E6"',
    );
    expect(text(files, 'drawable/slovo_widget_mascot_sleeps.xml')).toContain('strokeWidth="4.5"');
  });

  it('leave the place of the Mascot empty in an Edition without one', () => {
    const without = androidWidgetFiles({ ...ukrainian, mascot: undefined });
    expect(text(without, 'drawable/slovo_widget_mascot.xml')).toContain('<shape');
  });

  it("carry the widget's picture in each appearance", () => {
    expect(files.get('drawable-nodpi/slovo_widget_preview.png')).toStrictEqual(
      readFileSync(picture('light.png')),
    );
    expect(files.get('drawable-night-nodpi/slovo_widget_preview.png')).toStrictEqual(
      readFileSync(picture('dark.png')),
    );
  });

  it('take the place of an earlier prebuild', () => {
    const folder = join(mkdtempSync(join(tmpdir(), 'android-widget-')), 'res');
    mkdirSync(folder);
    writeFileSync(join(folder, 'old.xml'), '');
    writeAndroidWidget(folder, ukrainian);
    expect(existsSync(join(folder, 'old.xml'))).toBe(false);
    expect(readFileSync(join(folder, 'values/slovo_widget.xml'), 'utf8')).toBe(values);
  });
});
