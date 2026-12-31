---
summary: Notifications have exactly two Notification times under one switch «Сповіщення»: «Слово» (the Word of the Day, default 09:00) and «Нагадування» (the evening notification, default 19:00), the Reminder always after the Word; no time is added or removed; off stores an empty list and keeps the times it took away, and on brings them back, else the Edition's defaults (amended 07.12, B-21); a stored list reads as the Word at its first time and the Reminder at its last, so lists kept before stay valid; the onboarding's time sets the Word's alone, with no Reminder until the reader sets one in Settings (10.12). Superseded in part by ADR 0243: up to 10 Word times a day, days, Word sources and the Reminder's own switch.
---

# Two Notification times: the Word's and the Reminder's

Owner decision of 2026-11-19 (audit D-10, ticket #2065).

**Why.** Settings › Сповіщення let the reader keep up to 10 times, yet since 1.0 at most two notifications come a day: the Word of the Day at the earliest time and one evening notification at the latest. The times in between did nothing, and the Settings row named times that never rang.

## Decision

- The reader has two Notification times, named in the glossary as the Word's and the Reminder's and shown in Settings as **«Слово дня»**, when the Word of the Day comes, and **«Вечірнє нагадування»**, when the evening notification (the Streak warning or «Ціль ще не виконана») comes. The Edition declares them as its default list, first the Word's, last the Reminder's (UA 09:00 and 19:00).
- One switch **«Сповіщення»** on top of the screen: on, both times are active; off, none is, and the two rows hide. Switching on again brings back the times the last switch off took away (kept on the device as `notifications.kept`), else the Edition's defaults (amended 07.12: losing one's own time to a day off was a bug, B-21). No time is added or removed.
- The Reminder always comes after the Word: a Word time at or after the Reminder's, or a Reminder time at or before the Word's, is refused, and a one-line hint says so.
- Storage stays the list of times: off is the empty list, on is `[word, reminder]`. A list kept before this ADR (up to 10 times) reads as the Word at its first time and the Reminder at its last, which is what the plan already did; one stored time is the Word with no Reminder until the reader sets one.
- The onboarding's «Коли нагадати про слово?» sets the Word's time alone, with no Reminder until the reader sets one in Settings, so Settings reads the one time the reader chose (amended 10.12, PM-13, formerly ADR 0230: one question had given two answers). A new reader gets no evening Streak warning until they set a Reminder. «Без нагадувань» switches notifications off. Superseded by ADR 0243: the onboarding's switch «Вечірнє нагадування», on by default, sets the Reminder at the Edition's evening time (UA 20:30), so a new reader gets it unless they turn the switch off.
- The Settings row reads «09:00, 19:00» (the Word's alone with no Reminder), or «Вимкнено» while off or while iOS does not allow notifications.

## Consequences

- The strings for adding, removing and counting times go; `notifications.word`, `notifications.reminder` and `notifications.orderHint` come.
- The plan (`notification-plan.ts`) is unchanged: it still takes the first and the last time.
