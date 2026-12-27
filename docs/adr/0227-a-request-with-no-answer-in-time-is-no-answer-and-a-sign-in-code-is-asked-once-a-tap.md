---
summary: A request that went and got no answer in time fails as `no-answer`, apart from `offline` (it may have been done); the one retry rule still tries both again, but a Sign-in code request is made once a tap and never tried again, and with no answer in time it goes on to the code field as maybe sent; the backend takes a code request within 60 s of a code sent to the email as a repeat that sends nothing; a limit's refusal keeps the time it ends (amends 0064).
---

# A request with no answer in time is `no-answer`, and a Sign-in code is asked once a tap

App pass of 2026-12-06, bugs 24, 25, 32 and 33.

**Why.** The app gives up on a request after 8 s and the Core tried every failed request again up to 3 times. On a slow network a Sign-in code request reached the backend each time and only its answer was late: one tap sent 4 emails with 4 codes, each replacing the last, ate 4 of the 5 codes an email may get in an hour, and the reader still saw «Немає зʼєднання» after ~40 s. The device could not tell a request that never left from one whose answer was late, and only the second may have been done.

## Decision

- **`no-answer`.** The app's timeout rejects with the contracts' `NoAnswerError`; `answerOf` answers it as the failure `no-answer`, and any other request with no answer stays `offline`. The one retry rule (ADR 0064) tries `no-answer` again like `offline`; every module that reads failures treats it as no connection.
- **A Sign-in code is asked once a tap.** `requestCode` and `resendCode` are never tried again, so a tap sends one code at most and counts once against the backend's limits. `offline` and a server error show at once; `no-answer` goes on to the code field with the problem `maybe-sent` («Код, мабуть, надіслано — перевір пошту»), and «Надіслати ще раз» waits its 60 s as after a sent code.
- **The backend answers a repeat as sent.** A Sign-in code request for an email that got a code less than 60 s ago, the app's own wait before «Надіслати ще раз», answers as sent and neither sends a code nor counts against any limit; the first code stays the one that signs in. A code that signed in or whose tries are spent, for every IP address or for the one that tried it (ADR 0030), ends the 60 s at once. This holds for the builds already released, which still try a code request again.
- **Limits say when.** A `too-many-requests` with `Retry-After` keeps the time it ends in the Account state (`tryAgainAt`), and the screen says it to the minute.
- **No plate on the Account screen.** Its problems, no connection included, stay as a line under the field until the next request.

## Consequences

- No idempotency key: the new builds never repeat a tap, the released builds could not send one, and the 60 s window covers their tries again.
- A second device asking for a code within 60 s of the first gets no new email; the first code, in the same mailbox, signs it in.
- Other requests that may be done twice (a code check, a deletion) keep the retry rule as before; a code check whose answer was late can come back as an expired code.
