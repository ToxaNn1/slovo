---
summary: Accepted 24.12.2026. The one app ships to Google Play as `app.slovo.uk` from the same code and version as iOS; the first Android release has the Word widget and no App Intents, Spotlight or Sign in with Apple; a manual GitHub Actions workflow on a Linux runner builds the Android development client and runs the Maestro pass on an emulator with screenshots; EAS Build makes only the builds that leave CI, on the owner's word; Android work changes the iOS fingerprint once, with the next iOS store build (amends 0226).
---

# The one app ships to Google Play as app.slovo.uk

Proposed by spec #2834 (Android release) and recorded by ticket #2836. Status: **accepted** by the owner on 24.12.2026 (the package name, and the one change of the iOS fingerprint).

**Why.** ADR 0001 and 0065 intend an Android app, but nothing says how it is named, built or checked. The owner has no Android phone and wants no Android Studio on the laptop, and most work runs in cloud sessions, which have no emulator.

## Decision

- **One id.** The Android package is the AppConfig's `bundleId`, `app.slovo.uk`, the same id as in the App Store. The AppConfig names the Android build profiles (one development profile and one store profile per Update channel, ADR 0167) and the adaptive icon (a foreground layer, its background colour and a monochrome layer for a themed icon). The splash is the plain colour of each Theme, as on iOS.
- **The first release is the app without its Apple-only parts.** No App Intents, Spotlight or Sign in with Apple. The Apple-only config plugins stay silent on an Android prebuild.
- **Only the permissions the app uses.** The network, notifications, their return after a restart, vibration, and the exact alarm. Notifications declare `SCHEDULE_EXACT_ALARM` (never `USE_EXACT_ALARM`, which Google Play keeps for alarm clocks and calendars): on Android 12+, while notifications are on and the reader hasn't allowed it, Settings › Сповіщення shows the row «Точний час», which opens the system page «Alarms & reminders»; with it each notification comes at its minute on most phones (some makers' Androids hold it back by minutes to save battery), without it Android may show one up to an hour late (#2888). When the reader takes it away, Android stops the app and cancels its exact alarms, so no notification comes until the app is opened or the phone restarts, and no code of ours can catch that moment; the storage, overlay and microphone permissions that libraries bring are removed.
- **The look happens in CI.** A manual GitHub Actions workflow on a Linux runner builds the Android development client and runs the Maestro pass on an emulator, with screenshots. A real phone confirms what an emulator cannot: notification timing, sound, haptics, speech, Google sign-in.
- **EAS Build** makes only the builds that leave CI (a Play upload), on the owner's word: a debug APK for development, an app bundle for `beta` and `production`, with the version code kept remotely as the iOS build number.
- Amends ADR 0226: CI gains a Linux runner for Android.

**Amended (2026-12-30, #2834).** The widget is in the first release, on the owner's word: one resizable home-screen widget in Kotlin (`apps/mobile/modules/widget`) with the look of iOS's (small 2×2, medium 4×2, large 4×4), in the Widget Mode Усі слова and the phone's light or dark appearance. A new Entry comes every hour and at midnight. It has no buttons, no Pinned Word action in the app, no Widget Quiz and no lock-screen widget.

## Considered options

- EAS Build for every look: rejected, each look would cost a build and an hour.
- A local emulator: rejected for now, the owner's choice.
- A package name after the domain (`org.slovoapp…`): rejected, one id for both stores keeps one field and the links already written.
- Keeping the iOS fingerprint unchanged: rejected. `@expo/fingerprint` hashes the whole public Expo config as one source for every platform, so any `android` key changes the iOS hash. A fingerprint transform that drops `android` for iOS, or Android settings written by mods instead of config keys, would be fragile (eas-cli, Xcode and Gradle compute the fingerprint in separate processes) and a mistake there breaks OTA updates silently (ADR 0167).

## Consequences

- The iOS fingerprint changes with 1.1.0's store build, which carries both 1.1.0's own native changes and Android's (the `android` config, `expo-navigation-bar`). The value first recorded here, for Android over 1.0.2, no longer holds; the new one is known only once EAS computes it for the merged tree. The Android integration branch reaches `main` only together with that store build; until then `ota-update.yml` refuses an update whose fingerprint matches no iOS build, so readers of an earlier build keep getting OTA updates only from code without it.
- A native ticket checks the iOS fingerprint and names any change in its report.
- The Play closed test adds at least 14 days between the first upload and production.
