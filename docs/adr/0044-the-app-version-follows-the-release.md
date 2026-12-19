---
summary: The app version is the release the code on `main` belongs to: a milestone up to `1.0`, then the release itself (`1.0.1`, `1.1`); EAS keeps the build number.
---

# The app version follows the release

The app's version, `version` in `apps/mobile/app.config.ts`, is the version of the release the code on `main` belongs to: the milestone (`0.1` to `1.0`), such as `0.8.6`, `0.8.7`, `0.9` and `1.0`. When the work moves on to the next milestone, the version moves with it. After `1.0` there are no `0.x` milestones: the version is the next release itself, a patch (`1.0.1`) or a minor one (`1.1`). The native build gets the version from the app config, and About shows it («Версія 0.9 · збірка 42»). It stayed `0.1.0` from the first build until 0.8.6, so About named a version long gone.

The build number is EAS's (`appVersionSource: remote` in `eas.json`): the store build profiles (`beta`, `production`) raise it on every build (`autoIncrement`), since App Store Connect refuses an upload whose build number it has seen, and the version stays the app config's.

A Mistake Report carries the version in the three parts its `/v1` contract takes: the Core sends a milestone's `0.9` as `0.9.0` (ADR 0031).

The rule covers the app version only. The content version of a Language Pack is a per-Edition database counter (ADR 0090). The `version` fields of the workspace `package.json` files are not published and stay `0.0.0`.

## Considered Options

- **Keep one fixed version until the store release**: rejected. About and the builds made before it would all name the same stale version.
- **Keep the build number in the app config (`appVersionSource: local`)**: rejected at 0.9. EAS would have to write the raised number back into the config, and `app.config.ts` is code it cannot write; a number raised by hand is one more step to forget before each store build.
- **Raise the version for each native build only**: rejected. Store builds are made only on the owner's word (ADR 0226), so the version would say little about the code a build runs.
