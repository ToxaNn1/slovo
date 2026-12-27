// The quote check's source pages over the network. A Source URL is written by
// a content writer, so the Cron service asks only public hosts: a host that is,
// or resolves to, a loopback, private, link-local, shared (CGNAT), multicast or
// reserved address, or a name under `.internal` or `localhost`, is refused with
// no request made, and every redirect hop is checked the same way. The request
// goes to the very address that was checked, never to a second answer of the
// host's DNS, so a host cannot pass the check and then rebind to an inside one.
import { lookup } from 'node:dns/promises';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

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
  ['64:ff9b:1::', 48], // local IPv4/IPv6 translation
  ['100::', 64], // discard
  ['2001::', 32], // Teredo, which carries IPv4 inside
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4, which carries IPv4 inside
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

/** What a request to a source page is sent with. */
export interface PageRequest {
  readonly headers: Readonly<Record<string, string>>;
  readonly signal: AbortSignal;
}

export interface SourcePagesPorts {
  /** Asks the URL of the server at `address`, not following a redirect. */
  readonly fetch: (url: string, address: string, init: PageRequest) => Promise<Response>;
  /** Every address the host name resolves to. */
  readonly resolve: (hostname: string) => Promise<readonly string[]>;
  readonly clock: Clock;
  readonly wait: (ms: number) => Promise<void>;
}

/** Statuses whose response has no body, which a `Response` refuses one for. */
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

/** The body of a Node response as a web stream, read as fast as it is taken. */
function streamOf(message: IncomingMessage): ReadableStream<Uint8Array> {
  // A message still gives the chunks it holds after it is destroyed, and a
  // stream that ended or was cancelled takes none.
  let open = true;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      message.on('data', (chunk: Buffer) => {
        if (!open) return;
        controller.enqueue(new Uint8Array(chunk));
        if ((controller.desiredSize ?? 0) <= 0) message.pause();
      });
      message.on('end', () => {
        if (!open) return;
        open = false;
        controller.close();
      });
      message.on('error', (error) => {
        open = false;
        controller.error(error);
      });
    },
    pull() {
      message.resume();
    },
    cancel() {
      open = false;
      message.destroy();
    },
  });
}

/** The headers of a Node response as web `Headers`, each repeated one kept. */
function headersOf(message: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(message.headers)) {
    for (const one of Array.isArray(value) ? value : [value ?? '']) headers.append(name, one);
  }
  return headers;
}

/**
 * Asks the URL of the server at `address` alone: the connection's lookup
 * answers that address and asks no DNS, while the request keeps the URL's
 * host for its Host header and TLS server name, and a redirect is answered
 * as it is.
 */
export function connectTo(
  url: string,
  address: string,
  { headers, signal }: PageRequest,
): Promise<Response> {
  const target = new URL(url);
  const family = isIP(address);
  if (family === 0) return Promise.reject(new Error(`not an address: ${address}`));
  const pinned: LookupFunction = (_hostname, options, callback) => {
    // Answered later, as a real lookup is: a connection the system refuses at
    // once would fail before the request listens for it, and end the process.
    setImmediate(() => {
      if (options.all === true) callback(null, [{ address, family }]);
      else callback(null, address, family);
    });
  };
  const request = target.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const outgoing = request(
      target,
      { method: 'GET', headers, signal, lookup: pinned },
      (message) => {
        const status = message.statusCode ?? 0;
        const body = NULL_BODY_STATUSES.has(status) ? null : streamOf(message);
        if (body === null) message.resume();
        try {
          resolve(new Response(body, { status, headers: headersOf(message) }));
        } catch (error) {
          message.destroy();
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      },
    );
    outgoing.on('error', reject);
    // Without a listener an upgrade ends the request with no answer and no error.
    outgoing.on('upgrade', (_message, socket) => {
      socket.destroy();
      reject(new Error('the server switched protocols'));
    });
    outgoing.on('close', () => {
      reject(new Error('the connection closed with no answer'));
    });
    outgoing.end();
  });
}

/** The ports of the running Cron service: the network and the system's resolver. */
export const NETWORK_PORTS: SourcePagesPorts = {
  fetch: connectTo,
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

  /** The public address the URL's host is asked at, its host resolved once. */
  async function publicAddressOf(url: URL): Promise<string> {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`refused: ${url.protocol} is not a web address`);
    }
    const hostname = url.hostname.replace(/^\[(.*)\]$/, '$1');
    if (isInternalName(hostname)) throw new Error(`refused: ${hostname} is an internal name`);
    const addresses = isIP(hostname) === 0 ? await ports.resolve(hostname) : [hostname];
    const [first] = addresses;
    if (first === undefined || !addresses.every(isPublicAddress)) {
      throw new Error(`refused: ${hostname} is not a public address`);
    }
    return first;
  }

  async function politely(url: URL, address: string): Promise<Response> {
    const wait = (lastAt.get(url.host) ?? 0) + POLITE_INTERVAL_MS - ports.clock.now().getTime();
    if (wait > 0) await ports.wait(wait);
    lastAt.set(url.host, ports.clock.now().getTime());
    return ports.fetch(url.href, address, {
      headers: { 'user-agent': 'SLOVO quote check' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  return {
    async get(sourceUrl) {
      let url = new URL(encodeURI(safeDecode(sourceUrl)));
      for (let hop = 0; ; hop += 1) {
        const address = await publicAddressOf(url);
        const response = await politely(url, address);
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
