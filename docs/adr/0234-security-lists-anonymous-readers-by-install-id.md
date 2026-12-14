---
summary: Безпека lists, for the Власник alone, the anonymous readers PostHog knows by Install id per Edition, with one reader's page of their events and the facts those events carry; no email, Account id or Session reaches it, and nothing links an Install id to an Account (amends 0088 and 0213).
---

# Безпека lists anonymous readers by Install id

Owner request, built in #2525 and #2537 (December 2026). ADR 0088 let analytics show aggregates only, never a list of people; ADR 0213 let the Власник list readers' Accounts by email. Readers without an Account stayed invisible, so a crash or a stuck reader could not be traced.

## Decision

- Безпека lists the anonymous readers of each Edition the Власник picks, one row per Install id (ADR 0089), read from PostHog through the analytics port (`anonymousReaders`), with the count of their events.
- One reader's page (`anonymousReader`) shows that Install id's events and the facts the events already carry, such as signed in or not (ADR 0225).
- Only the Власник reads them (`read(OWNER)` in `apps/backend/src/admin/admission.ts`).
- The page shows no email, Account id, Session or token, and the admin never joins an Install id to an Account.
- A reader who switched statistics off sends no events (ADR 0163), so they are not on the list.

## Consequences

- ADR 0088's «aggregates only» holds everywhere else in the admin; this list is its one exception.
- The list shows only what the privacy policy already says PostHog receives; the random id stays unlinked to any Account or email.
