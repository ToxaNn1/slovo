---
summary: The Core reaches the backend through one port, the contract's client; `answerOf` and the retry rule live in the Core; tests serve the contract in process. Amended by 0227.
---

# One Backend port shaped by the API contract

The Core used to reach the backend through eight ports, each with its own failure type, app adapter and hand-written fake. A new endpoint cost all of those, and how a failure was read lived in the app, where the Core could not test it.

**Amended by** ADR 0227: a try with no answer in time fails as `no-answer`, apart from `offline`; asking for a code is never tried again; the Account screen has no offline plate.

## Decision

- **One port, `Backend`, whose type is the contract's client** (ADR 0031). A new procedure adds nothing to the port, the fake or the shell.
- **The shell gives only the client**: the address, the time limit of a try, the Session as a bearer token.
- **The Core turns every answer into a value** (`answerOf`), so a request never rejects. A module takes only the part of the port it needs and derives its failures from the contract.
- **One retry rule for every request** (`withRetries`): only no answer or a 5xx is tried again, a few times, with random growing waits.
- **A 429 is never tried at once.** The Account shows it; what runs in the background waits for `Retry-After` or its next moment.
- **Tests cross the real contract.** `serveApi` serves it in process, with the real encoding, and `createFakeBackend` stands on it, so a test fails on a mismatch with the contract. Only tests may import it; the app loads no server code.
- **The backend's own tests stay on Postgres.**
- **The Game's retry stays apart**: it reads the device's Language Pack.

## Rejected

- **A hand-written `Backend` with a method per endpoint**: as wide as what it hides.
- **A fake `fetch` with hand-written answers**: a second description of the API.
- **The Core's tests against the real backend**: they would need Postgres and break the boundary of ADR 0030.
- **oRPC's in-memory client**: it skips the encoding, which is what the client crosses.
- **Fixed waits**: every device that failed together would try again together.
- **Trying again on every failure or on a 429**: a wrong code does not pass by itself, a limit outlasts the tries, and each try counts against it.
- **The Core reading headers itself**: HTTP stays in the client.
- **Hiding oRPC's errors from the Core**: they are the contract's own words, and the app loads them anyway.
