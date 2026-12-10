# Options that disagree with their sentence: «Англіцизми» and «Обери правильне»

Checked on 2026-12-10 against `origin/main` (af4c886) and the live snapshot
`GET /v1/editions/uk/content/snapshot` (content version 27969).

## How

Every live Correction (381 not retired, 354 that play) was parsed with
`CorrectionSchema` and run through `correctionMode.buildRound` and, for the
100 anglicisms, `anglicismMode.buildRound`, with the uk Edition loaded by
`loadEdition` and every live Correction eligible.

## Code

Not at fault for live content.

- Every Correction that plays has its own three Distractors (ADR 0228), so
  every Round offers the standard form as its standard sentence marks it.
  In 423 Rounds the right option was that form every time, never the
  dictionary form.
- The reported case now reads right. «Офер» (`c_askqbm`) offers
  «Вона отримала пропозицію / винагороду / відмову / подарунок від нової
  компанії.»
- The dictionary-form fallback («Я довго шукати цей рецепт.») runs only for
  a Correction without own Distractors. None is live. The bundled seed
  (`editions/uk/seed-snapshot.json`, 96 Corrections, none with Distractors)
  still takes it, but the app's pack is built from the live backend, not the
  seed. Changing the fallback would contradict the `Distractor` entry in
  `CONTEXT.md`, which describes it, so it is left as is.

## Content

I read 275 of the 354 sets by eye and found no Distractor in another case,
number or gender than the form its sentence needs. Those 275 are the 196
sets with a Distractor whose last letter differs from the standard form's,
and the 79 other sets whose sentence inflects the main equivalent. I did not
read the remaining 79 sets one by one: their standard form is the main
equivalent as written, and every Distractor ends in the same letter.

Three Corrections hold Distractors written with «…» for a form marked in
parts, while the right option joins its parts with a space. That makes the
three wrong options stand out by their shape alone:

| Correction | Type   | Standard sentence                                     | Right option      | Own Distractors                                                | Suggested                                                |
| ---------- | ------ | ----------------------------------------------------- | ----------------- | -------------------------------------------------------------- | -------------------------------------------------------- |
| `c_pzqviw` | calque | Студенти ставили лекторові запитання.                 | ставили запитання | ставили … умови · передавали … записки · приносили … книжки    | ставили умови · передавали записки · приносили книжки    |
| `c_tkkmuz` | calque | Погода має велике значення для врожаю.                | має значення      | здобуває … значення · втрачає … значення · зберігає … значення | здобуває значення · втрачає значення · зберігає значення |
| `c_vuo4z1` | calque | Школярі розвʼязали на занятті три задачі з геометрії. | розвʼязали задачі | обговорили … задачі · переписали … задачі · отримали … задачі  | обговорили задачі · переписали задачі · отримали задачі  |

All three are calques, so «Англіцизми» never shows them; «Обери правильне»
does. Nothing was written to the content database. The «Suggested» column
needs the owner's yes («БУЛО / СТАЛО», ADR 0146).
