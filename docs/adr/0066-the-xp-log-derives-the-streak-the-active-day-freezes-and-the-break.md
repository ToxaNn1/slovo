---
summary: An append-only XP log derives XP, Level, Active Day (goal met, or ≥5 XP with no goal), Streak, freezes and Break, merged by id; the Daily Goal replaces the Daily Limit. Amended by 0205, 0244.
---

# The XP log derives the Streak, the Active Day, the Level, freezes and the Break; the Daily Goal replaces the Daily Limit

The Daily Goal is a number of Words Seen per local day, one of the Edition's options (UA: 10, 25, 50, with 10 highlighted) or none. A day with a goal is an Active Day once the goal is met, a day without one at 5 XP. A Seen Word earns the Edition's `seenWord` XP (on a day with a Daily Goal set, also for Words Seen earlier that day: CONTEXT.md, XP).

A Progress reset is a reset marker in the XP log; every derived value below, Badges and Best results included, folds only the records after the latest marker, and the Daily Goal in force is written again after it. The log stays append-only and Sync is unchanged.

A running Break can be ended early with «Завершити перерву»: it then covers only the days before that day. The reader has 7 Break days in any 30 days in a row, so a Break day comes back for a later Break as it leaves the 30 days.

Until 1.0 an Active Day was a day on which the app was opened, so scrolling alone kept the Streak, and the Daily Limit asked the reader to stop. Spec #1358 adds a learning game that rewards effort: XP, Levels, a Daily Goal, Streak freezes, a Break and Badges, all computed from one log.

**The XP log.** A module of the Core composition keeps an append-only log per Edition. Every record has a unique id, a local date, a time, a kind and an amount. The kinds: XP for a learning action with its source (Game Round, finished Game, Best result, Daily Crossword, Review answer, Quick Question, Seen Word); the Daily Goal set for a day; a freeze consumed; a Break started (start date, length); a Badge earned (Badge id, date). The local date comes from the injected clock and time zone.

**XP.** XP comes only from learning actions and Words Seen. The UA Edition's defaults: a Round answered right 1, a finished Game with at least half the answers right +5, a new Best result +5, the Daily Crossword 15, a Quick Question answered right 2, a Seen Word 1, a Review answer 1 with at most 10 XP a day. Known on a new Entry, Learned, a Streak day, the first visit of the day, sharing and the Word of the Day give 0. A mistake takes nothing away; a Game has no daily cap. The amounts, the ≥50% rule, the Review cap and the Level curve come from the Edition config, so they change with an update and not with a Core release.

**Derived, never stored:** total XP; Level and progress (50 XP for level 1, each level up to 10 costing 10% more than the one before, then 120 XP each, no top; a Level locks nothing); today's XP and goal state; Active Days (a local date on which the goal is met, or with at least 5 XP when no goal is set, plus the Active Days recorded before 1.0, which stay); Streak and Best Streak; freezes held; Break eligibility.

**Streak, freezes, Break.** A day counts once it is an Active Day. A new reader holds 2 Streak freezes, gains one for every 7 Streak days and holds at most 2; a held freeze covers a missed day automatically. A missed day with no freeze and no Break resets the Streak; there is no repair. Freezes cover the run of missed days up to yesterday only when the freezes held cover all of it; a longer run resets the Streak and keeps the freezes, since spending them would save nothing. A consumed freeze is a record of the day it covers, by an id made of that date, so two devices that cover the same day merge into one record; a freeze holds its day even after the `streakFreezes` switch turns off. The Streak days 1 to 7, 14, 30, 50, 100, 200 and 365 offer a progress Share Card once the day is an Active Day (the Core's `STREAK_MILESTONES`); the app shows no Streak-day celebration today, only the Core share card exists. While the `xpLog` switch is off, opening the app still records an Active Day, as before 1.0. A Break lasts up to 7 days, at most 7 Break days in any 30 days in a row, is free, and its days keep the Streak without adding to it. The Streak and Best Streak are derived from the log by local date, so every device agrees.

**The Daily Goal.** Chosen in onboarding from the Edition's options and recorded per day in the log. A change applies from the same local day and a day already met stays met; a reader who skipped it has no goal. The Daily Goal replaces the Daily Limit, which is retired; «Може, на сьогодні досить?» after 50 distinct Seen Entries, once a local day, never locking the Feed, takes its place as a Feed Notice. The Feed order is Feed Notice, due Review, Quick Question, the rest.

**Confirmed Entries and Badges.** Badges and the Profile count confirmed Entries: Known on a Review of 7 days or later, or answered right in a Game or a Quick Question. The Core holds a catalogue of Badge conditions evaluated against the XP log, Knowledge Marks, Best results and the Daily Crossword record. The Edition chooses its Badges, names them, gives each a short symbol its mark shows, and adds its own from the catalogue's parameterised kinds. Earning one appends a record; a Badge is never removed and gives no XP. The Game's XP records carry what the conditions read: a Round's record its Game Mode and, on a right answer about a Word, that Word's rarity; a finished Game's record its Game Mode, and it is a win when at least half of its Rounds were right. A Badge's condition is evaluated after each change of the XP log, the confirmed Entries and the Streak, and the badges screen shows each unearned Badge's progress. The Badges have their own Feature Switch `badges` and need the XP log.

**Sync.** XP log records merge as a set union by id (ADR 0041), across devices and on first sign-in, so totals never double. The backend stores them per Account per Edition (ADR 0030). The contract and the server Core gain the record shape; there is no new sync mechanism. Offline, everything is computed on the device.

**Amended by ADR 0205.** The records of a local date more than 30 days past are kept inside XP days, one record per day that holds each of them by its id, and merge by id as before.

**Amended by ADR 0244.** A Weekly Goal beside the Daily Goal, its days Active at 5 XP; a Streak of 3 or more that one missed day broke can be returned the next day, once in any 30 days, as a freeze record under a return id (the repair rejected below, now the owner's choice); «Показувати серію» hides only the Streak.

**Switches.** Each part has its own Feature Switch, required of every Edition and turned on or off remotely by Rules (ADR 0006, 0089). «Без лічильників» (it replaced «Приховати Серію») hides XP, Level, Streak, celebrations and in-Game XP feedback while counting goes on.

## Considered Options

- **Keep opening the app as an Active Day**: rejected. Scrolling would still keep the Streak.
- **Store the Streak and total XP as fields**: rejected. Two devices would disagree; a log merged by id derives the same numbers everywhere.
- **Repair a lost Streak (paid or free)**: rejected. The Streak stays honest.
- **Daily XP cap in the Game**: rejected. The reader plays as long as they like.
- **Levels that unlock content**: rejected. Nothing waits behind a Level.
- **Keep the Daily Limit beside the Daily Goal**: rejected. Two daily numbers confuse; the 50-Seen Notice keeps the care for the reader's time.
