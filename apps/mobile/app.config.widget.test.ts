import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { compileModsAsync } from 'expo/config-plugins';
import { describe, expect, it } from 'vitest';

import { withAndroidWidget } from './app.config';

/** Runs the plugin's prebuild change on an Android project, and returns the app's strings it leaves. */
async function prebuild() {
  const projectRoot = mkdtempSync(join(tmpdir(), 'android-widget-'));
  const values = join(projectRoot, 'android/app/src/main/res/values');
  mkdirSync(values, { recursive: true });
  writeFileSync(
    join(values, 'strings.xml'),
    '<resources><string name="app_name">SLOVO</string></resources>',
  );
  const strings = {
    galleryName: 'Рідкісне слово',
    galleryDescription: "Слова з пам'яті.",
    openApp: 'Відкрий SLOVO',
  };
  const config = withAndroidWidget(
    { name: 'SLOVO', slug: 'slovo' },
    { config: { id: 'uk' }, scheme: 'slovo', strings },
  );
  await compileModsAsync(config, {
    projectRoot,
    platforms: ['android'],
    assertMissingModProviders: false,
  });
  return readFileSync(join(values, 'strings.xml'), 'utf8');
}

describe("Android's widget", () => {
  it("takes the Edition's id, the scheme and the texts from the app's strings", async () => {
    const xml = await prebuild();

    for (const [name, value] of [
      ['edition_id', 'uk'],
      ['scheme', 'slovo'],
      ['name', 'Рідкісне слово'],
      ['description', "Слова з пам\\'яті."],
      ['open_app', 'Відкрий SLOVO'],
    ] as const) {
      expect(xml).toContain(
        `<string name="slovo_widget_${name}" translatable="false">${value}</string>`,
      );
    }
    expect(xml).toContain('<string name="app_name">SLOVO</string>');
  });

  it('gets a string for each empty one its module declares', async () => {
    const xml = await prebuild();
    const module = join(import.meta.dirname, 'modules/widget/android/src/main/res/values');
    const declared = [
      ...readFileSync(join(module, 'edition.xml'), 'utf8').matchAll(/<string name="(\w+)"/g),
    ].map(([, name = '']) => name);

    expect(declared).toHaveLength(5);
    for (const name of declared) expect(xml).toContain(`name="${name}"`);
  });
});
