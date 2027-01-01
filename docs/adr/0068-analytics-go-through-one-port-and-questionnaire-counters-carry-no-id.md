---
summary: Analytics go through one Core port behind the one privacy switch on the screen «Конфіденційність» (0135); the anonymous id is the Install id (0089); questionnaire counters carry no reader id; a reader in the EEA is asked first (0210); switching off sends one anonymous unit (0163); every event says whether the reader is signed in (0225) and the platform the app runs on.
---

# Analytics go through one port; questionnaire counters carry no reader id

The owner must measure D1/D7/D30 retention and goal completion and learn who the readers are, with no one identifiable. The earlier rule allowed only anonymous Community Counters and named Analytics among the things to avoid; spec #1358 adds Analytics with the reader's consent.

**Amended by ADR 0210.** The switch is on by default only outside the EEA: a reader whose phone's region is in the EEA or unknown, or whose time zone is in the EEA, is asked in the onboarding, and nothing is sent before they choose.

**Amended by ADR 0163.** Switching the privacy switch off sends one anonymous unit at that moment and nothing after.

**Amended by ADR 0089.** The anonymous Analytics id is the Install id, one random id the app makes at first launch and keeps until reinstall, not an id PostHog makes; it is also the key of rollouts and variants. The analytics Feature Switch follows the rules of ADR 0089 like every other, and the Community Counters and questionnaire counters still carry no id of any kind.

**One port.** The Core composition gains the port `track(event, properties)` with a typed event union for the 1.0 list: onboarding steps and questionnaire answers, Daily Goal chosen and changed, Game started and finished, the Daily Crossword, Review and Quick Question answers, Daily Goal met, freeze used, Break started, Streak broken, new Level, Badge, notification opened, Share Card shared, Account created, setting changed, screen viewed, Seen, Known and Unknown, Favorites. The Core emits an event where it changes state. The default adapter does nothing. The app shell provides the PostHog adapter: EU host, an anonymous id, no session recording, no tracking prompt, no advertising id, no location, no contacts. The Core imports nothing from PostHog or React Native (ADR 0006). The PostHog adapter adds to every event the platform the app runs on, `platform` (`ios` or `android`), given to it by the app shell, so Аналітика and Безпека read an Android Install beside an iPhone; it names a kind of phone, never a reader, and PostHog's own `$os_name` (the React Native SDK's; `$os` on the web) already said as much, and Аналітика falls back to it for an event without `platform`.

**One switch, one screen.** «Ділитися анонімною статистикою» gates the adapter, the Community Counters, the questionnaire counters and the words the search did not find (the privacy policy names all of them). It sits on the screen «Конфіденційність» beside the Data export, not in the Settings list (ADR 0135). Off, nothing is sent and nothing is queued (apart from the one unit of ADR 0163). A Feature Switch of the analytics adapter is required of every Edition and is turned on or off remotely by Rules (ADR 0089). A batch of Community Counters changes the backend counted but the device failed to take off its unsent changes (the write failed, or the app was killed between the answer and the write) is sent and counted again; the owner accepts that, since a batch id would be one more id sent with the counts.

**Questionnaire counters.** A backend endpoint takes anonymous per-answer increments, like Community Counters: no Session, no reader id, no device id, the Edition in the body, no per-reader rows, rate limits. The same answers also travel as properties of the anonymous Analytics id, which links to nothing else.

**The privacy policy** (ADR 0049) changes with this decision: it must name Analytics, the questionnaire counters and the switch. The policy names them (ADR 0049).

## Considered Options

- **Analytics through an SDK called from screens**: rejected. The Core would miss events, and tests would need the SDK; a port keeps one place and a fake in tests.
- **A device id or the Account id as the analytics id**: rejected. The owner must not tell who a reader is.
- **A separate switch for analytics**: rejected. Privacy is one switch, one screen (ADR 0135).
- **Session recording and the tracking prompt**: rejected. They add a prompt and data SLOVO does not need.
