---
summary: A Rarity Range whose top is 1 filters Corrections as if its top were 2, the lowest rarity a live Correction is written in (ADR 0228), so «лише 1», which the Rarity Test sets for a reader who knows none of its Words, never empties «Обери правильне» and «Впиши слово»; the refusal for too few Corrections names «Рідкість» beside their categories (amends 0217).
---

# Corrections read a Rarity Range top of 1 as 2

Decision of 2026-12-10, from the owner's QA brief of 10.12 (PM-10).

ADR 0217 lets the Rarity Range filter every kind, and ADR 0228 refuses a live Correction of rarity 1. A new reader who answers «Не знаю» on «Рівень» and knows none of the Rarity Test's Words gets «лише 1», so no written Correction is ever in range: «Обери правильне» greys out and says to bring back Correction categories that are all on.

## Decision

- The Rarity Range filters a Correction with its top lifted to 2 when it is 1; every other range, and every other kind, is filtered as before. «лише 1» holds the Corrections of rarity 2.
- The refusal for too few Corrections names both causes: «Розшир «Рідкість» або поверни категорії виправлень».

## Consequences

- A reader at «лише 1» meets the least sneaky Corrections on the Feed and in the Game, never an empty kind.
- The rarity bars in Settings still read «лише 1»: the lift is a rule of the kind, not the reader's setting.
