# Word depth, wave 1: БУЛО / СТАЛО

Drafts only: nothing was written to any content database (ADR 0146). Read from the public snapshot of the Edition `uk` on 2026-12-18 (16,465 live Words).

## Counts

| Field                | Drafts | Basis                                                                    |
| -------------------- | -----: | ------------------------------------------------------------------------ |
| `shortDefinition`    |    200 | rarity 1: 9, 2: 34, 3: 52, 4: 72, 5: 33; 54–80 characters, 72 on average |
| `etymology`          |    100 | rarity 1: 18, 2: 82; confidence high 93, medium 7                        |
| Word History, images |      0 | out of this wave                                                         |

Why only 200 Short Definitions: ADR 0211 allows one only beside a primary Definition over 80 characters. Of 2,876 such live Words, 2,656 already have one; the 220 left are the whole pool, and the 200 of lowest rarity are here (the other 20, rarity 5, wait for wave 2). The other ~13,600 Words without a Short Definition need none: the games show their primary Definition.

## Rules followed

- **Short Definition** (ADR 0211, CONTEXT.md): a second wording of the primary Definition only, never of an extra Definition; 80 characters or fewer; not the primary's text; never the Lemma, and also no word that gives it away (стрільниця → «вели вогонь», not «стріляли»; медогонка → «бджолиний продукт»). The same senses as the primary: a primary with «; про людину — …» keeps both parts.
- **Etymology**: the Edition's own plain Ukrainian (ADR 0146), one or two sentences in the house style of the 10,481 existing ones: no foreign script, meanings in «», no dictionary quote. A Word was left out when its origin is disputed (каюк, бурлака, гармидер, чумак, йолоп …) or when the sense in the snapshot differs from the one the known etymology is about (бубон here is the drum, not the Greek «пах»). The `source` column names the reference the claim rests on for the owner's check (ЕСУМ, Фасмер, СІС = словник іншомовних слів); the record's `sources` stay «Власна лексикографічна редакція». `origin` (the «Звідки слово» language code) is not set: a separate decision.
- NFC, apostrophe ʼ (U+02BC) only. All 300 records pass the shared content rules (`pnpm content check word`) apart from `unique-lemma`, which fires only because `check` treats an edit as a new record.

## The file

`word-depth-wave-1.json`: one row per field, `id`, `lemma`, `field`, `before` (null today), `after`, `source`, `note` (rarity, lengths, confidence), `approved` (false on every row).

To write: set `"approved": true` on the rows you accept (edit `after` if you like), then `pnpm content word-depth .review-2026-12-18/word-depth-wave-1.json --edition uk` for the dry run and the same with `--apply` to write. The edits land as held drafts in the Content queue (ADR 0220).

## 10 sample pairs

| Word       | БУЛО (primary Definition / etymology)                                                                          | СТАЛО                                                                                                   |
| ---------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| гончарство | Ремесло виготовлення посуду та інших речей із глини на крузі й випалювання їх у печі.                          | Ремесло, у якому з глини роблять на крузі посуд і випалюють його в печі.                                |
| пупок      | Невелика ямка посередині живота, що лишається на місці перерізаного звʼязку дитини з матірʼю після народження. | Ямка посередині живота, слід від звʼязку дитини з матірʼю до народження.                                |
| коралі     | Низки червоних намистин зі скелетів морських поліпів, давня окраса українського жіночого вбрання.              | Червоне намисто з морських поліпів, давня окраса українського вбрання.                                  |
| конка      | Міська рейкова дорога з вагонами, які тягли запряжені в упряж тварини; була поширена в XIX столітті.           | Міська рейкова дорога XIX століття з вагонами, які тягли коні.                                          |
| склодув    | Майстер, що формує подихом через трубку з розплавленої маси пляшки, вази та інші вироби.                       | Майстер, що подихом через трубку формує з розплавленої маси пляшки й вази.                              |
| корпія     | Пух із ниток, висмиканих зі старого полотна, який колись клали на рани замість вати.                           | Пух із ниток старого полотна, який колись клали на рани замість вати.                                   |
| куліш      | (немає етимології)                                                                                             | Запозичено з угорської мови, де подібне слово означає «просо». — ЕСУМ, висока                           |
| папороть   | (немає етимології)                                                                                             | Давнє прасловʼянське слово, споріднене з «перо»: розсічене листя рослини схоже на пірʼя. — ЕСУМ; Фасмер |
| катавасія  | (немає етимології)                                                                                             | Від грецької назви церковного піснеспіву, буквально «сходження» … звідси й «плутанина». — ЕСУМ; Фасмер  |
| атропін    | (немає етимології)                                                                                             | Від латинської назви беладони, яку дали на честь Атропи — тієї з мойр, що перетинала нитку життя. — СІС |
