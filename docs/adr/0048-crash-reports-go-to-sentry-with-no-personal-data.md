---
summary: Crash reports, release-health sessions and a sample of app starts and served requests go to Sentry only with a DSN from the environment, carry no personal data, and name their environment by the EAS Update channel.
---

# Crash reports go to Sentry, with no personal data

A crash on a reader's phone or a failure of the backend used to reach nobody. A report leaves SLOVO for a third party, so what it carries is decided as well as where it goes (spec #603). Release-health sessions came in 0.9 (#1128) and performance sampling in 1.0.

## Decision

- **One Sentry project for the app and one for the backend, only with a DSN from the environment.** The repository is public, so it holds none. Without a DSN the SDK is not even loaded. The backend refuses a DSN that is not https.
- **The backend builds its own small report** and turns Sentry's integrations off, so a report cannot leak what it never held: the error's kind, a clean message, the stack's frames and the request's id. Nothing of the request, no IP address, no Account. A failed query is named by its SQL without values, and Postgres's own message is dropped, since it may quote one.
- **Only an unexpected failure is reported**; a refused request never is.
- **The app keeps the SDK's crash handlers and strips the event.** It reports crashes and the errors it logs, capped per launch, and keeps the stack, the device's model, the release and the environment. No breadcrumbs, screenshots, view hierarchy or session replay.
- **A native crash never passes through our code**, so the Sentry projects themselves are set to store no IP address and to scrub emails and tokens. Keep those settings.
- **The environment is the build's Update channel**, so a beta crash does not count against the App Store.
- **Each platform has its own release, and every report is tagged with its platform.** Android shares the iOS app's id, so its release is named `app.slovo.uk.android@…`; the name comes from the binary's version and build, never the OTA update's (#2858).
- **Release-health sessions are on** for the KPI «crash-free users ≥ 99,5 %». They carry a random install id of the SDK and name no one.
- **Performance is only the app start and the served requests, sampled.** A request is named by its route's pattern and status. No data reads as no data, never 0.
- **One scrub removes emails, tokens, IP addresses and codes from every message**, on both sides. It is a safety net, not a licence to put personal data in an error.
- **The app logs through one logger**, scrubbed the same way, since anyone with the unlocked phone and a Mac can read the device's log. ESLint refuses `console` elsewhere.
- **Source maps, and Android's R8 mapping and native symbols, are uploaded for every build, and source maps for every OTA update**; without the token the upload is skipped and the build goes on.

The sample rates and caps live in the code. No test calls Sentry.

## Rejected

- **Logs only**: nobody watches them, and a phone's crash leaves none.
- **Sentry's default integrations on the backend, trimmed afterwards**: they read the request on their own.
- **One scrub module shared through `contracts`**: that package holds what the two sides exchange, not code each runs on its own data.
- **No release-health sessions**: the KPI would have no number.
- **The environment from `__DEV__`**: TestFlight and the App Store would share one.
- **Our own count of 5xx answers**: a table written on every request; a uniform sample gives the same share.
- **A DSN in the repository**: anyone could send events to our projects.
