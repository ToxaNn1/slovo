// The quote check's source pages over the network. A Source URL is written by
// a content writer, so the Cron service asks only public hosts: a host that is,
// or resolves to, a loopback, private, link-local, shared (CGNAT), multicast or
// reserved address, or a name under `.internal` or `localhost`, is refused with
// no request made, and every redirect hop is checked the same way.
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

import type { Clock } from '@slovo/server-core';

import { QUOTE_CHECK_PAGE_MAX_CHARS, type SourcePages } from './quote-check';

/** A source answers one request per host every 2 seconds, as `pnpm content verify` asks. */
const POLITE_INTERVAL_MS = 2000;
const TIMEOUT_MS = 30_000;
/** The most bytes read of a page: the characters the check keeps, at up to 4 bytes each in UTF-8. */
const MAX_BYTES = QUOTE_CHECK_PAGE_MAX_CHARS * 4;
/** The most redirects followed from one Source URL. */
const MAX_REDIRECTS = 5;

/**
 * Addresses no Source URL may reach, one list per family: a BlockList checks
 * an IPv4 address against IPv6 rules too, as IPv4-mapped.
 */
const REFUSED_IPV4 = new BlockList();
const REFUSED_IPV6 = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], // this network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // shared address space (CGNAT)
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, broadcast
] as const) {
  REFUSED_IPV4.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 127], // unspecified, loopback
  ['::ffff:0:0', 96], // IPv4-mapped
  ['64:ff9b::', 96], // IPv4/IPv6 translation
  ['100::', 64], // discard
  ['2001:db8::', 32], // documentation
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['ff00::', 8], // multicast
] as const) {
  REFUSED_IPV6.addSubnet(network, prefix, 'ipv6');
}

/** Whether the address is one a Source URL may reach. */
function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !REFUSED_IPV4.check(address, 'ipv4');
  if (family === 6) return !REFUSED_IPV6.check(address, 'ipv6');
  return false;
}

/** Names that only ever lead inside: Railway's private network, this machine. */
function isInternalName(hostname: string): boolean {
  const name = hostname.toLowerCase().replace(/\.$/, '');
  return ['internal', 'localhost', 'local'].some(
    (suffix) => name === suffix || name.endsWith(`.${suffix}`),
  );
}

export interface SourcePagesPorts {
  readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
  /** Every address the host name resolves to. */
  readonly resolve: (hostname: string) => Promise<readonly string[]>;
  readonly clock: Clock;
  readonly wait: (ms: number) => Promise<void>;
}

/** The ports of the running Cron service: the network and the system's resolver. */
export const NETWORK_PORTS: SourcePagesPorts = {
  fetch: (url, init) => fetch(url, init),
  resolve: async (hostname) =>
    (await lookup(hostname, { all: true, order: 'verbatim' })).map(({ address }) => address),
  clock: { now: () => new Date() },
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** The response's text, reading no more than `MAX_BYTES` of it. */
async function cappedText(response: Response): Promise<string> {
  if (response.body === null) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  let read = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    const left = MAX_BYTES - read;
    read += value.byteLength;
    if (value.byteLength >= left) {
      await reader.cancel();
      return text + decoder.decode(value.subarray(0, left));
    }
    text += decoder.decode(value, { stream: true });
  }
}

function safeDecode(url: string): string {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
}

/**
 * The sourcing port over the network: polite per host, each request timed
 * out, only public hosts asked, redirects followed by hand up to
 * `MAX_REDIRECTS`. A refused host rejects the page, which the check counts
 * as unfetched.
 */
export function networkSourcePages(ports: SourcePagesPorts = NETWORK_PORTS): SourcePages {
  const lastAt = new Map<string, number>();

  async function assertPublic(url: URL): Promise<void> {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`refused: ${url.protocol} is not a web address`);
    }
    const hostname = url.hostname.replace(/^\[(.*)\]$/, '$1');
    if (isInternalName(hostname)) throw new Error(`refused: ${hostname} is an internal name`);
    const addresses = isIP(hostname) === 0 ? await ports.resolve(hostname) : [hostname];
    if (addresses.length === 0 || !addresses.every(isPublicAddress)) {
      throw new Error(`refused: ${hostname} is not a public address`);
    }
  }

  async function politely(url: URL): Promise<Response> {
    const wait = (lastAt.get(url.host) ?? 0) + POLITE_INTERVAL_MS - ports.clock.now().getTime();
    if (wait > 0) await ports.wait(wait);
    lastAt.set(url.host, ports.clock.now().getTime());
    return ports.fetch(url.href, {
      headers: { 'user-agent': 'SLOVO quote check' },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  return {
    async get(sourceUrl) {
      let url = new URL(encodeURI(safeDecode(sourceUrl)));
      for (let hop = 0; ; hop += 1) {
        await assertPublic(url);
        const response = await politely(url);
        const location = response.headers.get('location');
        if (response.status < 300 || response.status >= 400 || location === null) {
          return { status: response.status, body: await cappedText(response) };
        }
        await response.body?.cancel();
        if (hop === MAX_REDIRECTS) throw new Error(`more than ${String(MAX_REDIRECTS)} redirects`);
        url = new URL(location, url);
      }
    },
  };
}
