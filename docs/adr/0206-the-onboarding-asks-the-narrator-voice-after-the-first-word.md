---
summary: The onboarding runs СЛОВО → ДОЗВОЛИШ? (ADR 0210, where asked) → ТРИМАЙ! → ГОЛОС → ГРАЙ! → РІВЕНЬ? → НАВІЩО? → ЗВІДКИ? → ЦІЛЬ → ДЗИНЬ!; «ГОЛОС» picks the Narrator Voice under the Feature Switch `voiceStep`, which depends on `narratorVoice`; «ОБИРАЮ» saves the voice picked and «Пропустити» keeps it as it was (supersedes the step list of 0067).
---

# The onboarding asks the Narrator Voice after the first Word

Decision of 2026-11-22, the owner's call (design `XObVoice`, «SLOVO Onboarding Voice»).

**Why.** The reader hears the first Word on its card a step earlier, so the voice that reads every Word is best chosen right then, not found later in Settings.

## Decision

The steps, in order, each shown only under its switch: the welcome, the statistics consent (ADR 0210), the first Word (with a Word of the Day), **«ГОЛОС»** (`voiceStep`), «ГРАЙ!» (`playStep`), «Рівень» and «Навіщо» (`questionnaire`), «Звідки?» (the source question), the Daily Goal (`dailyGoal`), «Коли нагадати про слово?» (`notificationTimeStep`). `ONBOARDING_STEPS` in `@slovo/contracts` is the one list; amended by ADR 0210 (the consent step).

«ГОЛОС» shows the Edition's Narrator Voices. A tap picks a voice and reads the sample Word in it; a voice is picked also while nothing can sound. «ОБИРАЮ» saves the picked voice as the Settings › «Голос диктора» choice and goes on; «Пропустити» skips the step alone and keeps the voice as it was, so a reader who taps nothing keeps the Edition's default. The Core only places the step; the choice is the setting's.

`voiceStep` depends on `narratorVoice`, so the step is never shown while the reader cannot choose a voice.
