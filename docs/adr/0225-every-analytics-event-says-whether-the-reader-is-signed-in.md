---
summary: Every Analytics event carries `signedIn`, a boolean, beside the Edition — set once where the Core builds the reader of an event and read at each event, so it follows a sign-in and a sign-out at once; Analytics stay anonymous: no Account id, email or Session in an event, a PostHog person or a counter, and the Install id stays the only id, only in PostHog (amends 0068).
---

# Every Analytics event says whether the reader is signed in

Owner decision of 2026-12-05 (spec #2447, stories 28 and 30). This ADR amends ADR 0068.

**Why.** An event said nothing of whether the reader is signed in, so no card of the admin's Аналітика could compare signed-in readers with the rest. The Власник agreed to one yes/no flag and nothing more of the Account. The privacy policy names the flag (point 10 of the «БУЛО / СТАЛО» of 05.12).

## Decision

- **The flag.** Every Analytics event carries `signedIn`: `true` while the reader is signed in to the Account, `false` otherwise, the app with no Account included.
- **Who an event comes from.** `signedIn` is part of the reader of an event (`AnalyticsReader`), beside the Install id, the Edition and the Variants: `createAnalytics` reads it at each event, never each caller. The Account's own events read whether this device holds a Session, so `signedIn` itself says `true`; the composition and the Settings read the Account's state. The PostHog adapter sends it as the event property `signedIn`.
- **Still anonymous.** Nothing else of the Account reaches the Analytics port: no Account id, email or Session in an event, a PostHog person or a counter. The Install id is the only id, and only in PostHog (ADR 0089).
- **The gate holds.** As ADR 0068 has it, nothing is sent while «Ділитися анонімною статистикою» is off or the `analytics` Feature Switch is off.

## Consequences

- A card can split any event by `signedIn` without linking an event to an Account.
- A reader who signs in mid-Visit sends events with both values; a split counts readers by the flag of each event, not by a person.
