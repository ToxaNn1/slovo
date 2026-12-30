---
summary: A Correction may carry three own Distractors (`distractors`), written in the grammatical form its standard sentence needs, which «Обери правильне» offers beside the standard form in place of other Corrections' standard forms; the content rules refuse one that is a form of the Correction itself or one on a stress trap, and a write refuses a live Correction of rarity 1; a jsonb field with no migration, and a pack table under pack format 14, where `openPack` refuses a pack without it.
---

# A Correction may carry its own Distractors

Decision of 2026-12-08, the owner's (ticket #2595).

«Обери правильне» took a Correction's three Distractors from other Corrections' standard forms, matched by grammar alone. They had nothing to do with the sentence: «Зранку я п’ю … без цукру» offered «каву», «корисну пораду», «ковбасу», «гуманітарну допомогу». The answer was plain by meaning, so even a sneaky Correction read as a joke.

## Decision

- A Correction may carry **own Distractors**: the field `distractors`, exactly three distinct texts or none. Each stands in the grammatical form the standard sentence needs and is plausible there, though clearly wrong in it; never a normative variant, a standard equivalent or the non-standard form.
- **Content rules** (rule `correction-distractor`): no Distractor is, by the Comparison Key of a Definition, the non-standard form, a standard equivalent or the standard form the standard sentence marks; a stress trap (`wrongStress`) carries none, since «Обери правильне» never asks it.
- **The Round.** A Correction with own Distractors is asked with its standard form, as its standard sentence marks it, among those three, shuffled; one without them keeps the Distractor fit of other Corrections. A stress trap is still never asked.
- **Rarity** (rule `correction-rarity`, the owner, 08.12: SLOVO does not teach what everyone knows): a write refuses a live Correction of rarity 1, new or edited. The build does not check it, so the Corrections of rarity 1 already in the content build until they are retired.
- **Storage.** The content store keeps a Correction's fields as jsonb, so there is no migration. The snapshot and the Patch carry the field; a build before it reads them as outputs (ADR 0031) and drops it.
- **Language Pack.** The pack gets the table `correction_distractors`. A build before it never reads the table, so the pack format stays 14; `openPack` refuses a pack of format 14 without it, as for the Short Definition (ADR 0211).
- No Feature Switch: without the data nothing changes.

## Consequences

- Every live non-`wrongStress` Correction gets three drafted Distractors, written only after the owner's yes on a «БУЛО / СТАЛО» (ADR 0146). Amended 25.12.2026: a second agent's check stands in for that yes (ADR 0146).
