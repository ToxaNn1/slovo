---
summary: OTA updates ship unsigned, since EAS code signing needs a paid plan the slovo-app account lacks; the app keeps the fingerprint runtime version and the two Update channels, and only the EAS project and its EXPO_TOKEN guard publishing (supersedes the signing part of 0062).
---

# OTA updates ship unsigned

Owner decision of 2026-11-29 (#2201). ADR 0062 makes the app accept only an update signed with SLOVO's code-signing key. EAS serves code-signed updates only on a paid Production or Enterprise plan; the slovo-app account has neither, so no OTA update can be published at all, and the 1.0 App Review build (10.12) would ship with no way to fix its JavaScript without a new build.

**Updates are not code-signed.** The app config names no `codeSigningCertificate` or `codeSigningMetadata`, `apps/mobile/certs/` goes, a release no longer asks for a certificate, and the `ota-update` workflow publishes and republishes with no private key; the GitHub secret `UPDATES_PRIVATE_KEY` is no longer read and can be deleted. The app accepts any update the EAS project serves on its Update channel for its runtime version.

**Everything else of ADR 0062 and ADR 0167 holds.** The fingerprint runtime version, the two Update channels bound to their store build profiles, the check on launch with a short timeout, publishing by hand only and the release checks on the channel stay as they are.

**What guards publishing now.** Only an account member or a holder of `EXPO_TOKEN` (the GitHub environment `production`, a run from `main` only) can publish; updates travel over HTTPS from Expo's servers. The owner keeps two-factor sign-in on the EAS account and rotates `EXPO_TOKEN` if it may have leaked.

**Builds made before this change refuse unsigned updates.** Build 7 and earlier embed the certificate, so they take no update from now on; only a build made after this change receives one. Removing the certificate changes the app config and so the fingerprint, which a new build needs anyway.

**Testing.** Vitest: the updates block of the app config has no code-signing fields and is the same for every build profile; a release still refuses a missing or unknown channel. Whether an unsigned update reaches a phone is the owner's check on the first build made after this change (ADR 0004).

## Considered Options

- **Keep signing and buy the EAS Production plan**: rejected by the owner for now; the cost is not worth it before launch. A later ADR can bring signing back with a plan that offers it; that needs a new build, since the certificate is native config.
- **Self-host an update server that signs**: rejected. A server to run and secure for one feature, against the one-person team.
- **No OTA updates until a paid plan**: rejected. Every JavaScript fix after App Review would wait for a new build and another review.
