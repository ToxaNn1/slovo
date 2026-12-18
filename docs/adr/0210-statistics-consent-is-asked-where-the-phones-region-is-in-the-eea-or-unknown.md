---
summary: Statistics consent — a reader whose phone's region (the one the Rules read, ADR 0089) is in the EEA or unknown, or whose phone's time zone is in the EEA, is asked in the onboarding with two equal choices, and nothing is sent before they choose; the choice is the one privacy switch; every other reader has it on and is told so; a reader who finished the onboarding before with no choice gets it stored off once where they would be asked (migration 10); switch `statisticsConsent` (amends 0068).
---

# Statistics consent is asked where the phone's region or time zone is in the EEA

Owner decisions of 2026-11-19 and 2026-11-28 (PRs #2159, #2160; formerly ADR 0212, merged here). ADR 0068 has «Ділитися анонімною статистикою» on for every reader until they turn it off. In the EEA the Analytics and the counters need the reader's yes first, and the privacy policy relies on it. This ADR amends ADR 0068.

**Who is asked.** A reader whose phone's region is in the EEA: the 27 states of the EU, Iceland, Liechtenstein and Norway, and the parts of an EU state that are in the EU under a region code of their own (Åland, the Canary Islands, Ceuta and Melilla, the French overseas regions). The region is the phone's region setting, the one the Feature Switch Rules read (ADR 0089). An unknown region counts as the EEA. A reader whose phone's time zone is one of the EEA is asked too, whatever the region: a phone set to region `UA` in `Europe/Berlin` is asked. The EEA time zones are those of the same states and of the parts of an EU state with a zone of their own (Büsingen, Åland, the Canary Islands, Ceuta, Madeira, the Azores, the French overseas regions). Both are read on the phone: nothing is sent to find them, and no IP or store front is read.

**Nothing before the choice.** For a reader to ask, the switch is off until they choose: no Analytics event, no Community Counter, no questionnaire counter leaves the device and none is queued. One function of the Core (`sharesStatistics`) gives the answer every sender asks: the reader's choice, else off for a reader to ask and on for any other.

**The choice is the switch.** The onboarding's second step, after the welcome, offers two equal choices. Either sets the one privacy switch of ADR 0068, which «Конфіденційність» changes later. Not allowing is no switch-off, so it sends no unit of ADR 0163. A reader whose switch holds a choice, from the step or from «Конфіденційність», is never asked again. A reader who leaves the step without a choice keeps the switch off and turns it on in «Конфіденційність»; one who finished the onboarding before this decision is settled once, below.

**Readers who finished the onboarding before this decision.** A one-time migration (user-state schema version 10) marks a reader who finished the onboarding with no choice kept. On the next opening, where that reader would be asked, the switch is stored off; they turn it on in «Конфіденційність». Any other such reader keeps the switch on. The mark goes either way, so a later trip abroad changes nothing for them.

**Everyone else** has the switch on, as before, and the onboarding says so in one line with where to turn it off.

**Own Feature Switch `statisticsConsent`.** Off, no one is asked and the switch is on until turned off, as before this ADR.

## Considered Options

- **The region alone**: rejected by the owner (2026-11-28). A reader in the EEA with a phone set to another region would be sent from without consent.
- **Leave the old readers to the in-effect answer**: rejected. The switch would turn on by itself after a change of region or zone; a stored off holds until the reader chooses.
- **Ask every reader**: rejected by the owner. Outside the EEA an honest line is enough and the numbers stay whole.
- **The region from the IP or the store front**: rejected as in ADR 0089; the IP would also be sent before the consent.
- **An unknown region counts as outside**: rejected. A wrong guess sends without consent; the other way only asks once more.
- **A Rule on the `analytics` switch by region**: rejected. A region Rule skips an unknown region, turns Analytics off instead of asking, and leaves the counters on.
- **A separate consent record beside the switch**: rejected. Privacy is one switch (ADR 0135); a kept choice is the consent.
