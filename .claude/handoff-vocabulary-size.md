**Goal**: owner's brief (Vocabulary Size Test «Скільки слів ти знаєш?»), heavy mode, branch `feat/vocabulary-size` (pushed, last 6ac2cb7). Push only to it; NO PR.
**Done**: Core + tests (vocabulary-size.test.ts 20, texts, share card), openapi, analytics catalogue test, ShareCardKind `vocabularySize`; ui: VocabularySizeCard/List/Result + test, tokens `vocabularySizeLayout` + roles in tokens/game.ts, `rarityRangeLabel` exported; mobile: `src/vocabulary-size/{vocabulary-size.ts,vocabulary-size-screen.tsx}`, routes `app/game/vocabulary-size.tsx`, `app/settings/vocabulary-size.tsx`, app-pass.yaml steps. Typecheck green for core/ui/mobile.
**Open**:

1. Hub card: in `apps/mobile/src/app/game/index.tsx` ModeScreen, `useVocabularySizeCard()`, render `<VocabularySizeCard testID="vocabulary-size-card" …onPress={() => openScreen('/game/vocabulary-size')}/>` above the crossword block (reuse `styles.crossword` spacing).
2. Settings: `settings-list-learning.tsx` row: when `edition.isFeatureEnabled('vocabularySize')`, the rarity row's label/subtitle = `editionStrings.vocabularySize.card.title/line`, opens `/settings/vocabulary-size`; else old row. Update/extend `settings/rarity-test-retake.test.tsx`.
3. CONTEXT.md term «Vocabulary Size Test» beside Rarity Test (grep "Rarity Test").
4. `pnpm lint`, `pnpm typecheck`, `pnpm test:affected` (tail output); `apps/mobile` app-pass.test, edition-files tests.
5. Commit (noreply author from .github/owner-email, as the brief says), push.
6. Report in Ukrainian: strings (editions/uk/strings.json `vocabularySize`, `share.vocabularySize`), 51 made-up words (edition.json `vocabularySizeMadeUpWords`; rejected перемжитися, морхлий, мережчати, присмурок; goroh unreachable), sync (synced records `vocabularySize.result.<instant>`, older apps keep undeclared keys), doubts: top uses corrected share; root check is a first-letters heuristic; Hidden Entries may be asked; Share label reads «Я знаю близько. 7 000. із…»; global CLAUDE.md gmail vs brief noreply. No simulator here: list the visual checks left (SE/Pro Max, themes, large text, VoiceOver, Reduce Motion). Handbook page скільки-слів.md text in report.

**Before the PR**: delete this file (git rm) in the last commit.
