# Content sourcing tool

Dev-only tooling, never shipped in an app. It turns a list of Lemmas into draft Words for the UA Edition, taken from real dictionaries (and picks such a list from an open headword list: [`source:lemmas`](#word-candidates-sourcelemmas)):

- **[goroh.pp.ua](https://goroh.pp.ua)**, the main source:
  - «Тлумачення»: Definitions, Examples with their authors, register labels, part of speech, gender and Stress, from the explanatory dictionary the page cites (СУМ-20 up to П'ЯТЬ, СУМ-11 after it). The draft records that citation exactly as goroh prints it, with the goroh address. Definitions and Examples are copied word for word; only the markers СУМ puts in front of an Example (`* У порівн.`, `* Образно.`) are dropped, and the Latin look-alikes the dictionaries put into Cyrillic words (the `i` in `вiд`) are written in Cyrillic. Labels count whether goroh names them in full or prints them as bare abbreviations (`заст.`, `діал.`). A label on a meaning marks the Word only when every meaning carries it: СУМ may label just the first meaning `заст.`. Articles from other dictionaries or written by a language model are never drafted from.
  - «Словозміна»: Stress, part of speech and gender when the article lacks them (asked only then).
  - «Синонімія»: Synonyms, from Karavansky's and the mphdict synonym dictionaries only.
  - «Етимологія»: etymology from ЕСУМ.
- **СУМ-11** on [sum.in.ua](https://sum.in.ua), or the newest copy in the [Wayback Machine](https://web.archive.org): asked only with `--sum auto|direct|wayback`, for Lemmas goroh has no explanatory article for (sum.in.ua was down at every check of November 2026, so it is off by default). Both addresses go into the sources (`url` and `archivedUrl`). Each host gets one quick try per run; once it refuses or times out, it is skipped for the rest of the run.

Every command checks its drafts against the Edition's existing records, read from its content snapshot (ADR 0090): `--snapshot <file>`, else the backend's at `$SLOVO_API_URL` (`GET /v1/editions/{id}/content/snapshot`); with neither it exits 2 and drafts nothing, never against an empty Edition, and it never reads the Edition folder's content files. The dictionaries are Ukrainian, so the tool refuses an Edition in any other language. Every field comes from one of these sources. What they leave open stays empty and is flagged. A human or an agent writes the ready drafts through the write API with `pnpm content add <kind> <drafts folder> --edition <id>`; the CLI never writes the Edition folder.

## Run it

Write a Lemma list, one Lemma per line, with the Category and rarity you chose for it, or `?` for a Category you assign after sourcing. `#` starts a comment.

```text
# lemma     category id      rarity
мжичка      nature-weather   2
коса        household-crafts 1
```

```sh
pnpm source:words path/to/lemmas.txt --edition uk
```

| Option                             | Default                 | Meaning                                                                     |
| ---------------------------------- | ----------------------- | --------------------------------------------------------------------------- |
| `--edition <id>`                   | required                | The Edition whose Categories, Stress rules and id registry apply.           |
| `--out <dir>`                      | `tools/sourcing/review` | The review folder (git-ignored).                                            |
| `--cache <dir>`                    | see below               | Fetched pages and the shared request schedule.                              |
| `--sum off\|auto\|direct\|wayback` | `off`                   | The sum.in.ua fallback: neither, the site then the archive, or one of them. |

### Running several at once

Every run on the machine shares one cache: `--cache`, else `$SLOVO_SOURCING_CACHE`, else `$XDG_CACHE_HOME/slovo-sourcing`, else `~/.cache/slovo-sourcing`. Through it, parallel runs (one per worktree, say) are polite together:

- a page is fetched once, by whichever run asks first, and read from disk by every other run, now and later; any other answer, a 404 included, is asked again on the next run, except the ЕСУМ 404s of `source:lemmas`, which are kept, so a rerun of a large pick does not ask goroh again;
- each host gets at most one request every 2 seconds across all runs, booked in a schedule file under `hosts/` behind a lock; a machine that shares the host with runs elsewhere (several conveyor waves on cloud machines, say) names a longer interval of its own in `$SLOVO_POLITE_INTERVAL_MS` (milliseconds, never under 2000), which every sourcing and content command of that machine keeps;
- on HTTP 429 or 503, or a failed connection, goroh gets a rest of 5, 10, 20 and then 40 seconds, which every run honours, before the Lemma is reported as `fetch-failed`. Each back-off is printed, and the totals are in the report.

## What comes out

Each kind of Entry writes into its own folder of the review folder; Words go to `review/words/`.

- `review/words/drafts/<id>.json`: drafts that pass the Word schema and the Language Pack build's own checks (Stress, alphabet, Category, Correction links, duplicate Lemma) against the Edition's existing content. Each has a new opaque `w_` id that the Edition doesn't use yet.
- `review/words/incomplete/<id>.json`: drafts that lack required data (for example, no source marks the Stress), and drafts whose Lemma is already a Word of the Edition, Retired or not. The report says what is missing.
- `review/words/review-report.md`: everything a human must decide, per Lemma and per draft. Then the «Ready drafts» list, one line per ready draft: id, Lemma, Category (`?` when unassigned), Example count and the first 55 characters of the primary Definition. It ends with the «Run metrics», which the CLI prints too: lines read, ready drafts, the yield (ready drafts per line read), requests to the network and from the cache per ready draft, and the wall-clock minutes of the run.

### Category after sourcing

A line whose Category is `?` is drafted as usual, without a Category: about four in five candidates fail in the dictionaries, so the writer categorises only what came through. A draft that is otherwise ready goes to `drafts/` flagged `category-unassigned`; its build checks run with a stand-in Category that needs no Word History. `pnpm content check` and `add` refuse it until the writer sets `categoryId` (a Category that requires a Word History needs one written by hand).

| Flag                  | Meaning                                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `no-entry`            | СУМ-11 has no article for the Lemma (the addresses tried are listed). No draft is written.                                       |
| `fetch-failed`        | goroh kept refusing or rate-limiting after the last back-off; run again later.                                                   |
| `homonym`             | СУМ has several articles; each became its own draft. Synonyms and etymology are left to assign.                                  |
| `needs-assignment`    | Synonym groups or ЕСУМ articles the tool can't tie to one draft.                                                                 |
| `category-unassigned` | The list left the Category as `?`: the draft has none, and `content check` refuses it until the writer sets one.                 |
| `several-stresses`    | The Lemma has more than one valid Stress; all are kept.                                                                          |
| `stress-unresolved`   | No source marks the Stress, or goroh lists different ones.                                                                       |
| `sources-disagree`    | СУМ and goroh differ on Stress, part of speech or gender.                                                                        |
| `missing-data`        | No source names the part of speech or the gender.                                                                                |
| `plural-only`         | A noun with no singular; its gender is `plural-only`.                                                                            |
| `unmarked-examples`   | СУМ prints the Examples without italics; they are left out and the Definition is cut.                                            |
| `other-labels`        | СУМ labels with no register to map to, and labels of the other meanings, listed so nothing is lost silently.                     |
| `spelling-differs`    | СУМ-11 spells the headword differently (it predates the letter ґ).                                                               |
| `existing-entry`      | The Lemma is already a Word of the Edition (its ids are listed, Retired ones marked); the draft goes to `incomplete/`.           |
| `check`               | Something worth a glance, e.g. an etymology taken from the ЕСУМ article of a related word (the source title names that article). |

## Filters of `source:words`

`source:words` keeps out of `drafts/` what passes the build but a human would refuse. Each such draft goes to `incomplete/` with an issue and one of these flags:

| Flag              | Meaning                                                                                                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cross-reference` | The primary Definition only points at another article («Зменш. до вікно», «Див.…», «Те саме, що…»), with or without a register label in front, so it explains nothing on an Entry card. |
| `region-missing`  | A dialect Word (the dialectal register label) whose sigla give no Region (below): add one from a cited source, or drop the Word.                                                        |

**A dialect Word's Region comes from the sigla.** For a Word with the dialectal register label (not a homonym), `source:words` reads the sigla of its one Грінченко article (the index of `source:hrinchenko`, when built) and the sigla that close the senses of its one ЕСУМ gloss on goroh «Етимологія» (`src/regions.ts`). Грінченко's regional collections (`Шух.` Гуцульщина, `Вх. Уг.` Закарпаття, `Вх. Лем.` Карпати, `Желех.`, `Вх. Зн.`, `Гол.` Західна Україна, `Федьк.` Буковина і Покуття, `Галиц.` Галичина) and counties (`Пирят. у.` Полтавщина, `Волч. у.` Слобожанщина, `Канев. у.` Наддніпрянщина, `Брацл. у.` Поділля …, matched by the start of the name, as the OCR misreads the rest), and ЕСУМ's dialect dictionaries (`Шух`, `Дз`, `ВеУг`, `О`, `ВеЛ`, `Ж`, `ВеЗн`, `Ва`, `Чаб`) give a place. Only a Region the Edition already shows is set: one Region, or several western ones as «Західна Україна». The draft cites Грінченко or ЕСУМ and is flagged `region-sourced` with the sigla, to check; places far apart, or places with no such Region (Чернігівщина, Волинь, Полісся …), leave it `region-missing` with a `check` flag naming them. A siglum of a book or a general dictionary (`Ном.`, `Кв.`, `Г`, `Нед`) gives no place.

**A cross-reference is followed one step.** When a Lemma's only article points at another Lemma, `source:words` reads the Lemma it points at (the first word after the marker, Stress and homonym index dropped) and:

- drops the Lemma, flagged `cross-reference` with the reason, when the Lemma it points at is a Word of the Edition (Retired ones too) or common (Zipf in `wordfreq` 2.5 or more);
- else drafts the Lemma it points at in its place, with the rarity of its own Zipf on the bands of ADR 0146 and the line's Category, flagged `followed-reference`;
- else, when no dictionary has the Lemma it points at, drafts the cross-reference as before, to `incomplete/`.

Only one step: a Lemma it points at that only points further stays a `cross-reference` in `incomplete/`.

**No explanatory article.** A Lemma neither goroh's explanatory dictionaries nor СУМ-11 has is drafted from Грінченко (below) when its index has it, else from ЕСУМ's gloss on goroh's «Етимологія» page (the gloss of the article it heads, or of its variant under another headword; `«тс.»` does not count): ЕСУМ as the Source, no Definition, flagged `write-fresh` with the gloss. ЕСУМ explains a word but does not prove it, so the draft also carries the issue that a normative dictionary must be cited before it is ready. A Lemma neither has is flagged `no-entry`.

The reference markers live in one list, `REFERENCE_MARKERS` in `src/word-filters.ts`; the next marker is one more line. They match case-insensitive at the start of the Definition.

A Lemma list line whose Category is one of the Edition's `categoriesRequiringHistory` (in the UA Edition `repressed-words` and `chameleon-words`) is refused like an unknown Category, naming the line, before anything is fetched: the tool does not source a Word History, so such a Word cannot pass the build.

## Word candidates: `source:lemmas`

Picks the Lemmas of a Word list from a dictionary headword list, with no language model (ADR 0196), so a wave of 1000+ Words costs no tokens on picking.

```sh
pnpm source:lemmas --edition uk --count 200 --letters абв --out scripts/content-wave/lists/words-a.txt
```

| Option                  | Default                        | Meaning                                                                                      |
| ----------------------- | ------------------------------ | -------------------------------------------------------------------------------------------- |
| `--edition <id>`        | required                       | The Edition whose alphabet applies and whose Words are left out.                             |
| `--snapshot <file>`     | `$SLOVO_API_URL`               | The content snapshot the Edition's Words, Retired ones too, are read from.                   |
| `--count <n>`           | `100`                          | How many lines to write.                                                                     |
| `--letters <letters>`   | all                            | The first letters a Lemma may have, e.g. `абв` or `а,б,в`.                                   |
| `--pos <shares>`        | `noun:55,adj:20,verb:20,adv:5` | Shares of the parts of speech.                                                               |
| `--rarity <shares>`     | `2:1,3:1,4:1,5:1`              | Shares of the rarities; even by default, since most of the list is absent from `wordfreq`.   |
| `--exclude <list file>` | none                           | A Lemma list whose first field on each line is left out, e.g. an earlier wave's; repeatable. |
| `--seed <n>`            | random, printed                | The same seed and inputs give the same list.                                                 |
| `--out <file>`          | standard output                | Where the list goes; the pool per rarity and the seed go to standard error.                  |
| `--cache <dir>`         | the shared cache               | Where the downloaded files are kept.                                                         |
| `--no-esum`             | off                            | Ranks by `arch` and Wiktionary alone, asking goroh nothing: seconds instead of hours.        |
| `--no-sum-registry`     | off                            | Keeps the Lemmas with no СУМ-11 article too (see below).                                     |

**Sources**, each downloaded once into `<cache>/lemmas/`, pinned by version and SHA-256, never committed:

- the headword list: `ukrainian.dict` of LanguageTool's [`morfologik-ukrainian-lt`](https://repo1.maven.org/maven2/ua/net/nlp/morfologik-ukrainian-lt/) 6.8.6, built from [dict_uk](https://github.com/brown-uk/dict_uk) (ВЕСУМ), **LGPL 2.1+**. dict_uk's own data files are CC BY-NC-SA and are not used. The tool reads only the Lemma forms out of it (about 15 s, once) and keeps them as `headwords-….tsv`, `<lemma>\t<tags>` per line;
- the Zipf frequencies: `large_uk.msgpack.gz` of `wordfreq` 3.1.1 (ADR 0146);
- the СУМ-11 headwords: the tab file of [bakustarver/ukr-dictionaries-list-opensource](https://github.com/bakustarver/ukr-dictionaries-list-opensource), release `ukr-ukr_SUM-11_or_1` (`Tabfile-ukr-ukr_SUM-11_or_1.zip`, 32.6 MB). The tool reads the headword of each line (once, a few seconds) and keeps their match keys as `sum-headwords-….txt`, one per line; `source:words` also reads a Lemma's article from the same file as the basis of its draft (ADR 0196), kept in the sourcing cache only. **Licence stance**: the repository's code is AGPL-3.0 and is not used; the rights to the СУМ-11 text are not stated, so the headwords are read as facts (which Lemma has an article) and the articles only as a drafting basis the agent rewrites in the Edition's own words (ADR 0146), internally, never committed or shipped.

**What is kept**: common nouns, verbs, adjectives and adverbs whose Lemma is written in the Edition's lowercase alphabet with at most an apostrophe (so no proper names, Latin letters or hyphenated compounds), of rarity 2 to 5 on the bands of ADR 0146 (absent from `wordfreq` = 5; a Lemma tagged archaic, `arch`, one higher, at most 5), that are no Word of the Edition (same Lemma, stress and apostrophe aside, or its pair with or without `-ся`/`-сь`) and on no `--exclude` list. Left out by their dict_uk tags: proper names (`prop`, `fname`, `lname`, `patr`, `geo`), abbreviations (`abbr`), participles (`adjp`), pronouns and numerals, dialect words (`dial`), non-standard, erroneous or obscene forms (`alt`, `bad`, `err`, `obsc`, `vulg`). A Lemma with several tag sets stays if one of them is clean, and counts as archaic only if every clean one is. Rare and archaic Lemmas (`rare`, `arch`) stay: they are the rare Words a wave wants.

**The list** is in the `source:words` format, sorted, with the part of speech and the Zipf as a comment:

```text
мжичка ? 3 # noun, Zipf 1.11
```

The comment ends with the Lemma's evidence, if any: `СУМ` (a СУМ-11 headword), `arch`, `Wiktionary`, `ЕСУМ`.

The Category is a placeholder, `?`, and may stay: `source:words` drafts such a line without a Category (see [Category after sourcing](#category-after-sourcing)), so the writer assigns Categories only to the drafts that came through. The writer may still move the rarity ±1, or lower an absent Word the reader knows (ADR 0146), before the run.

**Only Lemmas СУМ-11 has are kept**, by default: a Lemma whose match key (stress and apostrophes aside, lowercase, ґ as г) is no СУМ-11 headword is left out, since ~79 % of such candidates never become a ready draft and each still cost goroh requests (#2663). The count of those left out goes to standard error. Measured against goroh, about 77 % of Lemmas with an explanatory article are in the list (the dump misses most of «прот…»–«пущ…», part of «прост…», «замус…»–«зао…», «п'я…», «об'…», and СУМ-20 additions) and about 2 % without one are; `--no-sum-registry` keeps the rest, e.g. for `--from hrinchenko` lists meant for Грінченко drafts.

**Productive derivatives are left out** before a writer sees them: verbal nouns in `-ння`/`-ття`, `-ість` nouns, `-о` adverbs and `-ся` verbs whose base is a Word or at least as frequent; compounds with `взаємо-`, `енерго-`, `макро-`, `міні-` and the like; adjectives of place names in `-ський`, `-цький`, `-зький`; and an archaic Lemma that is a live Lemma in an old spelling (ґ as г, е/є, і/ї/и). The count of those left out goes to standard error.

**Ranked by evidence.** Within each part of speech and rarity, a Lemma tagged `arch` or labelled dated, dialect, historical or rare by uk.wiktionary ranks first; ЕСУМ on goroh's «Етимологія» page is then asked about a shortlist of twice the cell's count, and a Lemma it lists ranks higher. Ties are random. The Wiktionary labels come from the categorylinks of a dated uk.wiktionary dump (CC BY-SA, read as facts, no text), downloaded once into `<cache>/lemmas/`, pinned by dump date and SHA-256 (ADR 0196).

`source:words` follows a Lemma whose Definition is only a reference one step: see [Filters of `source:words`](#filters-of-sourcewords).

## Грінченко: `source:hrinchenko`

Грінченко's «Словарь української мови» (1907–1909, public domain) is a second headword list and a basis for drafts (ADR 0196).

```sh
pnpm source:hrinchenko                     # once per machine: download, OCR, index
pnpm source:lemmas --edition uk --from hrinchenko --count 200 --out words-hr.txt
```

- **The index.** `source:hrinchenko` downloads the University of Toronto scan of the 1909 printing from archive.org (two PDFs, pinned by SHA-256) into `<cache>/hrinchenko/`, reads every page by our own OCR (Poppler's `pdftoppm` and Tesseract with `ukr` and `rus`, one process per core, about two hours; each page's text is kept, so a stopped run resumes) and writes `<cache>/lemmas/hrinchenko-v<parser>-<pins>.tsv` (a parser change builds a new index from the kept OCR text, in minutes), one article per line: `<headword>\t<gloss>\t<sigla>`, the gloss being the rest of the article on one line. Tesseract reads the bold Б that opens an article as В; the parser gives the Б back to every В article before the point in the volume where the Б readings stop, as the dictionary is in alphabetical order. Never committed.
- **`source:lemmas --from hrinchenko`** keeps only the Lemmas of the headword list that Грінченко has: spelled in today's orthography, still a modern Lemma, and never an OCR misreading. Every other option works as without it.
- **`source:words`** reads the index when it is built. A Lemma that neither goroh's explanatory dictionaries nor СУМ-11 has is drafted from Грінченко instead of flagged `no-entry`: the part of speech and a noun's gender from its label, Грінченко as the Source, no Definition. The draft goes to `incomplete/`, flagged `write-fresh` with the article and its sigla. Its Russian gloss is a basis, never quoted: the writer writes the Definition fresh and proves it in a normative dictionary; a folklore Example may be an Example lead.

## Idioms: `source:idioms`

<!-- #1628 -->

```sh
pnpm source:idioms <idiom-list> --edition <id> [--out <dir>] [--cache <dir>]
```

The list has one Lemma per line, `<lemma> [idiom|proverb]`; the Idiom Type is `idiom` when left out, and every draft of the line gets it. `#` starts a comment. For each Lemma the tool reads its goroh «Фразеологія» page (`https://goroh.pp.ua/Фразеологія/<lemma>`) and drafts one Idiom per phraseologism on it: the expression as printed, the first meaning as the primary Definition, further meanings as extra Definitions, the Examples with their authors, and as source the dictionary goroh names for the block with the page address. Drafts, incomplete drafts and `review-report.md` go to `<review>/idioms/`, on the same cache and throttle as `source:words`. A ready draft passes the Idiom schema and the Language Pack build's checks against the Edition.

What is left out, each with a flag in the report:

- a block, or a whole page, goroh attributes to «Велика мовна модель», or whose remark is only a grammar label: refused with `check` (never a source);
- a proper name, such as a place name: not drafted, since its story is its etymology;
- a block no dictionary is cited for: `check`;
- a Lemma with no «Фразеологія» page: `no-entry`; a page that cannot be fetched: `fetch-failed`;
- an expression the Edition already has: the draft goes to `incomplete/` with `existing-entry`.

Example, from the tests (`fixtures/`): the line `лити` yields 14 drafts, among them

```json
{
  "expression": "Лити воду",
  "idiomType": "idiom",
  "primaryDefinition": "Говорити або писати неконкретно, беззмістовно, нецікаво і т. ін.; вести розмови замість того, щоб робити що-небудь.",
  "examples": [
    {
      "text": "Сподіваюся, що в новому році письменники будуть менше “лити воду”, а більше писати."
    }
  ],
  "sources": [
    {
      "title": "Словник прислів'їв та приказок з поясненнями. / Єфімова І. В., 2011",
      "url": "https://goroh.pp.ua/Фразеологія/лити"
    }
  ]
}
```

while the line `Дніпро` yields none: goroh attributes that page to a language model.

<!-- /#1628 -->

## Corrections: `source:corrections`

<!-- #1629 -->

```sh
pnpm source:corrections <form-list> --edition <id> [--out <dir>] [--cache <dir>]
```

The form list has one non-standard form per line, `<non-standard form> <correction type> <category id>`, with `#` comments; the form may be several words. The Correction Type and the Category are checked against the Edition before anything is fetched: an unknown one is refused with its line number, and nothing is fetched. The tool reads the goroh «Слововживання» page of the form, with the same cache and throttle as `source:words`.

Each article about the form becomes a draft:

- the article text is the explanation;
- the standard forms the article names are the standard equivalents;
- the article's example pair is the example pair;
- the source is the citation goroh prints under the article, with the page address.

Articles goroh marks as written by a language model are left out with a `check` flag; they are never a source. Output goes to `review/corrections/`, laid out as for Words: `drafts/` holds drafts that pass the Correction schema and the Language Pack build's checks against the Edition, `incomplete/` the rest, and `review-report.md` the decisions.

| Flag             | Meaning                                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------- |
| `no-entry`       | goroh has no «Слововживання» article for the form. No draft is written.                                          |
| `fetch-failed`   | goroh kept refusing or rate-limiting after the last back-off; run again later.                                   |
| `missing-data`   | The article prints no example pair or names no standard equivalent, or no article on the page is about the form. |
| `existing-entry` | The form is already a Correction of the Edition; the draft goes to `incomplete/`.                                |
| `check`          | goroh articles written by a language model were left out; the message names them.                                |

## Synonym Rows: `source:synonyms`

<!-- #1630 -->

```sh
pnpm source:synonyms <list> --edition uk [--out <dir>] [--cache <dir>]
```

The list has one dominant per line, `<dominant>[:<sense number>]`, with `#` comments. The dominant is written without stress marks; the sense number (1 when left out) picks one of goroh's «Синонімія» articles for the dominant, counted from 1 in page order, among the articles of its synonym dictionaries (Караванський and «Цифрові лексикографічні системи української мови»). A line without a whole sense number of 1 or more is refused before anything is fetched. Drafts go to `review/synonyms/`.

Each draft is one Synonym Row, the article as goroh shows it:

- **Dominant and members** with the Stress goroh marks. A word goroh leaves unmarked takes the Stress on its only vowel; with several vowels it is flagged `stress-unresolved`. Repeats of the dominant or of a member are dropped.
- **Meaning**: the article's sense line, as a sentence.
- **Shade note**: a member's gloss, cut at a word to 60 characters; none when the gloss only points at another word (the `source:words` reference markers) or names the dominant.
- **Word links**: a member or dominant that is the Lemma of exactly one Word of the Edition that is not Retired gets its `wordId`.
- **Source**: `Горох: синонімія (<dictionary>), «<dominant>»` with the page address.

The draft is checked with the schema and the build's checks against the Edition (`EditionFolder.checkNewSynonymRows`). A row of fewer than 5 or more than 12 members is flagged `missing-data` and goes to `incomplete/`. goroh's articles a language model wrote are never quoted: a page with only those is `no-entry`, as is a missing page or sense.

## Extending it

`runSourcing(list, options, kind)` is the one sourcing run every kind shares: it reads the list file (`#` comments, a repeated line refused), refuses an Edition in another language, fetches through the polite client, sends a draft whose text is already an Entry of the kind to `incomplete/`, and writes the kind's folder and review report. A kind (`SourcingKind`) only reads one list line and drafts it. The entry point also exports `PoliteClient` and `readArticleBlocks`, which reads every article block of a goroh page with the dictionary it cites and whether a language model wrote it, so the Content CLI needs no deep import.

## Tests

`pnpm --filter @slovo/sourcing test` runs the tool against pages saved in `fixtures/` (goroh, sum.in.ua through the Wayback Machine, and the Wayback Machine's index) on a virtual clock. The tests never touch the network.
