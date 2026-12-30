---
summary: React Native and Expo; the JavaScript side also runs in Expo Go, the native targets only in the development build; the widget is native: SwiftUI over an App Group on iOS, Kotlin and RemoteViews over the app's private folder on Android.
---

# React Native + Expo, with the widget written natively

SLOVO is built with React Native and Expo (TypeScript), run as an Expo development build rather than in Expo Go. Two things drove the choice: the owner already knows React, and the same code can later ship to Android, where most Ukrainian phones are. The home-screen widget is the exception. WidgetKit cannot run JavaScript, so the widget is written in SwiftUI and reads data the app shares through an App Group.

**Amended (2026-11-14).** The JavaScript side of the app also runs in Expo Go, where the owner tests it: the app has paths of its own for it (`apps/mobile/src/shell/expo-go-fonts.ts`, the notifications adapter). The native targets (the widget, the App Group, Spotlight, App Intents) run only in the development build.

**Amended (2026-12-30, #2834).** Android's widget is native too: Kotlin and `RemoteViews` in the local module `apps/mobile/modules/widget`, reading the same Widget Snapshot from the app's private folder. A launcher loads no font of the app's, so the widget's process draws each text in the Edition's fonts as a mask and the layout colours it. The prebuild writes the Edition's colours, fonts, texts and art into the module's resources (`plugins/android-widget.ts`), taken from what it writes for iOS's widget.

## Considered Options

- **Swift + SwiftUI**: the best fit for widgets and notifications, but it is a new language for the owner and covers iOS only.
- **Expo Go alone**: rejected because it cannot include native targets such as a widget extension or App Groups.
