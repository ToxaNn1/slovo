---
summary: Our own TypeScript backend on Postgres, not a BaaS: one backend deployment for every Edition: a server Core plus an HTTP edge, data partitioned by Edition, Sessions, limits and the client address. Amended by 0088, 0089, ticket #2223 and the sign-in limits of 31.12.2026.
---

# The backend is a factory too

Every Edition shares one backend deployment and one Postgres database, so one Account (SLOVO ID) works across Editions with one deployment, one migration and one bill. A second Edition must get sign-in in its own language and its own content from the same deployment with no server code changed. The backend is our own TypeScript service, not a hosted BaaS.

**Amended by** ADR 0088 (admin users apart from Accounts), ADR 0089 (a Feature Switch Rule turns a feature on or off), ticket #2223 (the edge secret) and the security audit of 30.12.2026 (which code checks count, the part of the emails kept for Accounts).

## Decision

- **Two parts, like the app (ADR 0006).** `packages/server-core` holds the rules and declares ports; it knows no HTTP, SQL, better-auth, Node or language. `apps/backend` is the shell: routes, adapters and one composition root, `createApp`. dependency-cruiser holds the boundary; what both sides share lives in `contracts`.
- **Editions come from the Edition folders**, read at start; they are not a table. What the server writes to a reader comes from the Edition's strings. A feature an Edition does not serve answers `NOT_FOUND`, like an unknown Edition.
- **Data is partitioned by `edition_id`**; data of the Account is shared. A server-side Extension Point is added only when an Edition needs one.
- **better-auth sits behind an `Authenticator` port**, its own endpoints never reached. Only its adapter knows how codes and Sessions are stored; the empty columns it leaves are there for its schema check.
- **One gate opens a Session.** `Accounts.session` alone turns a token into a `Session`, a type nothing else can make, so no action can be handed an Account a request names.
- **Session tokens are kept in plain**, an accepted risk: better-auth looks a Session up by its token. A device holds the signed form and only that form is accepted, so a leaked database signs nobody in without `AUTH_SECRET`.
- **Deleting the Account needs only a valid Session**, also accepted: deletion is a promise that takes effect now. If a stolen token ever deletes an Account, it will ask for a fresh code or a recent Session.
- **Tests go through one harness** over a real, fresh Postgres per file, with no in-memory repositories.

## Sign-in limits: the reasons

The numbers live in `packages/server-core/src/account/sign-in-limits.ts`.

- What one address asks or tries for an email counts for that address, so a stranger cannot lock the reader out. The email's own limits are a ceiling over all addresses, and one over every reader guards the mail plan.
- A check counts in the email's day only when a code waits for it. Each code keeps one check for the address that asked for it, under one ceiling with the rest, so the guesses an email can take in a day do not grow.
- The last part of the total emails is kept for emails that have an Account, so a flood of new emails cannot lock existing readers out. During such a flood the answer tells whether an email has an Account: accepted, since saying "sent" with nothing sent would leave a new reader waiting.
- Google and Apple sign-ins count apart: they guard the token checks, not guesses at a code.
- Limits are fixed windows in Postgres, and their keys are hashed with a key derived from `AUTH_SECRET`, so the table names no email or address.

## The client's address and the logs

- The address is taken once, where the request arrives. `X-Forwarded-For` counts only as far as `TRUSTED_PROXY_HOPS` says; what stands before it the client wrote. With `EDGE_SECRET` set, only our Cloudflare zone reaches the backend and names the client.
- A log line carries no value of a query and no message Postgres wrote, since both can hold a reader's data (ADR 0048).

## Rejected

- **A backend per Edition**: multiplies the work and breaks a shared SLOVO ID.
- **Supabase or Firebase**: less code, but the owner chose control of the sync protocol and the data model. The cost: auth, codes and sync are ours to maintain.
- **Rules in the backend app, or in the app's Core**: the first would let a rule reach into HTTP or SQL, the second would ship code the device never runs.
- **Editions in the database**: a second copy of what git holds would drift.
- **better-auth's limiter**: it counts requests to endpoints nothing reaches and has no key for an email.
- **Sliding windows**: not yet; twice a limit around a window's end is bearable for one row per key.
- **A separate count for emails with no Account**: its window would open apart from the total's and could take the part kept for Accounts.
- **More than one kept check a code**: it would raise the guesses an email takes in a day.
- **`AUTH_SECRET` itself as the limits' key, or a second secret**: one mixes two uses of a key, the other is more to provision.
- **pino's redaction by path**: it misses the message and the stack, which repeat the values.
