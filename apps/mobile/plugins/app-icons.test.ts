import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openAppConfig } from '@slovo/language-pack/edition';
import { describe, expect, it } from 'vitest';

import { alternateIconBuildSettings, alternateIconSets, readAppIcons } from './app-icons';

const REPO_DIR = join(import.meta.dirname, '../../..');
const app = openAppConfig(REPO_DIR);

describe('the app icons', () => {
  it('has every icon the list names drawn, at 1024 and as a preview, the default as the app icon', () => {
    const { list, icons } = readAppIcons(app.path('appIcons'));

    expect(icons.map(({ id }) => id)).toEqual([
      'red',
      'dark',
      'light',
      'rupor',
      'ochre',
      'malachite',
      'cornflower',
      'periwinkle',
      'mallow',
    ]);
    expect(list.default).toBe('red');
  });

  it('fails when an icon the list names is not drawn', () => {
    const dir = mkdtempSync(join(tmpdir(), 'app-icons-'));
    const source = join(REPO_DIR, 'editions/uk/assets/app-icons');
    writeFileSync(
      join(dir, 'app-icons.json'),
      JSON.stringify({
        default: 'red',
        icons: [
          { id: 'red', mark: { background: '#FF3B2F', wedge: '#140C0A', letter: '#FF3B2F' } },
          { id: 'ochre', mark: { background: '#F2A71B', wedge: '#161005', letter: '#F2A71B' } },
        ],
      }),
    );
    copyFileSync(join(source, 'red.png'), join(dir, 'red.png'));
    copyFileSync(join(source, 'red-preview.png'), join(dir, 'red-preview.png'));
    copyFileSync(join(source, 'ochre.png'), join(dir, 'ochre.png'));

    expect(() => readAppIcons(join(dir, 'app-icons.json'))).toThrow(
      /ochre-preview\.png is missing/,
    );

    // A picture of the wrong size fails as well.
    copyFileSync(join(source, 'ochre.png'), join(dir, 'ochre-preview.png'));
    expect(() => readAppIcons(join(dir, 'app-icons.json'))).toThrow(/is 1024×1024, not 276×276/);
  });
});

describe('the alternate icons in the native project', () => {
  const { list, icons } = readAppIcons(app.path('appIcons'));

  it('writes a set of each icon but the default one, which is the app icon itself', () => {
    const files = alternateIconSets(icons, list.default);

    expect([...files.keys()].filter((path) => path.endsWith('/icon.png'))).toEqual([
      'AppIcon-dark.appiconset/icon.png',
      'AppIcon-light.appiconset/icon.png',
      'AppIcon-rupor.appiconset/icon.png',
      'AppIcon-ochre.appiconset/icon.png',
      'AppIcon-malachite.appiconset/icon.png',
      'AppIcon-cornflower.appiconset/icon.png',
      'AppIcon-periwinkle.appiconset/icon.png',
      'AppIcon-mallow.appiconset/icon.png',
    ]);
    expect(JSON.parse(String(files.get('AppIcon-dark.appiconset/Contents.json')))).toMatchObject({
      images: [{ filename: 'icon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
    });
  });

  it('names them to Xcode, so it compiles them into the app', () => {
    expect(alternateIconBuildSettings(icons, list.default)).toEqual({
      ASSETCATALOG_COMPILER_ALTERNATE_APP_ICON_NAMES:
        '"AppIcon-dark AppIcon-light AppIcon-rupor AppIcon-ochre AppIcon-malachite AppIcon-cornflower AppIcon-periwinkle AppIcon-mallow"',
      ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS: 'YES',
    });
  });
});
