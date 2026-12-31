---
summary: An append-only XP log derives XP, Level, Active Day (goal met, or ≥5 XP with no goal), Streak, freezes and Break, merged by id; the Daily Goal replaces the Daily Limit. Amended by 0205, 0244.
---

# The XP log derives the Streak, the Active Day, the Level, freezes and the Break; the Daily Goal replaces the Daily Limit

Until 1.0 opening the app kept the Streak, so scrolling was enough, and a Daily Limit asked the reader to stop. Spec #1358 rewards effort instead, all of it computed from one log.

**Amended by** ADR 0205 (records older than 30 days are folded into XP days) and ADR 0244 (a Weekly Goal; a Streak that one missed day broke can be returned; «Показувати серію» hides only the Streak).

## Decision

- **One append-only XP log per Edition is the only thing stored.** XP, Level, today's goal, Active Days, the Streak, the freezes held and the Break are derived from it. Records merge as a set by id (ADR 0041), so totals never double and every device agrees. A Progress reset is a marker in the log, not a deletion.
- **XP comes only from learning and Words Seen.** Knowing a new Entry, a Streak day, opening the app and sharing give none. A mistake takes nothing away, and a Game has no daily cap. The amounts and the Level curve are Edition configuration.
- **A Level locks nothing.**
- **An Active Day** is a day whose Daily Goal is met, or one with a little XP when no goal is set. Active Days from before 1.0 stay.
- **The Daily Goal is optional** and recorded per day: a change applies the same day, and a day already met stays met.
- **A freeze covers a missed day by itself.** Freezes are spent only when they cover the whole run of missed days, since otherwise they would save nothing. A spent freeze is a record named by its date, so two devices make one.
- **A Break is free and keeps the Streak without adding to it**; its days are limited within any 30 and come back as they leave that window. It can be ended early.
- **Badges read confirmed Entries**: known on a late Review, or answered right in a game. A Badge is never taken back and gives no XP. The Core holds the conditions; the Edition picks and names its Badges.
- **«Може, на сьогодні досить?»** takes the Daily Limit's place: a Feed Notice once a day that never locks the Feed.
- **Each part has its own Feature Switch.** «Без лічильників» hides the numbers while counting goes on. With `xpLog` off, opening the app still records an Active Day.

The numbers live in `editions/<edition>/edition.json` and the Core's progress modules; CONTEXT.md defines the terms.

## Rejected

- **Opening the app as an Active Day**: scrolling would still keep the Streak.
- **The Streak or the XP as stored fields**: two devices would disagree.
- **Repairing a lost Streak**: rejected here, later allowed in a narrow form by ADR 0244.
- **A daily XP cap in the Game**: the reader plays as long as they like.
- **Levels that unlock content**: nothing waits behind a Level.
- **The Daily Limit beside the Daily Goal**: two daily numbers confuse.
