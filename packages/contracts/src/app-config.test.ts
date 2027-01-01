import { describe, expect, it } from 'vitest';

import {
  AppConfigSchema,
  AppIconsSchema,
  appReleaseProblems,
  DomainSchema,
  editionSite,
} from './app-config';
import { issuesOf } from './test-support';

const config = {
  name: 'Слово',
  scheme: 'slovo',
  bundleId: 'app.slovo.uk',
  appleTeamId: 'A1B2C3D4E5',
  appStoreConnectAppId: '6740000000',
  onGooglePlay: false,
  domain: 'slovo.app',
  icon: 'editions/uk/assets/icon.png',
  adaptiveIcon: {
    foreground: 'editions/uk/assets/android-icon-foreground.png',
    backgroundColor: '#FF3B2F',
    monochrome: 'editions/uk/assets/android-icon-monochrome.png',
  },
  notificationIcon: 'editions/uk/assets/notification-icon.png',
  appIcons: 'editions/uk/assets/app-icons/app-icons.json',
  splash: 'editions/uk/assets/splash.png',
  defaultEdition: 'uk',
  buildProfiles: {
    ios: { development: 'development', release: { beta: 'beta', production: 'production' } },
    android: { development: 'development', release: { beta: 'beta', production: 'production' } },
  },
};

describe('the app config', () => {
  it('reads the config and derives the App Group from the bundle id', () => {
    expect(AppConfigSchema.parse(config).appGroup).toBe('group.app.slovo.uk');
    expect(
      issuesOf(AppConfigSchema, { ...config, appleTeamId: '', appStoreConnectAppId: '' }),
    ).toEqual([]);
  });

  it('refuses a path outside the repository or with . or .. segments', () => {
    for (const icon of [
      '/etc/icon.png',
      '../icon.png',
      'editions/./icon.png',
      'editions/../icon.png',
      'a/..',
    ])
      expect(issuesOf(AppConfigSchema, { ...config, icon }), icon).toEqual([
        'icon: Expected a path relative to the repository root, without . or .. segments',
      ]);
    expect(issuesOf(AppConfigSchema, { ...config, icon: 'editions/uk/.icon.png' })).toEqual([]);
  });

  it('refuses a bundle id, Team ID or scheme of another form', () => {
    expect(issuesOf(AppConfigSchema, { ...config, bundleId: 'slovo' })).toHaveLength(1);
    expect(issuesOf(AppConfigSchema, { ...config, appleTeamId: 'a1b2c3d4e5' })).toHaveLength(1);
    expect(issuesOf(AppConfigSchema, { ...config, scheme: 'Slovo' })).toHaveLength(1);
  });
});

describe('a domain', () => {
  it('takes a lower-case domain and refuses any other', () => {
    expect(DomainSchema.safeParse('ridni-slova.com.ua').success).toBe(true);
    for (const domain of ['Slovo.app', 'slovo', '-slovo.app', 'slovo-.app', 'https://slovo.app'])
      expect(DomainSchema.safeParse(domain).success, domain).toBe(false);
  });
});

describe('the problems of a release build', () => {
  const parsed = AppConfigSchema.parse(config);

  it('finds none in a real config', () => {
    expect(appReleaseProblems(parsed)).toEqual([]);
    expect(appReleaseProblems({ ...parsed, domain: 'testing.app' })).toEqual([]);
    expect(appReleaseProblems({ ...parsed, domain: 'myexample.com' })).toEqual([]);
  });

  it('finds a placeholder domain and an empty Team ID', () => {
    expect(appReleaseProblems({ ...parsed, domain: 'slovo.example', appleTeamId: '' })).toEqual([
      {
        field: 'domain',
        message: '"slovo.example" is a placeholder: a release build needs the real domain',
      },
      {
        field: 'appleTeamId',
        message: 'Empty: a release build needs the Apple Team ID the app is signed with',
      },
    ]);
    for (const domain of ['example.com', 'www.example.org', 'app.test', 'localhost'])
      expect(appReleaseProblems({ ...parsed, domain }), domain).toHaveLength(1);
  });
});

describe('the site of an Edition', () => {
  it('is the Edition’s path on the domain', () => {
    expect(editionSite('slovo.app', 'uk')).toBe('https://slovo.app/uk');
  });
});

describe('the app icons', () => {
  const mark = { background: '#FF3B2F', wedge: '#140C0A', letter: '#FF3B2F' };

  it('reads icons of the mark and of the Mascot', () => {
    const icons = {
      default: 'red',
      icons: [
        { id: 'red', mark },
        { id: 'rupor', mascot: { background: '#FF3B2F', body: '#FFF4E6', ink: '#140C0A' } },
      ],
    };
    expect(AppIconsSchema.parse(icons).icons.map(({ id }) => id)).toEqual(['red', 'rupor']);
  });

  it('refuses a default it does not list, an id listed twice and a colour of another form', () => {
    expect(issuesOf(AppIconsSchema, { default: 'dark', icons: [{ id: 'red', mark }] })).toEqual([
      ': The default icon must be listed',
    ]);
    expect(
      issuesOf(AppIconsSchema, {
        default: 'red',
        icons: [
          { id: 'red', mark },
          { id: 'red', mark },
        ],
      }),
    ).toEqual([': Each icon id must be listed once']);
    expect(
      issuesOf(AppIconsSchema, {
        default: 'red',
        icons: [{ id: 'red', mark: { ...mark, wedge: 'red' } }],
      }),
    ).not.toEqual([]);
  });
});
