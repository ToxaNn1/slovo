---
summary: Accepted 26.12.2026. A Weekly Goal (`week-goal`, written with a `word-goal` of none) counts the Words Seen Monday to Sunday and leaves every day an Active Day at 5 XP; a Streak of 3+ that one missed day broke can be returned the next day, once in any 30 days, as a freeze record under a return id; «Показувати серію» hides only the Streak (amends 0066).
---

# A Weekly Goal, a Streak return and a switch that hides the Streak

Status: **accepted** by the owner on 26.12.2026 (plan point 9, «Серія і ціль»).

**Why.** A Daily Goal asks for Words every day; a reader with an uneven week wants a goal for the week. A Streak of weeks lost to one forgotten day pushes readers away, and ADR 0066 had no repair. Some readers feel the count of days as pressure and want it hidden while XP and the Level stay. App Store 1.0.1 shares Accounts with this build through Sync, so every new record must leave an older app's Streak and records as they are.

## Decision

**Weekly Goal.** The goal screen «Ціль і серія» offers «На день», «На тиждень» or «Без цілі». A Weekly Goal is a `week-goal` record of the XP log, written at the same instant as a `word-goal` of none: from that day the Daily Goal is none, and the Weekly Goal counts the Words Seen from Monday to Sunday of the local week, a clear of History included. A later `word-goal` (a Daily Goal or «Без цілі») ends it; at a tie of instants the week's wins. The Progress reset writes it again after its marker. It writes no `goal-met`.

**Active Day with a Weekly Goal.** A day under a Weekly Goal is an Active Day at 5 XP, as a day with no goal, so a day with few Words never breaks the Streak for a goal of the week. A Word Seen for the first time earns its Seen-Word XP while the week's Seen-Word records are under the Weekly Goal, and always for the first Words of a day that make 5 XP, so five new Words keep the Streak on any day. Old `word-goal` and `goal-met` records keep their meaning.

**Streak return.** On the day after a Streak of 3 Active Days or more was broken by exactly one missed day, the app offers it back once on each device, over the Dashboard or the Feed, whichever the reader is on after the launch splash, in the sheet «Повернути серію?». A return writes a `freeze` record of the missed day under the id `streak-return-<date>` (scoped after a reset, as every id). It keeps the Streak and adds nothing to it: the missed day gets no XP, no `goal-met` and is no Active Day. A return is offered only when no return covers a day in the 30 days before the missed one. Two devices that return the same Streak write one id, so Sync folds them into one record. Freezes stay off (owner, 19.11); a Break day is kept and so never breaks the Streak.

**«Показувати серію».** A synced setting `settings.streakShown`, on by default. Off, the Streak is hidden on the Feed's header, the Profile, Statistics, the Streak share card, the widgets, the evening Streak warning and the return sheet, and it keeps counting. «Без лічильників» still hides every counter, the Streak included.

**Compatibility.** An app that does not know a record kind or key, 1.0.1 beside this build, keeps it as it came: a pull stores the text, the XP log's schema reads it as nothing, the fold of ADR 0205 neither folds nor deletes it, and the app never pushes it back (`sync/later-records.test.ts`). 1.0.1 reads a Weekly Goal as a day with no goal and a return as a freeze of the missed day, so both apps derive the same Active Days and Streak. Old stored state opens unchanged; a reader with no `week-goal` or `settings.streakShown` sees what they saw before.

## Considered Options

- **A field on `word-goal` for the week**: rejected. An older app drops the field and reads the weekly number as a Daily Goal, which breaks its Streak.
- **A new record kind for the return**: rejected. An older app would keep it but read no cover, and show a broken Streak on the same Account.
- **Keep a Weekly Goal's days to its goal per day** (goal ÷ 7): rejected. A day with few Words would still break the Streak.
- **Sync the «shown» mark of the offer**: rejected for now. It is a device's sheet like the Streak break report; a return made on one device ends the offer on every device.
