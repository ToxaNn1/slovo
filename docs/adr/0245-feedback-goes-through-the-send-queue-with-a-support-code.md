---
summary: Accepted 26.12.2026. Settings › «Допомога» sends Feedback «Побажання» (kind, text up to 2000 characters, optional reply email, Edition, app version, phone model, Support code) through one device-only Send queue shared with Mistake Reports, 5 a day per IP on the server, read by the owner in the admin's «Побажання»; the Support code is 8 characters of a salted SHA-256 of the Install id, shown to the reader, sent with Feedback, and matched by the admin against the anonymous readers, never sent anywhere else.
---

# Feedback goes through the Send queue, with a Support code

Status: **accepted** by the owner on 26.12.2026 (plan point 11).

**Why.** A reader had no way to tell the owner what they miss or what bothers them, short of a store review, and the owner had no way to find that reader's device among the anonymous readers to look at what happened. Mistake Reports already go out through a queue that survives being offline; a second, separate copy of that queue for Feedback would drift from the first.

## Decision

- **Settings › «Допомога»** has «Написати нам», which opens the form «Побажання» while the `feedback` switch is on; «Оцінити в App Store» on iOS, which opens the app's review page; and the device's **Support code**, which a tap copies.
- **Feedback** carries its kind («Ідея», «Помилка», «Інше»), the text (1 to 2000 characters, trimmed), an optional reply email, the Edition, the app version, the phone model and the Support code. A signed-in reader's Feedback names their Account; an anonymous one names nobody but the Support code.
- **One Send queue** in the Core serves Mistake Reports and Feedback: each kind keeps its own `device-only` record of unsent items (Feedback at most 5), and both follow the same rule of sending at launch, on each return and after an item taken, of retrying, of `Retry-After` and of dropping an item on a 4xx.
- **The server** takes Feedback at `POST /v1/feedback`, at most 5 a day per IP, keeps it in the table `feedback` (deleted with its Account) and lists it for the owner in the admin's «Побажання», where the owner marks it read.
- **The Support code** is the first 40 bits of the SHA-256 of the salted Install id, in eight characters of Crockford's base 32 (`7F3K-92QD`). It gives back nothing of the Install id. The app shows it on «Допомога» and sends it only with Feedback; the admin's search of the anonymous readers computes it from each reader's Install id to find the one a reader read out or a Feedback carries. The Install id itself still goes nowhere new.

## Consequences

- The Mistake Report queue became the shared Send queue with no change to what a Mistake Report carries or when it goes.
- Unsent Feedback is part of the Data export, as unsent Mistake Reports are.
- A reader who reinstalls the app gets a new Install id and so a new Support code.
