---
summary: The development machine builds and runs the iOS app locally (Xcode 27.2 on macOS 27.2); EAS Build stays for device builds, TestFlight and the App Store; an agent may run one or two Maestro flows to check its own change (supersedes 0004).
---

# Native builds run locally; EAS ships to devices and stores

Owner decision of 2026-12-05. This ADR supersedes ADR 0004.

**Why.** ADR 0004 sent every native build to EAS because the old laptop was pinned to macOS 14.5 and Xcode 16.2. It named its own exit: a machine with a current Xcode. The development machine is now an M5 Pro (18 cores, 24 GB) on macOS 27.2 with Xcode 27.2, so the reason is gone, while waiting for a cloud build for every native check still costs hours and a share of 15 iOS builds a month.

## Decision

- **Local builds.** The development client and the widget extension are built locally for the iOS Simulator (`expo prebuild`, then `expo run:ios` or `xcodebuild`), and a native change is checked on the simulator right after it is written. Native changes no longer wait for a batch.
- **EAS for devices and stores.** EAS Build makes every build that leaves the machine: device builds, TestFlight and the App Store, still only on the owner's word.
- **Maestro.** An agent may run one or two flows itself to check its own change. The full app pass (`pnpm app-pass`) runs on the owner's command or before a release. The manual CI workflow `maestro.yml` stays as ADR 0004 described it.
- **Load.** At most one agent uses a simulator or Metro at a time (owner, 07.12: more overloaded the laptop), and one Metro runs on port 8082, started only after the owner's yes.

## Consequences

- A ticket with native code checks it on the simulator instead of listing it for the next EAS build; a cloud session, which has no simulator, still lists it under «Owner checks».
- Sign-in, StoreKit and push still need a stock simulator or a device; a device check still needs an EAS build.
