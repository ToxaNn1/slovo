---
summary: The development machine builds and runs the iOS app locally; EAS Build stays for device builds, TestFlight and the App Store; an agent may run one or two Maestro flows to check its own change; the manual CI workflow `maestro.yml` builds the simulator app on a GitHub macOS runner, with no secrets, cached by its native inputs.
---

# Native builds run locally; EAS ships to devices and stores

Owner decision of 2026-12-05. ADR 0004 (native builds in EAS cloud) is merged into this ADR. ADR 0239 adds a Linux runner that builds the Android development client and runs Maestro on an emulator.

**Why.** Native builds used to run only in EAS, because the old laptop was pinned to an Xcode that could not build or upload the app. The development machine now runs a current macOS and Xcode, so the reason is gone, while waiting for a cloud build for every native check costs hours and a share of 15 iOS builds a month.

## Decision

- **Local builds.** The development client and the widget extension are built locally for the iOS Simulator (`expo prebuild`, then `expo run:ios` or `xcodebuild`), and a native change is checked on the simulator right after it is written. Native changes no longer wait for a batch.
- **EAS for devices and stores.** EAS Build makes every build that leaves the machine: device builds, TestFlight and the App Store, still only on the owner's word.
- **Maestro.** An agent may run one or two flows itself to check its own change. The full app pass (`pnpm app-pass`) runs on the owner's command or before a release.

## A CI macOS runner builds the simulator app for Maestro

The repo is public, so GitHub-hosted macOS runners cost nothing. The manual workflow `.github/workflows/maestro.yml` (`workflow_dispatch` only, so nothing blocks a merge on it) makes the native project with `expo prebuild` and builds the development client with `xcodebuild` for the iOS Simulator, signed to run locally with no team or profile so the simulator grants it its Keychain and App Group. That build never leaves the runner.

- **What it runs.** The workflow boots a simulator, installs the app, starts Postgres from Homebrew (a macOS runner has no Docker), the backend and Metro, and runs `apps/mobile/maestro/launch.yaml`, which opens the app from Metro and checks the tabs. It uploads the Maestro output, a screenshot and the logs of the build, Metro and the backend as the run's artifact.
- **No secrets.** Only local dev values: the Postgres user and password of `compose.yaml`, no ZeptoMail token, and an `AUTH_SECRET` made fresh with `openssl rand` on each run.
- **The built app is cached by its native inputs.** The JavaScript comes from Metro, so the workflow caches the built `.app` under a key made from the lockfile, the workflow, the app config and its plugins, the prebuilt `ios/` folder (without the Xcode project file, whose object ids change on every prebuild), the widget's prebuilt files, the Edition's `edition.json`, assets and Decor, and the Xcode version. A run with the cache skips `pod install` and `xcodebuild`; a new runner image with a new Xcode builds the app again.

## Considered Options

- **An EAS simulator build, downloaded by the CI run**: rejected. Each run would cost one of the 15 iOS builds a month.
- **A Release build with the JavaScript bundled in, without Metro**: rejected for now. The flows are written for the development client (`open-in-dev-client.yaml`).
- **Caching DerivedData and the Pods instead of the app**: rejected. A fresh checkout gives every source a new modification time, so Xcode rebuilds most of it anyway.

## Consequences

- A ticket with native code checks it on the simulator instead of listing it for the next EAS build; a cloud session, which has no simulator, still lists it under «Owner checks».
- Sign-in, StoreKit and push still need a stock simulator or a device; a device check still needs an EAS build.
