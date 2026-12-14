---
summary: The app's domain is one proxied Cloudflare zone split by path: `/<edition>/c/*` and `/.well-known/*` go to the Deployment, everything else to the site on Cloudflare Pages; the API and the Owner admin stay at the Deployment's own address; the rule lives in Cloudflare and `docs/deploy.md` records it; amends 0049 and 0063
---

# Cloudflare splits the app's domain by path

Two sets of ADRs gave the app's domain (the AppConfig `domain`, `slovoapp.org` today) to two hosts. ADR 0049 published the landing and each Edition's legal pages there from GitHub Pages (state of 14.11, when `apps/site/public/CNAME` named the domain; the site is on Cloudflare Pages now). ADR 0063 has the Deployment answer at the same domain: a Collection Link's page at `/<edition>/c/<id>` and `/.well-known/apple-app-site-association` for universal links. No ADR said who divides the paths, so a Collection Link had nowhere to live outside a simulator (the ADR audit of 2026-11-14).

**The app's domain is one Cloudflare zone, proxied, and Cloudflare sends each request by its path:**

- `/<edition>/c/*` goes to the Deployment: the Collection Link pages.
- `/.well-known/*` goes to the Deployment: `apple-app-site-association` and whatever a platform asks for there later.
- Everything else goes to the site on Cloudflare Pages: the landing at the root and the legal pages under `/<edition>/` (ADR 0049).

**The API and the Owner admin are not part of the split.** They stay at the Deployment's own address, the one the app takes from the EAS build environment (ADR 0063) and the Cloudflare zone already proxies for the Patch cache (ADR 0090). `/v1/*` and `/admin` at the app's domain reach the site and answer its `404`.

**The rule lives in the Cloudflare zone, not in the repository.** `docs/deploy.md` records it beside the zone's other settings, so the zone can be set up again from the page. Nothing in the app, the site or the backend knows about the split: the site builds no `/c/` or `/.well-known/` path, the backend answers the two families at whatever host the request names, and both keep reading the one `domain`.

**The Deployment sees two proxy hops on these paths**, Cloudflare and Railway's proxy, as it does on the API once the zone proxies it; `TRUSTED_PROXY_HOPS` is `2` (this amends the «exactly one hop» of ADR 0063, which stays the rule while only Railway's proxy stands in front).

This amends ADRs 0049 and 0063: each keeps its decision and now names the split for the paths it does not own.

## Considered Options

- **Collection Links on a subdomain of the Deployment, the app's domain for the site alone**: rejected by the owner (2026-11-14). The shared address would be longer and not the product's, and the associated domains entitlement would name a second domain.
- **The whole domain on the Deployment, which serves the site's files too**: rejected. ADR 0049 keeps the legal pages reachable while the Deployment is down or being replaced, and the site deploys on merge with no backend release.
- **The whole domain on GitHub Pages, with a static `apple-app-site-association` and a static page per link**: rejected. A Collection Link is made at any moment and its page is rendered from the database; Pages can serve neither.
- **`/v1/*` in the split as well**: left out. The app already has the API address from its build environment, and one more path family through the rule buys nothing.

## Consequences

The rule has to be configured in Cloudflare before a Collection Link opens on a real phone, and it is the owner's check: `https://<domain>/.well-known/apple-app-site-association` answers the backend's JSON with no redirect, `https://<domain>/<edition>/c/<id>` answers the backend's page, and the landing and the legal pages still answer from Pages. Cloudflare Pages issues the domain's certificate itself, so no path needs carving out of the rule. A second Deployment or a move off Cloudflare reopens the split. The Staging Deployment (ADR 0168) is a separate host, `staging.slovoapp.org`, and is not part of the split.
