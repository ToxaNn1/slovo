---
summary: One Account per email; the backend verifies Google's and Apple's tokens itself.
---

# One Account per email, whatever the Sign-in method

A reader signs in with a code by email, with Google (spec #603) or with Apple (spec #1293). For Google and Apple the app shows the provider's sheet and sends the identity token to the backend, which decides what it proves without trusting the app.

## Decision

- **An email has one Account, and every method reaches it.** The email is the identity the reader sees. The first sign-in of an email creates its Account, whichever method it uses, and nothing after the sign-in depends on the method.
- **A Google identity opens an existing Account only when Google hosts the email** (Gmail or a Workspace). For another address `email_verified` tells of a check in the past, and the address may be someone else's since. Such a reader is asked for a Sign-in code, which the mailbox itself proves. The cost: they go on signing in with a code.
- **An Apple identity follows the same rule** (owner, 31.12.2026): it opens an existing Account only when Apple hosts the email, that is iCloud Mail or a private relay address. A custom domain at iCloud Mail counts as not hosted, since Apple's token does not name it.
- **An Apple private relay address is an email like any other**: mail to it reaches the reader.
- **The backend verifies the token**: signature, issuer, audience, expiry, age, and that the provider verified the email. The rule sits in the server Core behind ports, the check in adapters on `jose`. A refused token makes no Account.
- **The provider's keys that cannot be fetched are our failure**, reported as one, never a bad token.
- **Apple's token carries a nonce** the app makes afresh, so a leaked token cannot be replayed. It is optional only while released apps send none (#2736).
- **Google's client ids are a list in the environment**, never in the repo; Apple's is the bundle id from the AppConfig. Without ids, or with its Feature Switch off, a method answers `NOT_FOUND`, so the owner can stop one while codes keep working.
- **Deleting an Account with Apple revokes SLOVO at Apple** (App Store Review Guideline 5.1.1(v)). The app asks Apple for a fresh code first, and a reader who dismisses that sheet keeps the Account. A revocation that fails is reported and holds back no deletion.
- **better-auth's social endpoint is not used**: our Authenticator finds or creates the Account, links the identity and starts the Session. An identity linked to another Account moves to the one its email now reaches.
- **The Core knows no SDK**: it reaches each sheet through a port. Every refusal reads to the reader as one problem, since they can only try again or use a code. A dismissed sheet is no problem at all.
- **The app forgets Google when the Session ends**, since Google's SDK keeps the user in the Keychain. Deletion also revokes the access. A failure there holds nothing up.
- **No test calls Google or Apple**: fakes mint and check tokens the same way.

## Rejected

- **The provider's subject as the identity**: a reader whose email there changes would split into two Accounts.
- **An Account per method, or a separate one for a relay address**: one person with two sets of words.
- **better-auth's social sign-in, or its `verifyGoogleIdToken`**: they give one error for every reason, leave no place for a fake, and make a Google outage look like a bad token.
- **Verifying in the app**: the backend would make an Account for any email a client names.
- **One client id in one variable**: a second app or a Web client means a second id.
