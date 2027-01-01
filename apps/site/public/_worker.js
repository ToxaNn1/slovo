// @ts-check
/**
 * Serves the Word pages the build packed together (src/word-packs.ts), since
 * Cloudflare Pages' free plan holds 20,000 files. It runs on the paths of
 * _routes.json only. A page that is a file of its own is answered as the site
 * answers it; only an address with no file is looked up in its pack.
 */

/**
 * How many packs the packed pages are spread over. Not exported: the Workers
 * runtime takes only functions and handlers as a worker's exports.
 */
const PACKS = 1000;

/**
 * The address of the pack that holds a Word page, by its slug (FNV-1a).
 * @param {string} slug
 * @returns {string}
 */
export function packPath(slug) {
  let hash = 0x811c9dc5;
  for (let at = 0; at < slug.length; at += 1)
    hash = Math.imul(hash ^ slug.charCodeAt(at), 0x01000193);
  return `/slovo-packs/${String((hash >>> 0) % PACKS)}.json`;
}

export default {
  /**
   * @param {Request} request
   * @param {{ ASSETS: { fetch: (request: Request) => Promise<Response> } }} env
   * @returns {Promise<Response>}
   */
  async fetch(request, env) {
    const answer = await env.ASSETS.fetch(request);
    if (answer.status !== 404) return answer;

    const url = new URL(request.url);
    const asked = /^\/slovo\/([a-z0-9-]+)(\.html|\/)?$/.exec(url.pathname);
    const slug = asked?.[1];
    if (slug === undefined) return answer;
    const pack = await env.ASSETS.fetch(new Request(new URL(packPath(slug), url)));
    if (!pack.ok) return answer;
    /** @type {Record<string, string>} */
    const pages = await pack.json();
    if (!Object.hasOwn(pages, slug)) return answer;

    // One address per page, as the site keeps for a file of its own.
    if (asked?.[2] !== undefined)
      return new Response(null, {
        status: 308,
        headers: { Location: `/slovo/${slug}${url.search}` },
      });
    // The pack is an asset, so it carries the headers _headers gives every
    // page; its type and its tag are the pack's own.
    const headers = new Headers(pack.headers);
    headers.set('Content-Type', 'text/html; charset=utf-8');
    for (const own of ['Content-Length', 'Content-Encoding', 'ETag']) headers.delete(own);
    return new Response(request.method === 'HEAD' ? null : pages[slug], { headers });
  },
};
