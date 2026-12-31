---
summary: Recordings and Illustrations live in the Media Store (Cloudflare R2 behind its CDN, public content-hashed URLs, listing closed), Postgres keeps one row per file and a Patch carries rows, never files; a Recording is keyed by Word, Narrator Voice and Recording Kind; an hourly Railway Cron generates missing Recordings; files a changed Word drops live 30 days; the app prefetches the next cards' media, caches it with a limit and bundles only the Starter Media, whose Words open the first Cycle; Postgres on Neon in Frankfurt beside Railway in Amsterdam, the CDN keeps a Patch for a minute; CI tests on a Postgres container. Amends 0090; amended by 0195 (default voice only, the device voice never reads a Word) and 0224 (Соломія, two engines).
---

# Media lives in a Media Store behind a CDN, content in Neon

With tens of thousands of Words, the Recordings of every voice and the Illustrations no longer fit in the app (about 1 GB at 30 000 Words), and a new Word would wait for a build to get its voice. Owner decisions of 9 and 10.11.2026. Amends ADR 0090.

**Amended by** ADR 0195 (only the default voice is generated for every Word; the device voice never reads a Word) and ADR 0224 (Соломія is the default voice, two engines).

## Decision

- **Files in Cloudflare R2 behind its CDN**, chosen for free egress. The URL is public and holds a hash of the content, so a file never changes under its address. Listing the bucket is closed.
- **Postgres keeps a row per file**, and a Patch carries rows, never files.
- **A Recording is keyed by Word, Narrator Voice and Recording Kind.** A later Kind is new files and its own Feature Switch, not a new schema.
- **An hourly Cron job makes the missing Recordings.** Until one exists the sound button is disabled.
- **A file a changed Word no longer names lives 30 days more**, for apps that still hold its row.
- **The app fetches the media of the next cards ahead**, in the chosen voice only, on any network, and keeps a cache with a limit, the least recently used out first.
- **The app bundles only the Starter Media**: the Recordings in the default voice and the Illustrations of the first Words, and a sample of every voice. The first Cycle opens with those Words, so a first launch works offline from the first card. The order follows the list the build really carries.
- **Postgres runs on Neon** in Frankfurt, for branches and point-in-time restore; the backend is in Amsterdam, about 10 ms away, since Railway has no Frankfurt. The first query after sleep costs about half a second.
- **The CDN keeps a Patch for a minute**, so most devices never reach the database and an edit reaches everyone within that minute with no purge.
- **CI tests on a Postgres container**, not on a Neon branch: the owner's choice.
- **No Feature Switch**: where media lives is not a feature.

Limits against copying were put off by the owner.

## Rejected

- **Media in the app, or a whole voice in it**: too big, and new Words wait for a build.
- **Media in the Language Pack or the Patch**: the same weight by another way.
- **S3 with CloudFront**: it charges for egress, which grows with readers.
- **The Railway disk**: no CDN, and bound to one container.
- **Signed, expiring URLs**: the content is not secret, a scraper can take them through the app, and they cache worse.
- **Postgres on Railway**: no branches or point-in-time restore, at a similar price.
