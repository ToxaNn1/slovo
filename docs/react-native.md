# React Native guide

How to write screens and components in `apps/mobile` and `packages/ui`. `CONTEXT.md` and `docs/adr/` win over this guide; `docs/design/README.md` maps the design to the tokens.

## Where code lives

- **Route file** (`apps/mobile/src/app/**`): composition only. It reads hooks, branches on states (empty → content), assembles `@slovo/ui` components and wires navigation and confirmations. Aim for a screen you can read top to bottom in one pass.
- **Opening and readiness**: every screen draws over the open Language Pack and composition, behind their gates in `apps/mobile/src/app/_layout.tsx` (`Opened`), so a route never checks for loading or a failure. The SLOVO ID screen alone puts its content under the gate of the Account, which opens apart. A hook reads a module with `useSubscribed(useComposition().favorites, ({ list }) => list)`; a source that opens apart from the composition binds the same way. An opening can be reopened while the app runs: read modules through `useComposition()` on each render, and keep no React state over a module that outlives the value it came from.
- **Hook module** (`apps/mobile/src/<domain>/<feature>.ts`): data shaping for a screen — grouping, sorting, building section keys, formatting through the Edition's strings. Expose one hook per screen need (a hook such as `useHistorySections()`, an illustration, not an existing name) and export the type of its output, so the route file imports the type instead of writing it inline.
- **Core** (`@slovo/core`): rules and pure functions, language-agnostic and free of React (ADR 0065, 0006). Time and randomness come in as arguments (`CLAUDE.md`: "Inject time and randomness").
- **UI** (`@slovo/ui`): every visual primitive — buttons, text roles, rows, headings. It takes data and callbacks through props and strings through `EditionProvider`. Its domain folders build on `primitives/`, which build on `providers/` and `decor/`; none of these three imports a domain folder (dependency-cruiser's `ui-layers-import-no-domain-folder`).
- **Folders**: each package groups its modules into `<domain>/<feature>` folders named after the `CONTEXT.md` domains (`entries/`, `saved/`, `feed/`, `game/`, `mix/`, …), the same name in `packages/core`, `packages/ui` and `apps/mobile`. A domain's module goes into its folder even when it is the only one; a loose file at the root of `src/` is the top or the shared base; a test sits beside its module; a folder has no `index.ts` barrel, except `packages/ui/src/tokens/` (one import path for the tokens) and `packages/contracts/src/edition-strings/`. `apps/mobile/src/app/` holds routes only, and the app's config plugins sit in `apps/mobile/plugins/`.
- **Tabs** (`apps/mobile/src/shell/edition-tabs.tsx`): a route that lives beside the tab bar but has no button (an Entry, Search, a Collection link) hides its button with `noTabButton`, never `href: null`. Expo Router 58 turns `href: null` into a hidden tab and sends a focused hidden tab back to the first one, so the route could never be opened. A tab's first screen comes from its route files, not from a runtime `initialRouteName`, which Expo Router 58 ignores when it seeds the tab's stack; a first screen that depends on the Edition is opened on the tab's `tabPress`, as the fourth tab opens the Profile.
- Extract a named subcomponent when a JSX block has its own meaning (a header bar, a day heading, an empty state) or grows past about 20 lines. Pass it data and callbacks; keep hooks that fetch data in the route file or hook module.

## Styling

- Static styles go in one `StyleSheet.create` at the bottom of the file; theme values join them through a style array: `style={[styles.title, { color: colors.ink }]}`.
- Take every size from `@slovo/ui` tokens: `space[n]` for spacing, a type role for text (`typeStyle(role, tokens)` with `{...roleTextSize(role)}` on the text, or `roleSize(role)` for text that scales itself; the role carries the font family, weight and how its text follows the phone's text size, so no text names its own `maxFontSizeMultiplier` or `allowFontScaling`; a text that needs another rule takes another role), `minTouchTarget` for tap areas, `useTokens()` for colours. A size missing from the tokens goes into `packages/ui/src/tokens/` with a doc comment, then gets used: into the file of the area that uses it (`feed.ts`, `entry.ts`, `game.ts`, `profile.ts` for the Profile and Saved, `onboarding.ts`, `settings.ts`, `share.ts`, `chrome.ts` for navigation, sheets, toasts and shared controls), or into `base.ts` when screens of several areas share it (the Theme's colours, shared type roles, spacing, shadows, wedges, motion). A type role goes into its area's `<area>TypeRoles` the same way, and into `baseTypeRoles` only when several areas set text in it; `tokens/type.ts` joins them into `typeRoles`. `tokens/index.ts` re-exports every file, so imports never name an area file. A literal size, spacing, radius or hex colour, a size kept in a constant of its own (`const CHIP_GAP = 8`), or a hand-written `fontWeight` or `fontFamily`, outside the `tokens/` folder (tests aside) fails lint.
- A pressable piece of text, a label style or a row shape that two screens need becomes a component in `@slovo/ui`.

## Lists

- Render collections through `FlatList` / `SectionList` (virtualized) with `keyExtractor` returning a stable id such as `entryId`. `ScrollView` is for short, fixed content like a settings page.
- Memoize derived list data (`useMemo`) in the hook module. The React Compiler memoizes components and hooks, but not the modules that opt out of it, and existing hand memoization stays; add new hand memoization only where it is measurable.

## Gestures and animation

- One `GestureHandlerRootView` wraps the app in `apps/mobile/src/app/_layout.tsx`, and screens and components rely on it. A screen does not add its own wrapper. The exceptions are in `packages/ui`: `BottomSheet` keeps one inside its Modal, which is its own native root, and `VerticalPager` keeps its own.
- Build gestures with Gesture Handler 3's hooks (`usePanGesture`, `useTapGesture`, `useCompetingGestures`), not the deprecated `Gesture` builder. Memoise the config with `useMemo` and start each of its callbacks with `'worklet'`: only a config written inline in the hook's call is workletized for you. A scroll view that runs alongside a gesture is Gesture Handler's `ScrollView` with `simultaneousWith={gesture}`.
- Animate with Reanimated shared values and `useAnimatedStyle` so motion runs on the UI thread. Respect `useReduceMotion()` for every animation.
- A module with Reanimated, Worklets or gesture-handler code starts with `'use no memo'`, so the React Compiler leaves it alone, and joins the opt-out list of `packages/ui/eslint.config.js`.

## Safe area and platform

- Use `SafeAreaView` / `useSafeAreaInsets` from `react-native-safe-area-context` and name the `edges` a screen needs (tab screens: `['top']`).
- Small platform differences go through `Platform.select`; large ones go into `.ios.tsx` / `.android.tsx` siblings.

## Accessibility

- Every `Pressable` carries `accessibilityRole` and an `accessibilityLabel` from the Edition's strings, and a tap area of at least `minTouchTarget` (use `hitSlop` for small icons).
- Section and screen titles carry `accessibilityRole="header"` (the heading components in `@slovo/ui` already do).
- Text in the Edition's language spreads `voice` from `useEdition()` so VoiceOver reads it in that language.

## Confirmations and choices

- SLOVO draws its own confirmations and choices. `Alert.alert` and `ActionSheetIOS` are not used, because the system's look is foreign to the app.
- A single destructive confirmation uses `ConfirmationDialog` from `@slovo/ui`: a title, an optional message, a destructive action and a cancel action. The caller owns `visible` and turns it off in both callbacks (`onDestructive`, `onCancel`); a tap beside the dialog and the system back gesture ask `onCancel`. Examples: clearing History, deleting a Collection.
- A choice between different actions uses a `BottomSheet` with a row per action and the cancel last. It stays a sheet when the state leaves one option on offer. Example: hiding an Entry from its card, whose options are this Entry, its Category or Corrections.
- Do not open a sheet for a single action and its cancel; that is a confirmation, so it uses `ConfirmationDialog`.
- Build both from the Edition's strings, and give the flows in `apps/mobile/maestro/` the button texts to tap.

## Strings and conditionals

- UI text comes from `editionStrings` (`apps/mobile/src/edition/edition.ts`). `fill` from `@slovo/contracts` puts values into `{placeholders}`; a count picks its CLDR plural form (`Plural`).
- Conditional JSX uses a boolean: `items.length > 0 && <X />`. A bare number before `&&` renders outside `<Text>` and crashes.

## Testing hooks

- Give each screen root, row and action a `testID` (`history`, `history-row-${entryId}`, `history-clear`) for Maestro flows in `apps/mobile/maestro/`.
- Test hook modules, Core functions and the pure functions of `@slovo/ui` (through its published subpaths such as `@slovo/ui/tokens`) with Vitest through their public seams, in `*.test.ts` files.
- Test a component of `@slovo/ui` in a `*.test.tsx` file beside it, which Jest runs with jest-expo and React Native Testing Library. Render it from `@slovo/ui` inside the providers it needs, find what you check by role and label, text or `testID`, and pass time with `jest.useFakeTimers()`. Render a component with a gesture under a `GestureHandlerRootView`, as the app's layout puts one at its root: Gesture Handler 3's `GestureDetector` throws without one, in Jest too. Drive a gesture with Gesture Handler's `fireGestureHandler`, finding it with `getByGestureTestId` by the `testID` the component puts in the gesture hook's config (`VerticalPager`'s swipe is `${testID}-swipe`). Jest cannot measure views, so a `ReanimatedSwipeable` never opens there and its actions take no press; reach them through their accessibility actions. Check behaviour, not snapshots. Screens are covered by Maestro.
- Test how the app's routes open and close screens in a `*.test.tsx` file in `apps/mobile/src`, which Jest runs with Expo Router's test renderer (`renderRouter`). Render a route map of the app's real layouts with stand-ins for screens that need the composition, pass device ports as props, and check the path and the screens on each stack. Render both kinds through `apps/mobile/src/shell/test-render.ts`: `renderInGestureRoot` for a screen or component and `renderRoutes` for a route map, each under the gesture root. Hand the routes a link with its `sendLink(url)`: Expo Router follows `url` events through the mock of `expo-linking` and copies that module's functions once per test file, so a spy set up in a test reaches only the first test; the helper keeps one listener for the whole file. `apps/mobile/src/entries/notification-taps.test.tsx` is the pattern.
- An agent may run one or two Maestro flows to check its own change; the full app pass runs on the owner's command or before a release, on the laptop or in the manual CI workflow `maestro.yml` (ADR 0226), never on a PR's CI. A ticket writes no flow but the app pass: a change that adds, renames or removes a route of `apps/mobile/src/app` updates its step in `apps/mobile/maestro/app-pass.yaml`, which `app-pass.test.ts` checks in CI. A ticket that changes a screen carries one screenshot of that screen against its board. The version's visual pass updates the flows; the full app pass is `pnpm app-pass`, against the one Metro on port 8082.
- Before a release, check the cold start on a Release build for the simulator against the real API, never only on the dev client with test states (owner, 21.12): on a new install and on the second open, tap «Розкрий слово» the moment the splash's wipe shows the Dashboard and again within the first second after it, and see the Word open on that tap. Review the first run and the onboarding on the same build. The splash takes every touch until its wipe covers the screen, so a tap sent while it still plays proves nothing.
