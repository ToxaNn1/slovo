# Lane notes (delete this folder before opening the PR)

Source: the owner's 06.12 app pass. Screenshots are on the owner's Mac only.

## Bugs
1. **«Перевір себе» (Збережене → Вчу): подвійний тап на «Далі» пропускає питання.** Стан: 4 слова на сьогодні. Кроки: Почати → відповісти → швидко 2–3 рази торкнутися «Далі». Очікувано: наступне питання (2 з 4). Фактично: одразу «3 з 4», слово «річняк» пропущене без відповіді й отримало «завтра» (як промах). Знімки: `shots/26-quiz-rapid.png`, `shots/27-quiz-rapid-next.png`, `shots/29-quiz-done.png`.
2. **Ігри «Вгадай слово» (і, мабуть, інші ігри): швидкий подвійний тап на відповідь зараховує промах у наступному раунді.** Кроки: Грати → швидко 3 рази торкнутися правильної відповіді. Очікувано: одна відповідь. Фактично: раунд 1 зараховано, гра сама перейшла до раунду 2, і решта тапів влучила в «лати» → «МИМО», мінус життя. Знімки: `shots/47-guess-answered.png`, `shots/48-guess-ghost-miss.png`.
15. **«Перевір себе»: слово в питанні без наголосу** («Мордань», «Різьбити», «Колотівка»), хоча скрізь деінде наголос є. Знімок: `shots/22-quiz-1.png`.
16. **«Перевір себе»: після останньої відповіді шторка просто закривається** — немає підсумку (скільки правильно). Знімок: `shots/29-quiz-done.png`.
17. **«Вгадай слово»: визначення різним шрифтом у різних раундах** (раунд 1 — звичайний текст, раунд 2 — жирний display). Знімки: `shots/46-guess-1.png`, `shots/47-guess-answered.png`.
18. **Фініш гри: заголовок «ЩЕ РАУНД!» і кнопка «ЩЕ РАЗ!» повторюють одне одне;** при 0 влучань «+0 XP». Кнопку «До ігор» на 17e видно лише після прокрутки. Знімки: `shots/49-guess-5.png`, `shots/53-stress-4.png`, `shots/50-guess-finish-bottom.png`.

- Item 14: Guess game: after answering, the exit X doesn't respond (unconfirmed).
- Item 7: game start freezes 270–420 ms building all rounds up front.

## Previous session's handoff
# Lane A handoff (06.12) — fix/game-input-and-start

Worktree: /Users/anton/.t3/worktrees/SLOVO/t3-2ffc4ff1-39622b69eea9435b, branch `fix/game-input-and-start` (from origin/main 38ecf3605). Nothing committed; deps installed.

## Done (uncommitted)
- Item 7 (Core): `round-plan.ts` planner is now a generator (`createRoundPlanning`); `createRoundPlanner` collects it (same contract); new `createStartPlanner` → `LaterRounds { first, at(place) }`. `enough()` skips the askable builds when History has < 15. `RoundsPlan.later` + `reaching()` in `round-machine.ts` build each Round when the Game reaches it; `replanRounds` keeps `later` on a failed replan. `game-start.ts`: lazy only when the mode's offer already says canStart, else full plan (keeps «can't start» rules). New test in `game.test.ts` («builds only the first Round…»). Core game tests 664/664 green.
- Items 1, 2 (ui): `packages/ui/src/primitives/useTapHold.ts` (performance.now). GameRound holds pick answers 400 ms after round.number changes (first Round free); AnswerBanner holds «Далі →» and tap-anywhere 350 ms from mount; DueQuizSheet holds options per place and «Далі» after a pick (400 ms), «Готово» once. ui tests green (new tests in GameRound.test.tsx «fast taps», banner hold, DueQuiz.test.tsx).

## Next
1. apps/mobile game tests: 4 files fail (lives, end, round, modes) — they tap new-Round options instantly. Plan: in `apps/mobile/src/game/test-support.tsx` spy `performance.now` on a test clock in `resetGameScreen`, add `tap(el)` that moves it +1000 then presses; use it in helpers (pickTheWordOfThePrompt, answerSurvivalRound, pickAnotherWord) and on option/banner presses in those tests (`theOption`, `wrong`, `picked`, `first`, `game-option-*`, `game-answer-banner-tap`).
2. Item 14 (X after answering): reproduce on sim (iPhone 17, 62DB5028…, own Metro 8083); header zIndex vs banner Pressable absoluteFill in GameRound/AnswerBanner.
3. Item 33: DueQuestion lacks stress — add stressed lemma (`renderStress`/`stressedVowelsOf`) in `packages/core/src/knowledge/due-quiz.ts`, show in DueQuiz.tsx.
4. Item 34: board XSaved ends with a toast; likely shown under the closing sheet — show it in `onDismissed` (apps/mobile/src/saved/learning-list.tsx). Check on sim first.
5. Items 35, 36: guess definition font per round (RoundCard/questionFace), finish poster texts (GameEndPoster, no «+0 XP», «До ігор» visible on 17e).
6. Handbook game-input page, lint, typecheck, `pnpm test:affected --concurrency=50%`, sim before/after shots, commit/PR (owner approved).
