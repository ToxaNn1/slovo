# SLOVO — App Store Optimization draft (18.12.2026)

A draft for the owner. Nothing here is changed in App Store Connect. Store copy is in Ukrainian (and English for the English localisation); the reasoning is in English, as the repo requires.

App: SLOVO, id6839821318, live since 15.12.2026, free, Education (secondary Reference), iPhone only, version 1.0, 3 ratings in the UA storefront.

## 1. What the store holds now

The repo holds no store metadata (no fastlane, no `metadata/` folder; `editions/uk/edition.json` only sets `displayName: "SLOVO"`). The live values come from the iTunes Lookup API and the public page `apps.apple.com/ua/app/id6839821318` on 18.12.

| Field                    | Now                                                                                                       | Source                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------ |
| Name                     | `SLOVO: рідкісні слова` (21 of 30)                                                                        | Lookup API               |
| Subtitle                 | not set: the page shows the category «Education» in its place                                             | public page              |
| Keywords                 | not public; ranks below suggest it holds «суржик», «синоніми», «забуті», «наголоси», «кросворд»           | inferred, **припущення** |
| Promotional text         | not visible in the Lookup API or the page                                                                 | —                        |
| Description, first lines | «Мова багатша, ніж ти думаєш. SLOVO повертає рідкісні й забуті українські слова — ті, яких ти ще не чув.» | Lookup API               |
| Localisations            | Ukrainian only (`languageCodesISO2A: ["UK"]`)                                                             | Lookup API               |

The owner should paste the current keywords field into the PR so the proposal can be compared word by word.

## 2. Search results in the UA storefront (iTunes Search API, `country=ua`, top 50, 18.12)

| Query                                                | SLOVO  | Who leads (ratings)                                                                 |
| ---------------------------------------------------- | ------ | ----------------------------------------------------------------------------------- |
| рідкісні слова                                       | **1**  | SLOVO is the only result                                                            |
| забуті слова                                         | **1**  | SLOVO leads                                                                         |
| синоніми                                             | 6      | БезСуржику, soloviy, Mova                                                           |
| суржик                                               | 7      | БезСуржику (3 367), soloviy (55), Слова українською (633)                           |
| наголоси                                             | 29     | Наголоси НМТ: 2027 (11), Mova (1 378), Просте ЗНО/НМТ (3 258)                       |
| кросворд українською                                 | 30     | Crosswordium (1 138), Українські кросворди (672)                                    |
| slovo                                                | **15** | Slovo (1), Slovo: Books Reading Tracker (7) … **Slovo: Learn Russian Daily is 6th** |
| українська мова                                      | —      | Тест з державної мови (8 494), Mova (1 378), БезСуржику (3 367)                     |
| українські слова                                     | —      | Learn Ukrainian words with ST (234), Влучно (178)                                   |
| словник                                              | —      | VoCat, Reverso, СЛВНК — тлумачний словник (3), UA Dictionary (366), СУМ (258)       |
| тлумачний словник                                    | —      | Український Тлумачний Словник (32), UA Dictionary, СУМ                              |
| вивчати українську, learn ukrainian, Ukrainian words | —      | beginner courses for foreigners (Learn Ukrainian …, Mova - Learn Ukrainian)         |

Search volumes are not public; which query is "big" is **припущення** from the competitors' rating counts.

What it says:

- SLOVO owns its niche phrases («рідкісні слова», «забуті слова») and is close on «синоніми» (6) and «суржик» (7), nothing broad yet. Apple indexes the name, subtitle and keywords field only, never the description, so the empty subtitle is the cheapest unused 30 characters on the page.
- «українська мова» and «словник» are held by apps with thousands of ratings; SLOVO can reach them only as a combination of words across fields (Apple joins words from name + subtitle + keywords of one localisation), not by beating them head-on in the first weeks.
- English queries («Ukrainian words», «learn ukrainian») are beginner-course territory. SLOVO is monolingual and for people who already speak Ukrainian; chasing «learn» would bring installs that leave and rate low.

### Name clash: «Slovo: Learn Russian Daily» (id6793219472)

- Seller Hulya Masharipov, Education, version 1.6.1 (05.09.2026), 15 interface languages, an AI speaking coach, 22 ratings in the US.
- On the query «slovo» in Ukraine it ranks **6th, SLOVO 15th**. A person who heard of SLOVO in a TikTok and types the name may land on the other app first. This is the main risk the store page has today.
- Fixes, in order: (1) ratings: the in-app rating prompt after a success (#2727) is the lever that moves brand rank; (2) every link from the site and the social networks goes straight to `apps.apple.com/app/id6839821318` (already true for `/tt` and `/ig`), so people do not need to search; (3) an English localisation whose name says «Ukrainian» (section 5) so the two never look alike in a results list; (4) say «SLOVO» together with «рідкісні слова» in videos, so people search the phrase SLOVO wins.
- No trademark claim is suggested here; that is a legal question for the owner.

## 3. Ukrainian localisation (uk): current vs proposed

### Name (30)

- Now: `SLOVO: рідкісні слова` (21)
- Proposed: **keep it.**
- Why: it already ranks 1st for its phrase, and the descriptor in Ukrainian is what tells it apart from the other «Slovo». Every longer variant with «наголоси» or «слово дня» goes over 30 characters (`SLOVO: рідкісні слова, наголоси` is 31). Renaming a 3-day-old app also resets the little recognition it has.

### Subtitle (30)

- Now: not set.
- Proposed: **`Слово дня, наголоси, кросворд`** (29)
- Why: three of the app's real features, each a query people type («слово дня», «наголоси», «кросворд»). The subtitle weighs more than the keywords field, so «наголоси» (now 29th) and «кросворд» (now 30th) should climb. No word repeats the name; «Слово» differs from «слова» on purpose: Apple does little stemming in Ukrainian (**припущення**), so both forms are worth having.
- Option B: `Українська мова: слово дня` (26) — aims at the largest query but against apps with 3–8 thousand ratings; worth testing after the app has some ratings.

### Keywords (100, comma, no spaces, no word from the name or subtitle)

**`українська,мова,українські,словник,тлумачення,забуті,архаїзми,діалектизми,суржик,лексика,синоніми`** (97, 11 words, no repeats)

Why each:

- `українська,мова` — joins into «українська мова»; with «слово» from the subtitle also «слово мова» combos.
- `українські` — with «слова» from the name makes «українські слова», where SLOVO is now absent.
- `словник,тлумачення` — «тлумачний словник» / «словник» searchers; SLOVO gives meanings, so it is relevant.
- `забуті,архаїзми,діалектизми` — the exact content of the Edition (rare, archaic, dialect words) and long-tail queries no big app targets.
- `суржик` — already ranks 7th; keep it.
- `лексика,синоніми` — school and editor queries close to the app.
- Left out on purpose: SLOVO, рідкісні, слова, слово, дня, наголоси, кросворд (already in name/subtitle); «НМТ» (the app is not exam prep, users would leave); «вивчати» (beginner intent).
- Change keywords at most once in two weeks and together with a version, then compare the positions (section 2 is the baseline).

### Promotional text (170, can change any time without a review)

Now: not visible. Proposed for the holidays:

> Новий рік — нові слова. Щоранку одне рідкісне українське слово з наголосом і прикладом, кросворд дня та ігри на наголоси. Додай віджет — і слово завжди поруч.

(158) Why: it sits above the description, is seasonal (change it in January), and names the widget, a feature people notice on a friend's screen. It is not indexed, so it is written for the reader, not for search.

### Description: the first three lines (what shows before «більше»)

Now: «Мова багатша, ніж ти думаєш. SLOVO повертає рідкісні й забуті українські слова — ті, яких ти ще не чув.»

Proposed:

> Одне рідкісне українське слово щодня — з наголосом, тлумаченням і прикладом.
> Кросворд дня, ігри на наголоси й значення, колекції з повтореннями.
> Мова багатша, ніж ти думаєш. Тримай слово.

Why: the current opening is a good line but says what the app _feels_ like, not what it _does_. Most people never tap «більше», so the first lines should name the daily ritual and the two most-used features; the brand line moves to the third line. The rest of the current description stays as it is (it already says «SLOVO безкоштовний» and mentions no payment).

### Screenshot captions (5, in this order)

| #   | Headline                | Second line                   | Screen                                  |
| --- | ----------------------- | ----------------------------- | --------------------------------------- |
| 1   | Слово дня               | Щоранку — нове рідкісне слово | Word of the Day with stress and example |
| 2   | Гортай слова, як новини | Стрічка рідкісних слів        | Feed                                    |
| 3   | Кросворд дня та ігри    | Наголос, пари, анаграми       | Daily crossword or the Games tab        |
| 4   | Як правильно?           | Наголоси, кальки й суржик     | «Як правильно?»                         |
| 5   | Слово стає твоїм        | Колекції, повторення, віджети | Collections + a Lock Screen widget      |

Why: the first two screenshots show in search results, so they carry the two promises that match the subtitle (Слово дня, рідкісні слова). Every headline is ≤ 23 characters and every second line ≤ 29, so they hold two lines on the smallest frame; the words come from the app's own UI terms (Слово дня, Стрічка, Ігри, «Як правильно?», Колекції), so the screenshot matches what the user sees after install.

## 4. Rules checked

- Free forever: no price, premium, subscription or future payment anywhere; «безкоштовний» stays as now.
- No «made by AI» wording.
- Russia is mentioned only by naming the competitor «Slovo: Learn Russian Daily» in section 2.
- Every length counted by script: name 21, subtitle 29, keywords 97 (uk) and 100 (en), promotional 158.

## 5. English localisation (add en-GB first, then en-US with the same text)

Why at all: per Apple's localisation table the Ukraine storefront also indexes **English (U.K.)** metadata (**перевірити** in App Store Connect help — the web sources found today did not show the table row), which doubles the keyword budget in Ukraine. en-US is what Ukrainians in the US and Canada see. The copy must be honest that the app itself is in Ukrainian, or English speakers looking for a beginner course will install, leave and rate low.

| Field            | Proposed                                                                                                                                                     | Length |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| Name             | `SLOVO: Ukrainian Words`                                                                                                                                     | 22     |
| Subtitle         | `Rare vocab, stress, crossword`                                                                                                                              | 29     |
| Keywords         | `ukraine,vocabulary,dictionary,accent,obscure,archaic,language,native,quiz,mova,surzhyk,synonym,games`                                                       | 100    |
| Promotional text | A rare Ukrainian word every morning, with stress mark, meaning and example. Daily crossword, stress games, collections with review. The app is in Ukrainian. | 156    |

Description, first three lines:

> A rare Ukrainian word every day — with its stress, meaning and an example.
> A daily crossword, games on stress and meaning, and collections that come back for review.
> For people who speak Ukrainian and want more of it. The app is in Ukrainian.

Screenshot captions (en): 1 «Word of the Day — a new rare word every morning»; 2 «Scroll words like news»; 3 «Daily crossword and games»; 4 «Say it right: stress and common slips»; 5 «Make the word yours — collections, review, widgets». The screenshots themselves stay the Ukrainian UI.

Why: «Ukrainian» in the name is what separates SLOVO from «Slovo: Learn Russian Daily» in any English results list and is the word diaspora searches start with. «native», «mova», «surzhyk» pull Ukrainian speakers typing in Latin; «learn» and «beginner» are left out on purpose.

## 6. What the owner decides

1. Subtitle: A `Слово дня, наголоси, кросворд` (recommended) or B `Українська мова: слово дня`.
2. Keep the name (recommended) or not.
3. Add the en-GB (and en-US) localisation now or after the first keyword cycle.
4. When to ship the keywords: with the next version, then re-run the positions table two weeks later.
5. Paste the current keywords field so the change can be compared.
