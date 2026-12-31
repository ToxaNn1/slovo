---
summary: The owner admin is a Vite app in `apps/admin` that imports only the contracts (and, by 0222, the Core's progress derivations) and talks to the backend over HTTP, served built at `/admin`; admin users apart from Accounts with the roles Власник, Адмін and Агент (a token per agent), an email code plus TOTP; every change asks a confirmation and a reason (optional on an Entry save, none on an owner-check tick) into an append-only action log; the first Власник by `pnpm admin owner add`; PostHog, Sentry, GitHub and EAS read through ports, no event store; alerts from a Railway Cron. Amended by 0213, 0222, 0234.
---

# The owner admin is a Vite app in `apps/admin`, served by the backend at `/admin`

The first admin was a few server-rendered pages for one Account named in an environment variable (ADR 0069, superseded). The owner asked for content editing, switches by rules, analytics, alerts, a second person and agents that write content (spec #1709). Pages without client script cannot carry that, and an allow-list cannot carry roles.

**Amended by** ADR 0213 (readers' Accounts listed in Безпека), ADR 0222 (the Core's progress derivations may be imported) and ADR 0234 (anonymous readers listed by Install id).

## Decision

- **An app of its own that knows only the contracts** and talks to the backend over HTTP, so it could leave the monorepo in about a day. dependency-cruiser holds the boundary.
- **Served built by the backend at `/admin`**: same origin, so no CORS and a first-party cookie. In development Vite proxies the API, so no CORS code exists at all.
- **The design is the look only.** What «SLOVO Admin v4» draws beyond the owner's decisions is not built. The UI is in Ukrainian and in glossary terms.
- **Edition configuration is read-only here**: `edition.json` changes through pull requests; content is edited in the admin (ADR 0090). Магазини is deferred whole.
- **Admin users are not Accounts.** They have tables, sessions and a sign-in of their own (an emailed code plus TOTP), so a compromised Account never opens the admin. They share only the mailer and the rate-limit port with readers.
- **Three roles.** Власник does everything; Адмін everything but Безпека; Агент is a named token per agent that writes content and nothing else.
- **The first Власник comes from a server command**, `pnpm admin owner add <email>`. With no Власник, `/admin` and its API answer 404.
- **Recovery codes are random and kept by hash**, never derived from the TOTP secret (#2737).
- **A known device counts its failed attempts on its own**, so a stranger who knows the email cannot lock its owner out. The device cookie opens no session.
- **Six digits never set a TOTP up**: until TOTP is on, the emailed code is longer. **Making someone a Власник takes a fresh TOTP.**
- **CSRF**: `SameSite=Strict` and a custom header on every write.
- **Every change asks for a confirmation and a reason** and goes into an action log that is never edited, server commands included. Two exceptions: the reason is optional on an Entry save, and an owner-check tick takes none.
- **No event store of our own.** PostHog, Sentry, GitHub and EAS are read through ports and cached; analytics show aggregates, never a list of people.
- **Secrets are environment variables**, listed in `docs/deploy.md`.
- **Alerts, the digest and the quote check run as Railway Cron services**, and the Telegram bot writes to the owner alone.

The times and limits of the sign-in and the alerts' default thresholds live in the code.

## Rejected

- **Growing the server-rendered pages**: a second, worse frontend.
- **A repository of its own**: double CI, and the contracts would have to be published.
- **Retool, Metabase and the like**: the content forms, the queue and the action log are the product's own rules.
- **A role column on Accounts**: readers and admins must not share a sign-in.
- **Expo Router web**: it shares no screen with the app and would pull in React Native.
- **A variable or a seed for the first Власник**: an allow-list again, or a step on every deploy.
- **A CSRF token**: state for nothing on one origin.
- **One shared Агент token**: the log must name the agent, and one leak must not revoke them all.
- **A secrets table**: one more thing the admin could leak.
- **A reason on every write**: content fixes are many small saves, and the log keeps before and after.
