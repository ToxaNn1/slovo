---
summary: The onboarding's «Коли нагадати про слово?» sets the Word's Notification time alone, with no Reminder, so Settings reads the one time the reader chose («09:00»); the reader adds the Reminder in Settings (supersedes the onboarding line of 0200).
---

# The onboarding's time sets the Word alone

Decision of 2026-12-10, from the owner's QA brief of 10.12 (PM-13).

ADR 0200 gave a reader who picked one time on the onboarding the Edition's default Reminder too, so Settings read «09:00, 19:00» after one choice of 09:00. The reader was asked one question and got two answers.

## Decision

- The onboarding's time becomes the Word's, with no Reminder until the reader sets one in Settings. «Без нагадувань» still switches notifications off.

## Consequences

- A new reader gets no evening Streak warning until they set a Reminder.
- Switching notifications off and on again brings back the times kept, else the Edition's defaults (ADR 0200), the Reminder among them.
