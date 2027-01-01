/**
 * The OTA workflow's checks (`.github/workflows/ota-update.yml`, ADR 0167). Before any EAS call, `checkInputs` parses the run's inputs once and
 * refuses an unknown action or channel, a bad Rollout share, update group or
 * Deployment address. For a new update, `otaPlan` then refuses a `production`
 * publish against any address but the production Deployment's.
 *
 * Run by the workflow after `pnpm install` with the inputs in the
 * environment: `tsx ota-plan.ts inputs` checks the inputs alone;
 * `tsx ota-plan.ts publish` also plans a new update and writes the plan to
 * `$GITHUB_OUTPUT`; `tsx ota-plan.ts platforms` matches the update to each
 * platform's newest build on the channel (`platformsPlan`) and writes the
 * platforms it reaches.
 */
import { appendFileSync } from 'node:fs';
import { argv, env, exit, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';

import { UpdateChannelSchema, type UpdateChannel } from '@slovo/contracts';

const ACTIONS = ['publish', 'widen', 'promote'] as const;

/**
 * A Deployment address: https, a host, an optional port and path, and no
 * space or control character, so it cannot forge a line of `$GITHUB_OUTPUT`.
 */
const ADDRESS = /^https:\/\/[A-Za-z0-9.-]+(?::[0-9]+)?(?:\/[A-Za-z0-9._~%/-]*)?$/;

/** The workflow's inputs, as text, as GitHub hands them over. */
export interface OtaInputs {
  action: string;
  channel: string;
  rollout: string;
  updateGroup: string;
  message: string;
  /** The Deployment address a new update is built against; empty means the production Deployment. */
  deploymentAddress: string;
  /** The platform a new update or a promotion is for: all, ios or android. */
  platform: string;
}

/** The checked inputs of a new update. */
export interface OtaPublish {
  action: 'publish';
  channel: UpdateChannel;
  /** Without a trailing slash; undefined means the production Deployment. */
  deploymentAddress: string | undefined;
  platform: PlatformChoice;
}

/** The checked inputs of a run: a new update, a published update group to promote, or one to widen. */
export type OtaRequest =
  | OtaPublish
  | { action: 'promote'; channel: UpdateChannel; platform: PlatformChoice }
  | { action: 'widen'; channel: UpdateChannel };

export interface OtaPlan {
  channel: UpdateChannel;
  address: string;
  /** Whether `address` is the production Deployment's; an update for any other carries no PostHog key (ADR 0168). */
  production: boolean;
}

export type OtaCheck = { ok: true; request: OtaRequest } | { ok: false; error: string };
export type OtaPlanCheck = { ok: true; plan: OtaPlan } | { ok: false; error: string };

/** The platforms one run publishes an update to, or republishes an update group to. */
export const PLATFORMS = ['ios', 'android'] as const;
export type Platform = (typeof PLATFORMS)[number];

/** The platform the owner names for a run: one of them, or every platform with a matching build. */
const PLATFORM_CHOICES = ['all', ...PLATFORMS] as const;
export type PlatformChoice = (typeof PLATFORM_CHOICES)[number];

function isOneOf<T extends string>(options: readonly T[], value: string): value is T {
  return options.some((option) => option === value);
}

function withoutTrailingSlash(address: string): string {
  return address.replace(/\/+$/, '');
}

export function checkInputs(inputs: OtaInputs): OtaCheck {
  const { action, rollout, updateGroup, message } = inputs;
  if (!isOneOf(ACTIONS, action)) {
    return { ok: false, error: `The action is "${action}": expected publish, widen or promote` };
  }
  const channel = UpdateChannelSchema.safeParse(inputs.channel);
  if (!channel.success) {
    return {
      ok: false,
      error: `The channel is "${inputs.channel}": expected ${UpdateChannelSchema.options.join(' or ')}`,
    };
  }
  if (!/^[0-9]+$/.test(rollout) || Number(rollout) < 1 || Number(rollout) > 100) {
    return {
      ok: false,
      error: `The Rollout share is "${rollout}": expected a whole number from 1 to 100`,
    };
  }
  const platform = inputs.platform;
  if (!isOneOf(PLATFORM_CHOICES, platform)) {
    return {
      ok: false,
      error: `The platform is "${platform}": expected all, ios or android`,
    };
  }
  const given = withoutTrailingSlash(inputs.deploymentAddress);
  if (given !== '' && !ADDRESS.test(given)) {
    return {
      ok: false,
      error: `The Deployment address is ${JSON.stringify(given)}: expected an https:// address`,
    };
  }
  if (action === 'publish') {
    if (updateGroup !== '') {
      return { ok: false, error: 'A new update takes no update group: widen or promote takes one' };
    }
    if (message === '') return { ok: false, error: 'A new update needs a message' };
    return {
      ok: true,
      request: {
        action,
        channel: channel.data,
        deploymentAddress: given === '' ? undefined : given,
        platform,
      },
    };
  }
  if (!/^[0-9a-f-]+$/.test(updateGroup)) {
    return {
      ok: false,
      error: `The update group is "${updateGroup}": ${action} needs an update group id`,
    };
  }
  if (given !== '') {
    return {
      ok: false,
      error: 'A promotion or a widening builds nothing, so it takes no Deployment address',
    };
  }
  if (action === 'promote' && channel.data !== 'production') {
    return {
      ok: false,
      error:
        'A promotion republishes a beta update group to production: choose the channel production',
    };
  }
  if (action === 'widen') {
    if (platform !== 'all') {
      return {
        ok: false,
        error: 'A widening changes the whole update group, so it takes no platform: choose all',
      };
    }
    return { ok: true, request: { action, channel: channel.data } };
  }
  return { ok: true, request: { action, channel: channel.data, platform } };
}

/** The plan of a new update, given the production Deployment's address from the EAS environment. */
export function otaPlan(request: OtaPublish, productionAddressText: string): OtaPlanCheck {
  const productionAddress = withoutTrailingSlash(productionAddressText);
  if (!ADDRESS.test(productionAddress)) {
    return {
      ok: false,
      error: `The production Deployment's address is ${JSON.stringify(productionAddress)}: expected an https:// address`,
    };
  }
  const address = request.deploymentAddress ?? productionAddress;
  const production = address === productionAddress;
  if (request.channel === 'production' && !production) {
    return {
      ok: false,
      error: `The channel production takes only the production Deployment's address, not "${address}"`,
    };
  }
  return { ok: true, plan: { channel: request.channel, address, production } };
}

/** What EAS says of one platform, read by the workflow. */
export interface PlatformReading {
  /** The runtime version of the platform's newest finished build on the channel; undefined when it has none. */
  build: string | undefined;
  /** The runtime version of the update for the platform; undefined when the update group holds none. */
  update: string | undefined;
}

export type PlatformsCheck =
  | {
      ok: true;
      /** The `--platform` of `eas update` and `eas update:republish`. */
      platform: Platform | 'all';
      platforms: Platform[];
      /** One line per platform skipped. */
      notices: string[];
    }
  | { ok: false; error: string };

/** A runtime version as EAS gives it: a fingerprint hash or a plain version, nothing that can forge a log line. */
const RUNTIME_VERSION = /^[A-Za-z0-9._-]+$/;

/**
 * The platforms an update reaches: each chosen platform whose newest build on
 * the channel has the update's runtime version. A platform not chosen, with no
 * build, or with no update in the group, is skipped with a notice; a chosen
 * platform's build of another runtime version refuses the whole run, so
 * nothing is published.
 */
export function platformsPlan(
  channel: UpdateChannel,
  choice: PlatformChoice,
  readings: Record<Platform, PlatformReading>,
): PlatformsCheck {
  const platforms: Platform[] = [];
  const notices: string[] = [];
  let built = false;
  for (const platform of PLATFORMS) {
    if (choice !== 'all' && choice !== platform) {
      notices.push(`${platform} skipped: the run is for ${choice} only`);
      continue;
    }
    const { build, update } = readings[platform];
    for (const version of [build, update]) {
      if (version !== undefined && !RUNTIME_VERSION.test(version)) {
        return {
          ok: false,
          error: `A ${platform} runtime version is ${JSON.stringify(version)}: expected a plain version`,
        };
      }
    }
    if (build !== undefined) built = true;
    if (build === undefined) {
      notices.push(`${platform} skipped: no finished ${platform} build on the channel ${channel}`);
    } else if (update === undefined) {
      notices.push(`${platform} skipped: the update has no ${platform} runtime version`);
    } else if (update !== build) {
      return {
        ok: false,
        error: `The update’s ${platform} runtime version ${update} does not match the newest ${platform} build on ${channel} (${build}); nothing is published`,
      };
    } else {
      platforms.push(platform);
    }
  }
  const [only, ...others] = platforms;
  if (only === undefined) {
    return {
      ok: false,
      error: built
        ? `No platform’s newest build on the channel ${channel} has an update in the group; nothing is published`
        : `No platform has a finished build on the channel ${channel}; nothing is published`,
    };
  }
  return { ok: true, platform: others.length === 0 ? only : 'all', platforms, notices };
}

function reading(text: string | undefined): string | undefined {
  return text === undefined || text === '' ? undefined : text;
}

function write(lines: string): void {
  const output = env['GITHUB_OUTPUT'];
  if (output === undefined || output === '') stdout.write(lines);
  else appendFileSync(output, lines);
}

function refuse(error: string): never {
  stdout.write(`::error::${error}\n`);
  exit(1);
}

function main(mode: string | undefined): void {
  const check = checkInputs({
    action: env['ACTION'] ?? '',
    channel: env['CHANNEL'] ?? '',
    rollout: env['ROLLOUT'] ?? '',
    updateGroup: env['UPDATE_GROUP'] ?? '',
    message: env['MESSAGE'] ?? '',
    deploymentAddress: env['DEPLOYMENT_ADDRESS'] ?? '',
    platform: env['PLATFORM_CHOICE'] ?? '',
  });
  if (!check.ok) refuse(check.error);
  if (mode === 'inputs') return;
  const { request } = check;
  if (mode === 'platforms') {
    if (request.action === 'widen') refuse('A widening matches no platforms');
    const planned = platformsPlan(request.channel, request.platform, {
      ios: { build: reading(env['BUILD_IOS']), update: reading(env['UPDATE_IOS']) },
      android: { build: reading(env['BUILD_ANDROID']), update: reading(env['UPDATE_ANDROID']) },
    });
    if (!planned.ok) refuse(planned.error);
    for (const notice of planned.notices) stdout.write(`::notice::${notice}\n`);
    write(`platform=${planned.platform}\nplatforms=${planned.platforms.join(' ')}\n`);
    return;
  }
  if (mode !== 'publish') {
    refuse(`The mode is "${mode ?? ''}": expected inputs, publish or platforms`);
  }
  if (request.action !== 'publish') refuse(`A ${request.action} plans no new update`);
  const planned = otaPlan(request, env['PRODUCTION_ADDRESS'] ?? '');
  if (!planned.ok) refuse(planned.error);
  const { plan } = planned;
  write(`address=${plan.address}\nproduction=${String(plan.production)}\n`);
}

if (argv[1] === fileURLToPath(import.meta.url)) main(argv[2]);
