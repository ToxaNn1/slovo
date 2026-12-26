---
summary: Accepted 25.12.2026. A change of the reader syncs 5 s after it, but no earlier than 60 s after the last sync, and is pushed at once, without a pull, when the app goes to the background; the launch, each return and a new Session sync at once as before (replaces the "Moments" rule of 0041).
---

# Sync after a change at most once a minute, and on the background

Status: **accepted** by the owner on 25.12.2026. ADR 0041's "Moments" now points here.

**Why.** ADR 0041 syncs 5 s after the last tracked write, and each sync is a pull and a push. Two things follow:

- A reader who writes a little slower than every 5 s syncs after each write: up to 240 requests in 10 minutes, the figure the Session limit of 600 was sized by. A reader who writes faster than every 5 s starts the wait again each time and does not sync until a pause.
- Going to the background drops the wait, so changes of the last seconds stay on the device until the app is opened again. This happens at the end of any Visit that ends within 5 s of a write.

## Decision

- **At once**, as before: at the launch, on each return to the foreground, and when a Session starts in the foreground.
- **After a write**: 5 s after the first tracked write that left a pending change since the last sync, but no earlier than 60 s after that sync started. A later write joins the sync that waits and does not move it, so a fast run of writes can't put it off.
- **On the background**: when a write waits for its sync, the pending changes are pushed at once, whatever the 60 s say, in a push without a pull: iOS suspends the app before the second request of a whole sync goes out (see "Checked on a device"). Otherwise nothing is sent, so changes a failed sync left wait for the next launch or return, as before.
- **A push alone leaves out the `highest` records** (Best results, the Cycle, the Seen marks): it could overwrite a higher one of the Account with a lower one. They stay pending for the next whole sync. The backend settles last write wins and `union` by the change time, the same as after a pull. The time of the last sync stays, since nothing was pulled. Before the first pull of an Account the sync is whole, so the first-sign-in rule comes first.
- **The background sync is best effort.** iOS may suspend the app before it ends. A change leaves the queue only once the Account accepted it, so a cut sync loses nothing and the next launch or return sends the rest. We don't ask iOS for more time: that needs native code and a new build.
- **Unchanged**: one sync at a time, a moment during a sync asks for one more, the hold of a 429 (also on the background), the retry rule, no sync without a Session or with `account` or `sync` off, and every merge rule.

## Requests, before and after

Measured: Railway's HTTP log of `/v1/editions/uk/records`, 18.12 16:00 to 25.12 15:51 UTC, 85 successful requests from 4 network addresses, some of them our own test devices. "After" is a replay of the same moments under the new rule, not a measurement: each sync with a push is taken as a write 5 s earlier, each pull alone as a launch or return, a gap over 5 minutes as a new Visit, and writes left at the end as one more sync.

| Case                                 | Now    | After            |
| ------------------------------------ | ------ | ---------------- |
| The whole week                       | 85     | about 50 (-41 %) |
| The busiest Visit by rate, 3.6 min   | 25     | about 10         |
| The longest Visit, 10 min            | 32     | about 16         |
| A short Visit, 1 or 2 syncs          | 1 to 4 | the same         |
| Upper bound of steady writes, 10 min | 240    | about 22         |

Sync is about 0.4 % of all the requests the backend serves today, so the saving matters only once there are many Accounts.

## Risk of a lost change

No rule here deletes a pending change, so a change is lost only if the device is lost, wiped or the app removed before its next sync.

|                                                     | Now                                                       | After                                                                                                              |
| --------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| The app in use                                      | unsent for 5 s after the last write, longer in a fast run | unsent for up to 60 s                                                                                              |
| The app left normally                               | changes of the last 5 s wait for the next opening         | sent at once if iOS gives the time for one request, but for the `highest` records, which wait for the next opening |
| The app left with no network, or suspended mid-sync | waits for the next opening                                | the same, but up to 60 s of changes, not 5 s                                                                       |
| A crash or a force quit from the foreground         | waits for the next opening                                | the same, but up to 60 s of changes, not 5 s                                                                       |

A second device in use at the same time sees a change up to a minute later than now.

## Checked on a device

A Release build on the iPhone 16 Pro simulator (iOS 27.2) with a local backend, 25.12.2026, a save and then the home screen:

| On the background | The change reached the backend before the suspension |
| ----------------- | ---------------------------------------------------- |
| A pull and a push | 1 of 8 rounds (the pull 8 of 8)                      |
| A push alone      | 10 of 10 rounds                                      |

In one of the 10 the answer came too late for the app, so the return sent the same change again, which changes nothing. Nothing was lost in any round. Two saves in the foreground 16 s apart went in one sync, 60 s after the one before. Not checked: a screen lock, a real iPhone and a mobile network.

## Considered options

- **Leave ADR 0041 as it is**: no work, and today's load allows it. The last seconds of a Visit keep waiting for the next opening.
- **Only the background sync, keep the 5 s**: closes the gap at the end of a Visit and saves no requests.
- **Only the 60 s**: rejected. Up to a minute of changes would wait on the device after every Visit.
- **A whole sync on the background**: accepted first, then replaced the same day by the push alone (owner), when the check on a device showed its push cut in 7 of 8 rounds.
- **One request that pushes and pulls**: would halve every sync, but it is a new contract and backend work. Worth a look when the load is real.
- **A native background task**: would make the background sync near certain, for a native module and a new build. Later, if the log shows the best effort fails often.

## Consequences

- The change is in `packages/core/src/sync/sync.ts` and its tests; JavaScript only, so an over-the-air update can carry it.
- The Session limit of 600 requests stays.
