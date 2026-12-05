import { createHash, timingSafeEqual } from 'node:crypto';
import { BlockList, isIPv4, isIPv6 } from 'node:net';

import type { HttpBindings } from '@hono/node-server';
import type { Hono } from 'hono';

import { HEALTH_PATH, type AppEnv } from './app-env';

/**
 * Cloudflare's published ranges (cloudflare.com/ips, read 21.11.2026): the
 * addresses Railway's proxy sees when a request came through Cloudflare.
 */
const CLOUDFLARE = (() => {
  const ranges = new BlockList();
  for (const range of [
    '173.245.48.0/20',
    '103.21.244.0/22',
    '103.22.200.0/22',
    '103.31.4.0/22',
    '141.101.64.0/18',
    '108.162.192.0/18',
    '190.93.240.0/20',
    '188.114.96.0/20',
    '197.234.240.0/22',
    '198.41.128.0/17',
    '162.158.0.0/15',
    '104.16.0.0/13',
    '104.24.0.0/14',
    '172.64.0.0/13',
    '131.0.72.0/22',
  ]) {
    const [network = '', prefix] = range.split('/');
    ranges.addSubnet(network, Number(prefix), 'ipv4');
  }
  for (const range of [
    '2400:cb00::/32',
    '2606:4700::/32',
    '2803:f800::/32',
    '2405:b500::/32',
    '2405:8100::/32',
    '2a06:98c0::/29',
    '2c0f:f248::/32',
  ]) {
    const [network = '', prefix] = range.split('/');
    ranges.addSubnet(network, Number(prefix), 'ipv6');
  }
  return ranges;
})();

/** Whether an address, an IPv4-mapped IPv6 one included, is Cloudflare's. */
function isCloudflare(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const v4 = mapped ?? address;
  if (isIPv4(v4)) return CLOUDFLARE.check(v4, 'ipv4');
  return isIPv6(address) && CLOUDFLARE.check(address, 'ipv6');
}

/** The header the app's own Cloudflare zone sets, with `edgeSecret` as its value. */
const EDGE_SECRET_HEADER = 'x-slovo-edge-secret';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Whether the header given is the secret, compared in constant time. */
function isSecret(given: string | undefined, secret: string): boolean {
  return given !== undefined && timingSafeEqual(digest(given), digest(secret));
}

/**
 * The IP address the request came from (ADR 0030). With no trusted proxy
 * hop, the address of its connection. Behind Railway's proxy, the last
 * address of `X-Forwarded-For`, the one that proxy appended; whatever stands
 * before it, the client wrote itself. With two hops, Cloudflare in front,
 * the address before the last counts only when the last is Cloudflare's:
 * a request sent straight to Railway's domain has its caller last, and the
 * forged address before it is ignored. A header with no address did
 * not come through the proxy, so its connection counts. Node gives every
 * request its connection; a request made in process without one has none.
 */
function clientIp(
  bindings: Partial<HttpBindings> | undefined,
  forwardedFor: string | undefined,
  trustedProxyHops: number,
): string | undefined {
  const connection = bindings?.incoming?.socket.remoteAddress;
  if (trustedProxyHops === 0 || forwardedFor === undefined) return connection;
  const forwarded = forwardedFor
    .split(',')
    .map((address) => address.trim())
    .filter((address) => address !== '');
  const last = forwarded.at(-1);
  if (last === undefined) return connection;
  if (trustedProxyHops === 1 || !isCloudflare(last)) return last;
  return forwarded.at(-2) ?? last;
}

/** How the backend tells a request's client: see `AppDependencies`. */
export interface ClientIpRules {
  readonly trustedProxyHops: number;
  readonly edgeSecret: string | undefined;
}

/**
 * Every request has the IP address of its client, which the limits per IP
 * count (ADR 0030); one without is a broken invariant. With the edge secret
 * set, only the app's Cloudflare zone reaches the backend, and its client is
 * the one Cloudflare names: a request sent straight to Railway, or through
 * another zone or a Worker, is refused, so it cannot name a client of its
 * choosing (ticket #2223). Railway's health check, which comes straight, is not.
 */
export function useClientIp(app: Hono<AppEnv>, { trustedProxyHops, edgeSecret }: ClientIpRules) {
  app.use(async (c, next) => {
    let named: string | undefined;
    if (edgeSecret !== undefined) {
      if (!isSecret(c.req.header(EDGE_SECRET_HEADER), edgeSecret)) {
        if (c.req.path !== HEALTH_PATH) return c.json({ code: 'FORBIDDEN' }, 403);
      } else {
        named = c.req.header('cf-connecting-ip')?.trim();
      }
    }
    const ip =
      named !== undefined && named !== ''
        ? named
        : clientIp(c.env, c.req.header('x-forwarded-for'), trustedProxyHops);
    if (ip === undefined) throw new Error('the request came on no connection');
    c.set('ip', ip);
    return next();
  });
}
