---
summary: Content lives in the Deployment's Postgres: seven kinds (no Categories), one table each with database-issued ids; Edition config and assets stay in the repo, which keeps no content folder; media in the Media Store, Postgres on Neon (0099). An admin save publishes at once with a per-Edition content version and per-record versions, fast checks on save and the quote check in the background, retire never delete; an agent writes only after the owner's yes (0146) and an Агент's writes are held drafts of a Batch the owner publishes from the Content queue (0220), which acts on ticked batches with one-click rollback (skipping records changed later) and alerts above 200 records; the editor changes only Crossword days after the Edition's today. The app bundles a Language Pack built at EAS build time from an API snapshot and applies Patches only (in a transaction under the open reader, with a format number, at launch, on foreground and every 15 min); `content.latest` and `content.download` stay in `/v1` answering no pack. The site is a static Astro build on Cloudflare Pages, rebuilt daily from the content snapshot, with its own Слово дня (supersedes 0032).
---

# Content lives in Postgres and reaches the app as Patches

Content used to be files in the repo. A fixed Definition needed a pull request, a pack build, a 2 MB download and a relaunch. The owner wants to fix it in the browser and see it in the app in minutes, to let agents write through the same backend, and to roll a bad batch back in one click (spec #1708). Supersedes ADR 0032.

**Amended by** ADR 0146 (an agent writes only after the owner's yes), ADR 0195 (with `recordedOnly` on, no Recording means no sound) and ADR 0220 (an Агент's writes wait as Drafts of a Batch until the owner publishes them).

## Decision

- **The Deployment's Postgres is the one source of content**: one table per kind, partitioned by Edition. Categories, UI strings, legal pages and assets are Edition configuration and stay in the repo.
- **The database issues ids.** An id never changes meaning and is never reused. A record is Retired, never deleted, so History, Favorites and Collections keep their meaning.
- **A save in the admin is live at once.** Each publish raises the Edition's content version, which only grows: two different contents never share one, and a rollback is a publish too. An edit names the record version it saw and is refused over a newer one.
- **One package of rules**, `packages/content-rules`, checks a record on the backend's save, in the CLI and in the pack build, so what one takes they all take. The quote check is slow and needs the network, so it runs in the background and flags.
- **The app gets Patches only**: whole changed records since the version it holds, applied in one transaction under the open reader, so a reader never sees half a Patch. An app refuses a Patch of a newer format and keeps what it has. A device far behind gets one bigger Patch.
- **Every build bundles a Language Pack** made from the backend's content snapshot, so a fresh install works offline. A build with the backend down fails rather than ships old content.
- **The site is a static build**, made daily from the same snapshot, with its own Слово дня: no CORS and no blank first paint, for a lag of up to a day.
- **A rollback skips a record changed after the batch** and lists it: the later edit is the newer truth.
- **A published Crossword day never changes**: the editor touches only days after the Edition's today.
- **Tests and `pnpm dev` seed from `seed-snapshot.json`**, a fixture whose ids tests name; it is never the live content.
- `content.latest` and `content.download` stay in `/v1` for old apps and answer no pack (ADR 0031).

## Rejected

- **Files in the repo with the admin opening pull requests, or files as a mirror**: still a pipeline, or two sources of truth.
- **A whole pack on every save, or as the catch-up**: 2 MB per save, or a second path with the same result.
- **Patches of fields**: they need merge logic; a whole record needs none.
- **Reopening the pack to apply a Patch**: every gate of a release for one word.
- **Building the pack from a Postgres dump**: the builder would need database access.
- **The site reading content in the browser**: CORS and an empty first paint.
- **The quote check's cache on disk**: a Cron run starts on a fresh container.
- **A headless CMS or object storage**: ids, versions, Retired and the Content queue are the product's own rules.
