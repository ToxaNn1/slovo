---
summary: Settings › Сповіщення holds the whole schedule on one screen: 1 to 10 Word notifications a day split evenly from the first time to the last (the times between rounded to 5 minutes), the days of the week they come on, the Word sources «Нові», «Улюблені», «На повторення» (at least one day and one source on), and the evening Reminder «Нагадати про серію» with its own time, every day; the Core plans within the 64 pending notifications iOS keeps, the Reminders and the farewell included; the schedule is a `device-only` record, and a stored list of times opens as one Word a day at its first time and the Reminder at its last. Supersedes ADR 0200 in part.
---

# The notifications on one screen

Owner decision of 2026-12-26 (plan point 8, «А»).

**Why.** ADR 0200 left one Word a day and one evening Reminder. Readers who want more Words, fewer days or their Favorites back have no way to say so, and the screen has room for it.

## Decision

- Under the switch «Сповіщення», in grouped cards: «Скільки разів на день» (a stepper, 1 to 10), «Коли» (the first and the last time, or one time row with one a day, and the line «Прийдуть: 09:00, 14:45 і 20:30.»), «У які дні» (seven day toggles), «Які слова» (chips «Нові», «Улюблені», «На повторення») and «Серія» (the switch «Нагадати про серію» and its time). The sound switch and the iOS-denied line stay as they were.
- The Word times of a day are split evenly from the first to the last, the ones between rounded to 5 minutes; a time the rounding puts on another is left out. The first stays before the last, and the Reminder after the first (`order`, as ADR 0200).
- The days and the sources apply to every Word notification; at least one of each stays on (`last`). The sources take turns over the times of a day, in the order new, Favorites, Due; a Due Word is one due for Review on the notification's day. A source with no Word left gives a new Word, so a notification never goes empty for it. The first time of a day still carries the Word of the Day, a new Word, whatever the sources.
- The evening Reminder is ADR 0200's evening notification (the Streak warning or «Ціль ще не виконана») with its own time; it comes every day, whatever the days of the week. On a day with no Daily Goal, a Weekly Goal's included, it says «Сьогодні ще не було слова» while the day is no Active Day and no Word was Seen on it, and the line under its switch says so (amended 27.12: before, a reader with no Daily Goal got the Streak warning alone).
- iOS keeps 64 pending notifications. The plan holds at most 64, the Reminders and the farewell of the polite pause included, and leaves out the latest past it: more a day reach fewer days ahead. With 10 a day and the Reminder, the plan still reaches 5 days ahead; that sets the stepper's most.
- The schedule is the record `notifications.schedule`, `device-only` like the times. `notifications.times` keeps saying whether notifications are on, written as ADR 0200 reads it (`[first, reminder]`, empty while off). Without a schedule record, the stored list (or the one the last switch off kept, else the Edition's defaults) opens as one Word a day at its first time and the Reminder at its last, every day, new Words: exactly what ADR 0200 planned, so nothing is written until the reader changes something. A list of ADR 0200 holds at most one Word time, so no reader's old times are uneven and none needs keeping as exact times.
- The onboarding's «ДЗИНЬ!» shows «Слово дня» at the Edition's morning time, the switch «Вечірнє нагадування», on, and «Час увечері» at the Edition's evening time while it is on, each row opening the time picker. «Готово» sets one Word a day at the Word's time and, with the switch on, the Reminder on at its time, refusing a Reminder at or before the Word; with the switch off the Reminder stays off. «Без нагадувань» switches notifications off (amended 26.12, plan point 11: before, the step set one Word with the Reminder off, and a new reader got no evening notification until they found Settings).

## Consequences

- ADR 0200's «exactly two times» and «at most 2 a day» go; its switch, its order rule and its storage of the list stay; its onboarding rule gives way to the one above.
- A Word notification and the Reminder may share a time, so the device names each notification by its kind as well as its time.
- The record is never pushed, and a device-only record the Account holds is ignored on pull, so an app from before this ADR (1.0.1) never sees it.
