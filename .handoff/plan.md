# Word Chips: plan of part B (screens)

Terms: **Word Chip** (a pressable chip on a Word's card; "Badge" is taken in CONTEXT.md), **Card back**, **Chip hop**. Switch `wordChips`; off = the card exactly as before. Mock-up: `git show origin/claude/1228-word-badges:.mockups/word-badges/index.html`, section «В» (strip svg and base64 before reading, or screenshot it with Playwright).

## Core API that is ready (packages/core/src/index.ts)

- `chipHop({chips, last, opened, restedMs, busy, hoppedThisVisit, reduceMotion, roll})` → `{kind:'wait',ms} | {kind:'hop',chip} | {kind:'none'}`; `none` is final for the visit. `roll` 0..1 is drawn once per card per visit. When `busy` ends the UI resets `restedMs` to 0; a hop cut by a touch counts as `hoppedThisVisit`.
- `chipWords(words, card, like)` → up to 3 Words; `words` from `composition.categoryEntries('word', id)`; `like`: `'category' | 'partOfSpeech' | 'region' | Register`. Rows through `buildEntryRow`.
- `createWordChipsOpened({userState})` → `count()` (0–3), `markOpened()`; pattern: `apps/mobile/src/feed/gestures-hint.ts`.
- Strings `wordCard.chips`; the Mix button uses `dashboard.category.inMix/add/partlyInMix`. The UI sets the capital of «Чоловічий рід» and the bold «цей».

## Screens

- `EntryCardSlots` (packages/ui/src/entries/EntryCard.tsx) gains `chips?`, built in `useEntrySlots` (apps/mobile/src/entries/entry-actions.tsx), used by feed.tsx, categories/list-feed.tsx and entries/entry-screen.tsx (`EntryDetails`). Only `card.kind === 'word'` with the switch on. The app reads the data, the UI draws `WordChipBack`.
- Chip look: `PressedTile` depth `key`, line border, right chevron, 32 pt high with hitSlop to 44 that never overlaps a neighbour. A synonym absent in SLOVO: flat, dashed border and a plus (only with `ownWords` on, else a plain chip). In `WordHeadline` (EntryCardHead.tsx: part of speech, registers, Category) and the synonyms of WordTabs.tsx. Antonyms stay plain. In the red panel of EntryDetails: cream tiles with ink text, and the Category chip is added there. The closed red card of the Word of the Day (WordHero) is unchanged. Concealed by Self-check: chips press, no hop.
- Turn: rotateY with perspective, 350 ms, UI thread. The front stays mounted (its tab is kept) and is hidden from touch and VoiceOver while turned. The back is mirrored, red shadow on the left. Reduce Motion: crossfade.
- Back: «‹ {word}» 44 pt with the kind at the right, title as a header that takes VoiceOver focus, `TitleRule`, content in `PagerScrollView` (scrolls inside the card, the Feed swipe still turns the page), buttons at the foot. Front up again once the FeedPage phase is `waiting`. On the Entry screen the whole details turn into a framed card under `topInset`.
- While turned `SwipeMarks` takes no swipe, gives no mark actions and hides its stamp.
- Category back: reuse `CoverPicture` of mix/MixCategoryCover.tsx (export it) in a 112×96 sunken box, description, counts with Known, Subcategory, 3 Words, «Слова теми» → `openScreen('/category/<id>')` (check the way back lands on the card), Mix button sharing the logic of `useCategoryScreen` (the last Category stays, toast `lastCategoryHint`). A quiet Category: no counts, no Mix button.
- Word rows and «Відкрити картку»: the place's own `onOpenWord`; a synonym's meaning from `entryCard(id)`, which writes nothing. «Додати в мої слова»: `useOwnWordForm(...).add(text)` and its `sheet`.
- Hop: springy translateY of about 6 pt on ONE chip, only in phase `current`, screen focused, app in the foreground, nothing pronounced (export a hook from entries/pronunciation-button.tsx), no hint or sheet (`useSheetOnScreen`, `useSwipeDemo`), only chips on the visible tab. `last` stays in memory for the app run.
- No black text on red. Sizes only from tokens/entry.ts. Reanimated modules: `'use no memo'` and the opt-out list of packages/ui/eslint.config.js.
- Tests: ui jest (turn, way back, swipes off, focus, one hop, touch, Reduce Motion), mobile jest for each of the three places, switch off as before.

## Known limits

- «Ще слова звідти» and «Ще такі слова» look only in the Word's own Category.
- `pnpm deps` is red until the screens import the 7 new Core exports, types too; drop the ones left unused from the index.
