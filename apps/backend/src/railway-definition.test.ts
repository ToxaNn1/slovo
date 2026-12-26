import { describe, expect, it } from 'vitest';

import railway from '../../../.railway/railway';

type Context = Parameters<typeof railway>[0];
type Definition = Awaited<ReturnType<typeof railway>>;

/** The Railway project `.railway/railway.ts` declares for an environment (ADR 0103). */
async function projectIn(environment: string): Promise<Definition> {
  const context: Context = {
    environment,
    environmentName: environment,
    isEnvironment: (name) => name === environment,
    randomString: () => 'random',
    shared: {},
  };
  return railway(context, (name, definition) => ({ name, ...definition }));
}

/** Each service the project declares, by name, as Railway is given it. */
function servicesOf(definition: Definition) {
  return new Map(
    (definition.resources ?? []).flatMap((resource) =>
      'type' in resource && resource.type === 'service'
        ? [[resource.name, JSON.parse(JSON.stringify(resource)) as ServiceShape] as const]
        : [],
    ),
  );
}

interface ServiceShape {
  readonly build?: unknown;
  readonly deploy?: {
    cronSchedule?: string;
    sleepApplication?: boolean;
    healthcheckPath?: string;
    limitOverride?: { containers?: { cpu?: number; memoryBytes?: number } };
  };
  readonly variables?: Record<string, { type?: string; value?: string } | string>;
  readonly networking?: { customDomains?: Record<string, unknown> };
}

describe('the Railway project file', () => {
  it('declares the Staging Deployment: the backend alone, with no Cron service', async () => {
    const services = servicesOf(await projectIn('staging'));

    expect([...services.keys()]).toEqual(['backend']);
    expect([...services.values()].filter((service) => service.deploy?.cronSchedule)).toEqual([]);
  });

  it('lets the Staging Deployment sleep, on its own domain', async () => {
    const backend = servicesOf(await projectIn('staging')).get('backend');

    expect(backend?.deploy?.sleepApplication).toBe(true);
    expect(Object.keys(backend?.networking?.customDomains ?? {})).toEqual(['staging.slovoapp.org']);
  });

  it('runs the Staging Deployment with Analytics off and Sentry environment `staging`', async () => {
    const variables = servicesOf(await projectIn('staging')).get('backend')?.variables ?? {};

    expect(JSON.stringify(variables['DEPLOYMENT'])).toContain('"staging"');
    expect(Object.keys(variables).filter((name) => name.startsWith('POSTHOG_'))).toEqual([]);
    expect(Object.keys(variables).filter((name) => name.startsWith('R2_'))).toEqual([]);
  });

  it('keeps the Deployment: the backend awake, its four Cron services and studio-render', async () => {
    const services = servicesOf(await projectIn('production'));

    expect([...services.keys()]).toEqual([
      'backend',
      'alerts',
      'quote-check',
      'recordings',
      'backup',
      'studio-render',
    ]);
    expect(services.get('backend')?.deploy?.sleepApplication).toBeUndefined();
    expect(services.get('backend')?.variables?.['DEPLOYMENT']).toBeUndefined();
  });

  it('runs studio-render asleep when idle, from its own image, healthy on /health at 8790', async () => {
    const render = servicesOf(await projectIn('production')).get('studio-render');

    expect(render?.deploy?.sleepApplication).toBe(true);
    expect(render?.deploy?.cronSchedule).toBeUndefined();
    expect(render?.deploy?.healthcheckPath).toBe('/health');
    expect(JSON.stringify(render?.build)).toContain('studio-render.Dockerfile');
    expect(render?.variables?.['PORT']).toEqual({ type: 'literal', value: '8790' });
    expect(Object.keys(render?.variables ?? {}).toSorted()).toEqual([
      'PORT',
      'STUDIO_RENDER_SECRET',
    ]);
  });

  it("gives studio-render the backend's STUDIO_RENDER_SECRET, not a value of its own", async () => {
    const render = servicesOf(await projectIn('production')).get('studio-render');

    expect(render?.variables?.['STUDIO_RENDER_SECRET']).toEqual({
      type: 'reference',
      resource: 'service.backend',
      output: 'STUDIO_RENDER_SECRET',
    });
  });

  it('keeps every studio variable the backend reads, with no value in the repository', async () => {
    const variables = servicesOf(await projectIn('production')).get('backend')?.variables ?? {};
    const studio = Object.fromEntries(
      Object.entries(variables).filter(([name]) => name.startsWith('STUDIO_')),
    );

    expect(Object.keys(studio).toSorted()).toEqual([
      'STUDIO_ANTHROPIC_API_KEY',
      'STUDIO_HOST',
      'STUDIO_PASSWORD_HASH',
      'STUDIO_RENDER_SECRET',
      'STUDIO_RENDER_URL',
      'STUDIO_TELEGRAM_GROUP_ID',
    ]);
    for (const value of Object.values(studio)) expect(value).toEqual({ type: 'preserve' });
  });

  it("keeps the backend's Android app fingerprints, with no value in the repository", async () => {
    const variables = servicesOf(await projectIn('production')).get('backend')?.variables ?? {};

    expect(variables['ANDROID_CERT_FINGERPRINTS']).toEqual({ type: 'preserve' });
  });

  it('keeps the studio out of the Staging Deployment', async () => {
    const services = servicesOf(await projectIn('staging'));
    const variables = services.get('backend')?.variables ?? {};

    expect(services.has('studio-render')).toBe(false);
    expect(Object.keys(variables).filter((name) => name.startsWith('STUDIO_'))).toEqual([]);
  });

  it('runs the Recordings service on 2 vCPU and 5 GB, the size its generator needs', async () => {
    const recordings = servicesOf(await projectIn('production')).get('recordings');

    expect(recordings?.deploy?.limitOverride).toEqual({
      containers: { cpu: 2, memoryBytes: 5 * 1024 ** 3 },
    });
  });

  it('backs the database up once a day from its own image, into a bucket of its own', async () => {
    const backup = servicesOf(await projectIn('production')).get('backup');

    expect(backup?.deploy?.cronSchedule).toBe('30 1 * * *');
    expect(JSON.stringify(backup?.build)).toContain('backup.Dockerfile');
    for (const name of [
      'BACKUP_R2_BUCKET',
      'BACKUP_R2_ACCESS_KEY_ID',
      'BACKUP_R2_SECRET_ACCESS_KEY',
    ])
      expect(backup?.variables?.[name]).toEqual({ type: 'preserve' });
    expect(backup?.variables?.['R2_BUCKET']).toBeUndefined();
  });
});
