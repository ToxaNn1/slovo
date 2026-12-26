---
summary: The backend runs as one container on Railway behind the app's domain; migrations in the release step, one trusted proxy hop (two behind Cloudflare), HTTPS only; amended by 0125: at the app's domain it answers only the Collection Link and `/.well-known/` paths; amended by 0099: Postgres is Neon's, `DATABASE_URL` is set in Railway; amended by ticket #2223: with `EDGE_SECRET` set it refuses every request but `/health` that lacks the edge header and reads the client address from `CF-Connecting-IP`.
---

# The backend runs as one container image on Railway behind the app's domain

Until 0.9 the backend ran only in the owner's local Docker (`compose.yaml`: the server, Postgres and Mailpit; today it holds Postgres and Mailpit, with the server run beside them), so nobody but the owner could sign in, sync, send a Mistake Report or open a Collection Link. ADR 0030 decides that every Edition shares one backend deployment and ADR 0003 that the backend is our own TypeScript service on Postgres; spec #1293 puts that one deployment on the internet. Where it runs, how it is built and migrated, how it reads the client's address behind a proxy, how it sends email and how it reports are decided here.

**Amended by ADR 0125.** At the app's domain the Deployment answers only `/<edition>/c/*` and `/.well-known/*`, which Cloudflare sends to it; the rest of the domain is the site on Cloudflare Pages. The API and the Owner admin stay at the Deployment's own address. With Cloudflare in front the Deployment trusts two proxy hops, not one (`TRUSTED_PROXY_HOPS`). The address before the last counts only when the last, the hop Railway's proxy appended, is in Cloudflare's published ranges, which the backend keeps in its code; otherwise the request skipped Cloudflare and the last address, its caller, counts, so a forged header sent straight to Railway's domain changes nothing (audit 20.11, 4.M2).

**Amended by ADR 0099.** Postgres is Neon's, in Frankfurt; `DATABASE_URL` is set in Railway's environment.

**Amended 2026-12-26.** `/health` asks the database only until it has once answered with every migration run; from then on it answers `200` from the process alone. Railway keeps probing a live server every 30 seconds, and a probe that reached Neon each time never let it sleep, which doubled its bill. A database that goes down later shows in the errors of real requests and in the hourly alerts run.

**Amended by ticket #2223 (see ADR 0030).** With `EDGE_SECRET` set, which production and staging do, the backend refuses with 403 every request except `/health` that lacks the header `X-Slovo-Edge-Secret`, and takes the client address from `CF-Connecting-IP`, not from the forwarded-for header.

**One container image, built from the monorepo, runs on Railway as the one Deployment for every Edition.** A Dockerfile at the repository root builds the backend with pnpm and the workspace packages it depends on, leaving the Language Pack build out: content lives in the Deployment's Postgres and the pack is built at EAS build time (ADR 0090), not in the image. The same image serves the UA Edition and every Edition after it (ADR 0030); Postgres is Neon's (ADR 0099), and `DATABASE_URL` comes from Railway's environment. `.railway/railway.ts` (ADR 0103) names the release command and the health route, so the host, not the code, knows how to start and watch the server.

**Migrations run in the release step, before the new code serves traffic.** The release command is the existing `db:migrate`; Railway runs it on each deploy and starts the new server only when it succeeded, so the schema and the code never disagree and a failed migration leaves the old server running. `GET /health` answers `200` when the database answers and `503` when it doesn't; Railway watches it, and the owner tells a broken deploy from a slow one by it.

**The real client address comes from the proxy's header, trusting exactly one hop.** Railway's proxy sets the forwarded-for header; when the server is configured to trust one hop it takes the client's address as the last address that proxy appended, and the sign-in and other per-IP limits (ADR 0030) key on it, so one reader's attempts never lock out everyone behind the proxy (finding F2 of #618). A forged header beyond the trusted hop is ignored: a client that appends its own addresses changes nothing. Without the setting, as in local Docker and the tests, the server trusts no header and uses the connection's address. The limits keep hashing the address (ADR 0030): the Deployment stores no IP.

**HTTPS only.** The Deployment is reached only at `https://` addresses; Railway terminates TLS. A release build is refused, while the app config is built, when its API address is not `https://` (finding F11 of #618), while a development build keeps `http://localhost`. The API address comes from the EAS build environment, never from the Edition or the Core (ADR 0006).

**Email goes over the ZeptoMail HTTPS API with a token from the environment.** The one mail client (`mailer.ts`) sends the Sign-in codes: in the Deployment to ZeptoMail's EU API with `ZEPTOMAIL_TOKEN`, locally to Mailpit's send API from `compose.yaml`, and `MAIL_FROM` names the sender's address; in production the server refuses to start without the token and the sender. Railway's Hobby plan blocks outbound SMTP, which this ADR first chose. The repository holds no credential; `.env.example` names each variable with a placeholder or an empty value.

**Reports go to Sentry with a DSN from the environment** (ADR 0048): `SENTRY_DSN` is set in Railway and nowhere else, and without it the Deployment reports nothing. The Deployment's database URL from Railway is the operator's credential and lives in the owner's environment alone.

**Testing.** The backend's seam is the existing test app on a local Postgres (Vitest): the trusted hop (the limits count per real client, a forged header beyond the hop is ignored), the health route and the mail client against a fake `fetch`. The Dockerfile, the Railway config and the workflows have no automated test beyond a lint of the YAML; the deploy itself, the migrations on Railway and a Sign-in code in a real inbox are the owner's checks.

## Considered Options

- **A managed backend (Supabase, Firebase) instead of our own container**: rejected already by ADR 0030; a container of our own code keeps the deployment portable.
- **A serverless platform (functions per route)**: rejected. The server Core, better-auth and the migration step are built for one long-running process; functions would split them and change the code to fit the host.
- **A separate Deployment per Edition**: rejected by ADR 0030; one Deployment keeps SLOVO ID working across Editions with one migration and one bill.
- **Migrations at server start**: rejected. Two instances starting at once would race, and a failed migration would take the serving instance down with it; the release step runs once, before the new code serves.
- **Trust every forwarded-for header**: rejected (finding F2 of #618). Any client could name another address and escape its limits, or lock a reader out by naming theirs.
- **SMTP with the owner's credentials**: first chosen here, replaced by ZeptoMail over HTTPS: Railway's Hobby plan blocks every outbound SMTP port.
- **The API address in the Edition config**: rejected. The address is the Deployment's, not the Edition's, and a development build needs a different one; the build environment holds it.
