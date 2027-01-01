# SLOVO

SLOVO helps people discover, learn and share rare words of a single language. It is built as a factory: one shared **Core** produces many single-language **Editions**.

## Language

### Factory

**Edition**:
One language inside the one SLOVO app (ADR 0065): its configuration and assets in the repository and its content in the Deployment's database (ADR 0090), with its UI language and content language the same, its own progress and its own localized store page. One Edition is active at a time. The first Edition is the UA Edition, Ukrainian, whose id is the language code `uk`; the label «UA Edition» names it in docs and code comments, and the id never changes.
_Avoid_: Flavor, variant, localization, separate app, Ukrainian Edition, UK Edition

**Language Pack**:
Everything that makes an Edition specific to its language: words, categories, UI strings and language traits (e.g. whether the language marks stress). Its SQLite pack is built at app build time from a snapshot of the Deployment's database and bundled with the app as its offline base, kept current by Patches; the live content is the database (ADR 0090).
_Avoid_: Locale bundle, dictionary

**Content update**:
The records of the Edition's content changed since the content version the app holds, fetched by the app by itself, without an Account, at launch, on return to the foreground and every 15 minutes, and applied at once over the bundled Language Pack as Patches; a device far behind gets one bigger Patch (ADR 0090).
_Avoid_: OTA (that is an update of the app's JavaScript), delta, whole pack

**Patch**:
The changed records of an Edition since a content version, whole records the app fetches and applies at once inside one transaction over its open Language Pack; the unit of a Content update. It carries a format number an older app may refuse, keeping what it has, and the Edition's whole lists of Categories, which replace the pack's, so a new Category reaches an installed app.
_Avoid_: Delta, diff (that is what the editor shows on a version conflict), OTA

**Content version**:
A per-Edition number the Deployment's database raises on every publish, a rollback included; it only grows, and two different contents never share one (ADR 0090). A record version is the per-record counter a save names and the server checks, refusing a save over a newer one.
_Avoid_: Pack version, checksum, revision

**Content snapshot**:
Every published record of one Edition at one content version, as the backend's `GET /v1/editions/<edition>/content/snapshot` answers it; every app build builds the bundled Language Pack from it, and the content tools check drafts against it (ADR 0090). A build with the backend down fails rather than ships an old pack.
_Avoid_: Dump, export, content folder

**Seed snapshot**:
A saved slice of an Edition's content snapshot, `editions/<edition>/seed-snapshot.json`, that seeds the empty database of CI, Maestro and `pnpm dev` through `pnpm content import --snapshot`; tests name some of its records by id, so a change to it keeps those ids or updates those tests (ADR 0090). It is a fixture, never the live content.
_Avoid_: Fixture database, sample content

**Update channel**:
One of the app's two streams of OTA updates to its JavaScript, `production` for readers and `beta` for testers, each bound to the store builds of its build profile; an update reaches only the builds whose native code it was made for, and the owner publishes one deliberately, to a share of readers first (ADR 0167).
_Avoid_: Release, release channel, branch

**Deployment**:
The one running backend that serves every Edition: one container image on Railway with its Postgres, which holds every Edition's content (ADR 0090), behind the app's domain (ADR 0063, 0065). Its secrets and addresses live in its environment variables, never in the repository.
_Avoid_: Env, prod, server (the backend is the code; the Deployment is its running copy)

**Staging Deployment**:
A second running copy of the backend for the owner's tests: the `staging` Railway environment with its own variables, domain and a Neon branch of the Deployment's Postgres. It sleeps, runs no Cron service, sends no Analytics and writes nothing to the Media Store (ADR 0168). **Deployment** alone means production.
_Avoid_: Staging server, test environment, dev

**Owner admin**:
The Vite app `apps/admin`, served built by the backend at `/admin` on the Deployment, where the owner and admins run SLOVO (ADR 0088): eight sections, Огляд, Контент, Свічі, Аналітика, Якість, Розробка, Безпека and Сервіси, behind a global Edition and period filter. It imports only the contracts and talks to the backend over HTTP alone.
_Avoid_: Dashboard, back office, admin panel

**Studio**:
Студія Рупора (deprecated: postponed by the owner on 2026-12-16, together with every Studio term below): the owner's private web app `apps/studio`, served built by the backend on its own host behind the owner's password, where the owner makes the short videos for the social networks (ADR 0219). It imports only the contracts and the shared studio-scenes composition and talks to the backend over HTTP alone; the stateless studio-render service renders for it.
_Avoid_: Video editor, studio admin

**Generation**:
One request of the owner in the Studio, a Word with its format, tone, length, size and References, and the Scenarios the model wrote for it (three at a time); kept in the Studio's history with its spend (ADR 0219).
_Avoid_: Prompt, job

**Scenario**:
One video the model proposes in a Generation: its title, theme, scenes, caption, hashtags, emoji and music. The owner rewrites and rates it and makes its video as a free-style video (ADR 0219).
_Avoid_: Variant (the Feature Switch term), script, draft

**Render**:
One video file at one size, made from an uploaded video with our overlay or from a free-style video, by the studio-render service or in the owner's browser: queued, rendering, done or failed (ADR 0219).
_Avoid_: Export, build

**Studio Limits**:
The Studio's caps and the owner's alerts of them, kept in one backend module: the month's dollars of the model, the day's Generations, the month's server minutes of the Render service and the server-render lock (off after 3 failed Renders in a row until the owner turns it on). The day and the month are Kyiv's; the server minutes count the server Renders that finished in the Kyiv month, the same number «Витрачено» shows. The owner hears of each limit reached once a Kyiv day (the month's dollars once a Kyiv month) (ADR 0219).
_Avoid_: Spend guard, quota, Daily Limit (a retired reader term)

**Admin user**:
A person or token that signs in to the Owner admin: a row of its own table with an email, a role, TOTP and sessions of its own, never an Account (ADR 0088).
_Avoid_: Account, user (a reader)

**Власник / Адмін / Агент**:
The three roles of an Admin user (ADR 0088). Власник does everything and makes the others; the first is made by `pnpm admin owner add`. Адмін does everything but Безпека and Сервіси. Агент is the service token a coding agent writes content with, one per agent, named in the Action log; in English, an Agent token. An Агент token may also be a batch reader, which reads every Агент Batch but writes nothing (ADR 0198).
_Avoid_: Admin (for Власник), bot, superuser

**Action log**:
The append-only record of every write through the admin API, the server commands included: who, when, what, the value before and after, and the reason (ADR 0088). Every change asks for a confirmation and a reason; an Entry save takes an optional one, an Owner check tick none.
_Avoid_: Audit trail, history, journal

**Service**:
An outside provider SLOVO pays for or depends on (Railway, Neon, Cloudflare, GitHub, Expo/EAS, Sentry, PostHog, Zoho Mail, Apple Developer / App Store Connect, Google Play, the Telegram bot), with a block on the canvas of «Сервіси», the Власник-only section of the Owner admin: its kind, plan, monthly price, billing day, limits, fixed place and links to other Services.
_Avoid_: Integration, provider

**Service entry**:
One login, link, password, token or recovery-codes item of a Service, with a label and a note of where it is used; logins and links show openly, the rest is kept in the Vault.
_Avoid_: Credential, secret (for the item)

**Vault**:
The encrypted store of the secret Service entries: sealed with AES-256-GCM under `VAULT_KEY`, a Deployment environment variable apart from `AUTH_SECRET`, and opened only by a reveal or copy inside a TOTP unlock.
_Avoid_: Password manager

**Content queue** («Черга контенту»):
The list under Контент in the Owner admin of the agent Batches held for the owner, each its own card («понад поріг» or «готова») opening a Batch window where the owner reads every Draft beside the live record, edits it, ticks the ones to publish and publishes them or rejects the Batch; of Batches published before ADR 0220, still «не перевірено» with «Позначити перевіреною» and «Відкотити пачку»; of agents' and the quote check's flags on records; and of Mistake Reports awaiting the owner (ADR 0088, 0090, 0220).
_Avoid_: Inbox, moderation queue

**Batch** («пачка»):
The records one `pnpm content add|edit|retire` run adds, edits or retires, with an optional short description. An Агент's Batch is held: its writes are Drafts, and nothing reaches the app until the owner publishes the ticked Drafts in the Content queue, each through the ordinary save (a stale or now-refused one skipped), and the rest return to the Агент; «Відхилити» returns them all (ADR 0220). A publish takes each Draft as the owner read it: when one changed since, nothing is published and the owner is told which. A Batch keeps at most 5,000 Drafts and 32 MiB of fields. A Batch published before ADR 0220 keeps «Переглянуто» and «Відкотити пачку», which reverts it whole, skipping a record anyone changed after it (ADR 0090). An admin save is a Batch of its own, published at once.
_Avoid_: Wave (a content wave is many Batches, one per implementer: `docs/agents/content-wave.md`), PR, commit

**Draft** («чернетка»):
One record as an Агент's held Batch would write it: checked like a write against the live content with the Batch's earlier Drafts, one per record (a later write of it in the Batch replaces it), a new record's id issued at once. It is `held` until the owner publishes it, skips it as stale or refused, or returns it to the Агент; the owner may edit it in the Batch window (ADR 0220). Its revision, a hash of what it writes, changes with every write or edit of it. The sourcing tool's draft files are what the CLI writes from, not Drafts.
_Avoid_: Pending change, suggestion, Edition draft

**Owner check**:
A manual check the owner ticks in the Owner admin, kept in the database per version; agents add one through a command (ADR 0088).
_Avoid_: Checklist item, QA task

**Core**:
The language-agnostic behaviour and screens shared by every Edition. Editions never replace Core code.
_Avoid_: Engine, base app

**Feature Switch**:
A per-Edition setting for a Core feature (e.g. the Game) that the Edition declares `on`, `off` or `unavailable` in `edition.json`, and that a remote Rule set in the Owner admin can turn on or off for the readers it targets; `unavailable` nothing turns on (ADR 0089). Its effective value, which everything reads, is the first matching Rule's answer on the device, else the Edition's state, and every Feature Switch it depends on in effect (a Game Mode needs the Game, the Badges need the XP log); the Core's Edition module lists the dependencies, nothing else joins two switches. Off, its feature is absent; a Feature Switch never chooses between an old and a new version of a feature.
_Avoid_: Toggle, flag (in conversation)

**`unavailable`**:
The Edition state of a feature it has no content or assets for (no Narrator Voice recordings, no Curated Collections): no control in the Owner admin, no Rule turns it on (ADR 0089).
_Avoid_: Disabled, hidden

**Rule**:
One remote Feature Switch setting: the readers it targets (Edition, app version, platform, the phone's region, a share of readers, signed in or not, a schedule, the Update channel) and on, off or a Variant; ordered per feature, the first match decides. A Rule the app doesn't understand is skipped (ADR 0089).
_Avoid_: Flag, override, condition

**Rollout**:
A Rule's share of readers in per cent, stable per device by the Install id hashed with the Rule id as salt, so a reader stays in or out as the share grows (ADR 0089).
_Avoid_: Percentage flag, canary

**Variant**:
One of two or three values of a Feature Switch under test, picked on the device by the Install id and sent to PostHog as a property of the Analytics events; with Analytics off it is picked and reported nowhere (ADR 0089).
_Avoid_: Experiment arm, A/B group, treatment

**Install id**:
The one random anonymous id the app makes at first launch and keeps until reinstall: the key of Rollouts and Variants and, while Analytics are on, the Analytics distinct id; with Analytics off it stays on the phone. Tied to no Account and no device identifier, with one exception the reader makes: a Feedback carries the Support code made from it, so the Owner admin can see that device's Analytics beside the Feedback and, when it was sent signed in, beside its Account and email (ADR 0245). Never sent in a switch request, a Community Counter or a Mistake Report (ADR 0089).
_Avoid_: Device id, user id, anonymous id (the old ADR 0068 wording), installation id

**Support code**:
«Код для підтримки»: eight characters such as `7F3K-92QD`, a salted hash of the Install id that gives nothing of it back. Settings › «Допомога» shows it and copies it at a tap; it goes out only with Feedback, and the Owner admin finds an anonymous reader by it (ADR 0245).
_Avoid_: Device code, user code, install code

**Force update**:
A soft and a hard minimum app version per Edition and platform set in the Owner admin and carried in the Rules answer; below the soft minimum the app shows a sheet over the Dashboard, at most once in three days, below the hard one a blocking screen (ADR 0089).
_Avoid_: Forced upgrade, min version flag

**Kill switch**:
One click and a reason in the Owner admin that turns one feature off for every reader of one Edition or of every Edition over every Rule, fires a Telegram alert and lands in the Action log; from a shell, `pnpm switches off` (ADR 0088, 0089).
_Avoid_: Emergency flag, panic button

**Extension Point**:
A place the Core deliberately opens for an Edition to plug in its own behaviour or UI, such as extra Game modes, extra Word card sections or language services.
_Avoid_: Hook, override, plugin

**Decor**:
Purely visual elements an Edition supplies for the Core to draw: the Mascot's vector, the accessory it wears and the Category pictograms and covers. Decor never carries behaviour. While «Сезонний декор» is on, the Mascot wears the accessory of the local date's Holiday, or else of its Season; nothing else changes with the date.
_Avoid_: Skin, theme (a Theme is the user's light/dark choice)

**Colour Set**:
A full palette of an Edition, with a light and a dark look, that the reader picks on «Кольори» and the whole app is drawn in. The Theme picks the look, the Colour Set the palette, so every Colour Set works in both Themes. The Edition's first one is the default and its own palette; it also draws for an id the Edition no longer has. The UA Edition has six: Кіновар, Вохра, Малахіт, Волошка, Барвінок and Мальва.
_Avoid_: Theme, accent colour, skin, palette on its own

**Word Font**:
The font the whole app is drawn in, picked by the reader under «Шрифт» on «Кольори»: one face for the words and headings, one for the reading text. The widget, the app icon, the splash, the Share Cards and the wallpapers keep the Edition's own fonts. The Edition's first one is the default and is those fonts; it also draws for an id the Edition no longer has. The UA Edition has four: Плакатний, Книжний, Каліграфний and Зошитовий.
_Avoid_: Typeface, app font, Text Size

**Feed Background**:
A photo the reader picks under «Фон Стрічки» to stand behind the whole Feed, the Feeds of a Category and a Curated Collection too, or «Без фону», the default. One still image the cards slide over; everything on it draws in the dark look of the Colour Set in both Themes, and an Entry card has no frame. The Edition supplies the photos, each with its author.
_Avoid_: Wallpaper, theme, Feed image

**Feed Music**:
A piece of music the reader picks under «Музика Стрічки» to play quietly, round and round, while the Feed is in sight, the Feeds of a Category and a Curated Collection too, or «Без музики», the default. It fades out as the reader leaves the Feed or the app, goes quieter while a Word is read aloud, and keeps silent in the phone's silent mode. A button in the Feed's header silences it until the app starts again or the reader picks a piece; it shows the music silenced too when the phone stopped it, as when the headphones are pulled out. «Звуки» does not govern it. The Edition supplies the pieces, each with its author.
_Avoid_: Sound, Interface sound, soundtrack, Recording

**Season**:
The meteorological season of the reader's local date: December–February winter, March–May spring, June–August summer, September–November autumn. The Edition supplies a Mascot accessory for each; it changes at local midnight. Paused in the UA Edition in 1.0 with Holiday Decor behind its Feature Switch; the code stays.
_Avoid_: Time of year, theme

**Holiday**:
A date the Edition lists by a rule, a fixed day and month (24 August) or the nth weekday of a month (День вишиванки, the third Thursday of May), with its own Mascot accessory. On a Holiday its accessory shows instead of the Season's. Paused in the UA Edition in 1.0 behind the Decor Feature Switch; the code stays.
_Avoid_: Event, celebration, special day

### Entries

**Entry**:
Anything the user can discover, keep and share: a Word, a Correction, an Idiom, a Synonym Row or a Tip. Favorites, Collections, History, Seen and the Feed all work with Entries.
_Avoid_: Item, card, content

**Word**:
A single dictionary entry shown to the user, identified by an id that stays stable across Language Pack updates. Homonyms (коса the hair, коса the tool) are separate Words; shades of one meaning are several Definitions of one Word.
_Avoid_: Card, entry, term

**Word History**:
How a Word left the language or changed its meaning, a text in the Edition's language that the Word may carry (the field `history`). An Edition may require it of the Words of some Categories. It is neither where the Word comes from, its etymology, nor the user's History of Seen Entries.
_Avoid_: Etymology, history on its own

**Illustration**:
A PNG picture a Word may carry above its Definition, kept in the Media Store and cached on the device, not in the Language Pack; only the Starter Media's are bundled in the app. It is square, at most 150 KB, shown at most 160 pt high and the same in both Themes. Only Words carry Illustrations.
_Avoid_: Image, picture, Decor (Decor belongs to the Edition's look, not to Words)

**Retired Word**:
A Word marked Retired in the content database (never deleted). Its row stays in the Language Pack, marked Retired, and a Patch carries the mark to a pack that holds the Word. It never appears in the Feed, notifications, widgets or the Game, but stays visible wherever the user already keeps it (Favorites, Collections, History). It may name the Word that replaces it (`replacedBy`): the reader's records of it then move to that Word, on every device (ADR 0214). A Retired Entry is never due for Review.
_Avoid_: Deleted word

**Lemma**:
The dictionary form of a Word as it is written.
_Avoid_: Title, headword

**Stress**:
The stressed vowel position(s) of a Lemma; a Lemma may have more than one valid Stress. Only exists in Editions whose language marks stress. A wrong-stress Correction's forms carry Stress too, written into their text as the combining acute mark after the stressed vowel.
_Avoid_: Accent

**Aspect**:
Whether a verb Word names an action as complete (perfective), as ongoing (imperfective) or both: `aspect` on the Word, carried by verbs only and only in Editions whose language has verb aspect, where the content rules refuse a verb without one. `pnpm content forms` suggests it from the dictionary.
_Avoid_: Verb type, verb form

**Reflexive verb**:
A verb whose Lemma ends in one of the Edition's reflexive endings (Language Traits `reflexiveEndings`, uk «ся сь»). The Core tells one by its Lemma; nothing on the Word marks it.
_Avoid_: Reflexive flag

**Plural-only noun**:
A noun used only in the plural, marked by the gender `plural-only`; there is no separate field for it.
_Avoid_: Pluralia tantum flag, plural noun

**Definition**:
The explanation of one meaning of a Word or an Idiom, written in the Edition's language. A Word or an Idiom has one primary Definition and may have more.
_Avoid_: Description, meaning, explanation

**Short Definition**:
An optional second wording of a Word's primary Definition, 80 characters or fewer, written only for a Word whose primary Definition is over 80. The Word Meaning question, the Yesterday quiz and the Due Quiz show it in place of the primary Definition, as the right option and as a Distractor alike; the card, «Пари», the sheet and every other screen keep the primary Definition. It never holds the Word's own Lemma.
_Avoid_: Brief definition, summary, gloss

**Example**:
A sentence showing a Word or an Idiom in use.
_Avoid_: Usage, sample

**Synonym**:
A word with a close meaning, shown to help understanding. On a Word card, one that is the whole Lemma of exactly one live Word opens that Word's card on a tap, a Hidden one too; every other one is plain text. With `wordChips` on, each is a Word Chip instead: a tap turns the card, and the Card back shows the Word's meaning with «Відкрити картку», or offers to write a Synonym SLOVO has no Word for down as an Own Word.

**Region**:
Where a dialect Word is said (e.g. Гуцульщина), a short text in the Edition's language. Only a Word with the dialectal register label («діал.») carries one, and the Language Pack build refuses it on any other Word. The Entry card, its Self-check state once revealed and the Share Card show it after that label, «діал., Гуцульщина», and VoiceOver reads it there.
_Avoid_: Area, dialect, location

**Category**:
A thematic group a Word or a Correction belongs to. Words and Corrections each have the Edition's own list: Words by what they name (e.g. human body, emotions, military), Corrections by where a reader meets them (e.g. at work, in a shop, transport). Every Word and every Correction has one Category of its list. Every Category carries a one-line description and a tone, loud or quiet; a quiet Category (e.g. the Words removed from dictionaries in the 1930s) has a quiet tile and a quiet screen without the Mix button or progress. A Category has a screen of its live Entries, opened from its grid, the Known ones first; a tap on a Word there opens the Category's Feed, its Words alone from the tapped one, round again after the last. A Category of Words with Subcategories shows a tile for each instead of the list, and «Усі слова» opens the list.
_Avoid_: Topic, tag, theme

**Subcategory**:
A part of a Category of Words, by name (e.g. «Ледар, пʼяниця, базіка» in «Дотепна лайка»), from the Category's own ordered list in the Edition config (ADR 0239). A Word has at most one, of its own Category; a Word without one belongs to the Category alone. It has a tile on its Category's screen while it has a live Word, and a screen of its own with its Words, its place in the Mix and its own Feed. Categories of Corrections have none. Behind the `subcategories` Feature Switch.
_Avoid_: Section, subtopic, nested Category

**Rare Word**:
The editorial standard for every Word: a normative dictionary word that an educated native speaker most likely doesn't know or hardly uses, but is worth knowing. It excludes obscene words, surzhyk and russianisms, narrow jargon and proper names; an old, witty dictionary insult marked «лайл.» or «зневажл.» (e.g. бевзь, телепень) is a Rare Word, an obscene word never is. A place name is not a Word: it is an Idiom of Idiom Type `placeName`. A dialect Word, with the dialectal register label («діал.») and its Region, is a Rare Word too when a normative dictionary (e.g. СУМ, Грінченко) or a dialect dictionary that names the Region lists it. Each Word carries a rarity from 1 ("heard it, never use it") to 5 ("almost nobody knows it").

**Correction**:
A non-standard form people commonly use (often a phrase) paired with one or more standard equivalents in the Edition's language, plus a short neutral explanation, e.g. «на протязі року» → «протягом року». A Core concept; each Edition supplies its own Corrections. A Word may point to the Corrections it is the standard form for (протягом → «на протязі»), so each is reachable from the other without duplicating data. A rule with no one form to swap is a Tip, not a Correction. Its optional rarity, 1 to 5, says how sneaky the mistake is: 1 everyone knows it, 5 even educated speakers make it unaware (ADR 0217). The standard sentence of its example pair marks the standard form `**like this**`, in parts when it is split, and the Correction card shows that form bold.
_Avoid_: Mistake, error, surzhyk card

**Literary Use**:
A real use of a Correction's standard form in literature, quoted with its author and work and shown under the Correction («Як пишуть насправді»). Only texts in the public domain; a Correction carries up to three.
_Avoid_: Quote, citation (a citation is a source)

**Retired Correction**:
A Correction marked Retired in the content database (never deleted). Like a Retired Word, its row stays in the Language Pack, marked Retired, and a Patch carries the mark to a pack that holds the Correction; it never appears anywhere new and is no longer linked from Words, but stays visible wherever the user already keeps it.
_Avoid_: Deleted correction

**Correction Type**:
Why the form is non-standard: russianism, calque, surzhyk, officialese (канцелярит), anglicism (англіцизм), an English borrowing where a dictionary word of the Edition's language serves, wrong stress (`wrongStress`, «наголос»: a stress trap, the right word said with the wrong Stress), or a paronym (`paronym`, «пароніми»: a word swapped for its look-alike of another meaning, e.g. «ефективна сукня» → «ефектна сукня»). The Dashboard shows a tile per Correction Type the Language Pack has Corrections for, with a screen listing its Corrections; a Correction is «розібрано» once Seen in any Cycle or revealed with «Як правильно?» on that screen.

**Idiom**:
A fixed expression whose meaning is not the sum of its words, with its Definitions, Examples and, where known, its origin, e.g. «бити байдики» → «ледарювати». The third kind of Entry; a Core concept, each Edition supplies its own. An Idiom has an expression instead of a Lemma, and no Stress, part of speech, Category or Pronunciation; its optional rarity, 1 to 5, says how well known the expression is (ADR 0217). Its Ukrainian name is «фразеологізм».
_Avoid_: Phrase, expression (for the Entry; the expression is its text); saying or proverb for the Entry (a proverb is an Idiom of Idiom Type `proverb`)

**Idiom Type**:
What kind of fixed expression an Idiom is: `idiom` («фразеологізм»), an idiom proper; `placeName` («топонім»), a place name whose etymology tells the story of its name and is required; or `proverb` («прислів’я»), a proverb or saying. A place name and a proverb share the Idiom's card, Feed turn, Mix switch and lists; only the chip differs. The place names have a Feature Switch of their own, `placeNames`, which needs `idioms`: off, no place name is picked anywhere, while the other Idioms stay.
_Avoid_: Subtype, kind (a kind is Word, Correction, Idiom, Synonym Row or Tip)

**Retired Idiom**:
An Idiom marked Retired in the content database (never deleted). Like a Retired Word, its row stays in the Language Pack, marked Retired, and a Patch carries the mark to a pack that holds the Idiom; it never appears anywhere new, but stays visible wherever the user already keeps it.
_Avoid_: Deleted idiom

**Synonym Row**:
A dominant word with a short meaning line and a row of 5 to 12 of its synonyms, its members, each with its Stress and an optional note on its shade, e.g. «іти → простувати, чимчикувати, шкандибати». The fourth kind of Entry; a Core concept, each Edition supplies its own. A member or the dominant may link a Word of the Language Pack, and that Word's card links back to the row («У синонімічному ряду: іти»). A Synonym Row has no Category or Pronunciation; its optional rarity, 1 to 5, says how rare its members are (ADR 0217); a Retired one behaves like a Retired Word. Its Ukrainian name is «синонімічний ряд». Its members are not the Synonyms a Word lists.
_Avoid_: Synonym set, thesaurus

**Tip**:
A rule of good speech with its standard form, a short explanation and its own Game question, e.g. «Котра година?» instead of «Скільки час?». The fifth kind of Entry; a Core concept, each Edition supplies its own. It may show a non-standard form, but needs none (the vocative «пане Андрію» has no wrong form to show). The boundary with a Correction: one form swapped for one standard form is a Correction; a rule, a construction, etiquette or punctuation is a Tip. A Tip has no Category or Pronunciation; its optional rarity, 1 to 5, says how hard the rule is (ADR 0217); a Retired one behaves like a Retired Word. It may have exceptions: a short explanation and at least one word that breaks the rule (буряк, крякати for the apostrophe after «р»), shown in the tab «Винятки». Its Ukrainian name is «порада».
_Avoid_: Hack, advice, lifehack

**Entry card**:
How the app shows one Entry: a Word card, a Correction card, an Idiom card, a Synonym Row card or a Tip card in the same frame, with heart, Collections and «⋯» in its top-right corner; the «⋯» sheet holds the mark items, share, hide and «Повідомити про помилку», and a side swipe sets a Knowledge Mark. Every card but the Word of the Day's is a fixed frame the height of the Feed's page: a Word card with the tabs «Суть», «Приклад», «Зв’язки» and «Історія» under its Lemma, a Correction card with «Як краще», «Чому» and «Приклади» under its struck non-standard form, an Idiom card with «Суть», «Звідки» and «Приклад» under its expression, a Tip card with «Правило» (and, with `tipExceptions` on, «Винятки» for a Tip with exceptions), and a Synonym Row card with its members four to a tab, «Ряд · 1/2», «Ряд · 2/2», empty tabs left out. With `sourceTab` on too, each of them ends with a tab «Джерело» that names the Entry's sources one to a line, and the source line leaves the other tabs. Content too tall for the frame shrinks a Text size step at a time down to the floor, then is clamped under «Детальніше», which opens it whole in a scroll inside the card. The Feed and every screen that opens a kept Entry show the same Entry card.
_Avoid_: Item, tile (for a card; a tile is the pressed button of the design)

**Word Chip**:
A chip on a Word's card that answers a tap: its Category, part of speech with gender, a register label or a Synonym. A tap turns the card to the chip's Card back; Antonyms stay plain text. Its Feature Switch is `wordChips`; off, the chips are plain labels and a Synonym opens its Word at once. Its Ukrainian name is «бейдж слова».
_Avoid_: Badge (a progress milestone), tag, label button

**Card back**:
The other side of a Word's card, which a Word Chip turns it to: what the chip means and up to 3 more Words like this one from the same Category, or a Synonym's meaning. While it shows, the card takes no Knowledge Mark; a Category taken out of the Mix from it leaves the card in the Feed until the reader moves to another card; «‹ {слово}» turns it back to the front, on the tab it was left at.
_Avoid_: Popup, flip side, sheet

**Chip hop**:
The small jump of one Word Chip that shows it can be tapped, once a visit of a card, after a second of rest. A dialectal or archaic label goes first, then the Category, then a Synonym, and not the same kind twice in a row while another is there. After 3 opened chips on this device it comes on about one card in five. With Reduce Motion the same chip lights up softly once and fades instead, and nothing moves.
_Avoid_: Bounce, wiggle, hint animation

**Text size**:
«Шрифт і розмір»: the size the Entry card's texts start from. With its Feature Switch on, one of «Як у системі» (the phone's text size within a cap), «Більший» and «Найбільший», steps of one ordered ladder whose lowest step is the shrink floor; stored S and M read as «Як у системі», L as «Більший», XL as «Найбільший». Off, the old scale S, M, L, XL with the floor S.
_Avoid_: font scale, zoom

### User's words

**Favorites**:
The single built-in list of Entries the user marked with the heart ("save word"). With `favoritesSelect` the reader picks its order above the list, «Спершу нові» (the default), «Спершу давні» or «За абеткою» (the Edition's sort order), kept on the device alone, and «Вибрати» ticks several rows to put into a Collection or take out at once; one «Скасувати» after «Прибрати» brings them all back with the days they were added.
_Avoid_: Saved words, likes

**Dashboard**:
The home the app opens on, behind «Стрічка» unless `feedTab` makes that tab open the Feed: the Word of the Day hero, the Mood check-in, «Попередні слова», the «Категорії» rail of Categories of Words, the «Добірки» rail of Curated Collections and the Correction Types rail, whose header opens the grid of the Categories of Corrections, with `correctionTypeGrid` instead a grid of the rail's own Correction Types alone. Each block has its own Feature Switch; the Word of the Day hero shows with `wordOfTheDay` on.
_Avoid_: Home, start screen, overview

**Curated Collection**:
«Добірка»: an editorial list of Entries of any kind shipped in the Language Pack with a publish date, unlocking on it, shown on the Dashboard's «SLOVO пропонує» rail right above «Категорії», its tile drawing the pictogram of the Category or Correction Category it names, else the Edition's default; not a Collection, though «ДОДАТИ» copies it into one.
_Avoid_: Playlist, featured, set

**Retired Curated Collection**:
A Curated Collection marked Retired in the content database (never deleted), so it leaves the Language Pack and the Patches: no rail, grid, screen or Feed shows it, and it can be brought back. A copy the reader already made stays in their Collections.
_Avoid_: Deleted collection, archived collection

**Collection**:
A list of Entries and Own Words the user created and named; each may be in many Collections. A Collection can be shared by a Collection Link, which leaves its Own Words out, and «Додати собі» on a Collection Link, and «+ Додати» on a Curated Collection, copy it as the reader's own Collection, which syncs like any other; a copy of a Curated Collection remembers its source.
_Avoid_: Folder, playlist, list

**Own Word**:
A word the reader wrote down, «Мої слова»: a text, a meaning and a part of speech («Іменник», «Дієслово», «Прикметник», «Прислівник», «Інше»). Not an Entry: it has no rarity, Stress, forms, pictures or sound. It starts Unknown and comes back for Review by the same steps; its text leaves the device only in the reader's own Sync and Data export (ADR 0242). It is always in Review, Collections and Search; the Feed, «Пари», the widget and notifications show it only where the reader turns them on under «Де показувати».
_Avoid_: Custom word, user word, personal Entry

**Collection Link**:
An immutable, never-expiring snapshot of a Collection on the server (its name and its Entry ids in order) behind `https://<domain>/<edition>/c/<id>` (the app's domain, the Edition's path), made by «Поділитися посиланням». Later edits to the Collection never reach it; sharing again makes a new link. Neither side needs an Account.
_Avoid_: Share link, invite

**Saved**:
Only the name of the tab that groups Favorites, Own Words, Collections and History. Not a concept of its own.

**History**:
The most recent Seen Entries, newest first, without duplicates (a re-seen Entry moves to the top), capped at 500. Survives Cycles.
_Avoid_: Recent, log

**Data export**:
«Експортувати мої дані» on the screen «Конфіденційність», beside the one privacy switch: one versioned, human-readable JSON file of the reader's words, progress, settings and name in this Edition, built on the device without an Account or the network and handed only to the system share window. It never holds the Session, a token, the Install id or content the reader did not make; Entries appear by id and Lemma only (ADR 0135), Own Words whole with their Knowledge Marks (ADR 0242).
_Avoid_: backup, Sync

### Progress

**Active Day**:
A local calendar day on which the reader met the Daily Goal set for it (a `goal-met` record) or, on a day with no Daily Goal, earned at least 5 XP from learning actions. Active Days recorded before 1.0, when a day on which the app was opened was an Active Day, stay Active Days. Derived from the XP log and the kept earlier days, never stored on its own.
_Avoid_: Opened day, visit day

**Streak**:
The number of consecutive Active Days up to today. A Streak freeze covers a missed day and a Break bridges its days without adding to the count; a missed day with no freeze, Break or Streak return resets the Streak. Always derived from the XP log by local date, with the freezes and Breaks, never stored on its own.
_Avoid_: Chain, run

**Best Streak**:
The longest Streak the reader has ever had, derived like the Streak and never stored; a reset of the Streak leaves it.
_Avoid_: Top streak, longest chain

**XP**:
The points a learning action earns: a right answer in a Game (1 per Round), a finished Game with at least half the answers right (+5), a new Best result in a Game Mode (+5), the solved Daily Crossword (15), a Review answer, Known or Unknown (1, at most 10 a day), a right answer to a Quick Question (2), and a Word Seen for the first time, in no earlier Cycle and not in History, on a day with a Daily Goal (1, up to the goal; Games stay uncapped beside it), or under a Weekly Goal (1, up to the week's goal, and always for the first 5 of a day). Setting a Daily Goal earns it for the Words Seen earlier that local day while no goal was in force, up to the goal set and once per Word, so the onboarding's first Word, Seen on «Беру!» before the goal step, keeps its XP; a Word Seen past a goal in force earns nothing from a later, higher goal. These are the UA Edition's defaults; the Edition config holds the amounts. Known on a new Entry, Learned, a Streak day, the first visit of the day, sharing and the Word of the Day give 0. A mistake never takes XP away, and a Game has no daily XP cap. Badges give no XP.
_Avoid_: Points, score, coins, experience

**XP log**:
The append-only record of the reader's progress, kept per Edition: XP records, the Daily Goal set (`word-goal`) and met (`goal-met`) for a day, a freeze consumed, a Break started, a Badge earned, a Badge opened (`badge-opened`, which ends its «НОВА» mark on every device) and a wrong answer in a Game (`wrong-answer`, which earns no XP and feeds the `rightRun` Badge) and a reset marker (a Progress reset). Every record has a unique id, a local date and a time. Sync merges XP logs as a set union by id, so two devices never double the XP. Total XP, Level, today's XP, Active Days, Streak, Best Streak, freezes held and Break eligibility are derived from the records after the latest reset marker and never stored.
_Avoid_: XP history, score table, ledger

**XP day**:
The records of the XP log of one local date more than 30 days past, folded into one record that keeps each of them by its id, so the log takes one record of Sync per day and not one per action. Never changed once written; a record counts once by its id however many XP days and devices hold it (ADR 0205).
_Avoid_: daily total, XP sum, archive

**Level**:
A step derived from total XP: 50 XP reach level 1, each level up to 10 costs 10% more than the one before, then every level costs 120 XP, with no top. The Edition supplies a name for every five levels. A Level locks nothing.
_Avoid_: Rank, tier, grade

**Daily Goal**:
The number of Words Seen the reader aims for on a local day: one of the Edition's options (10, 25 or 50 in the UA Edition), chosen in onboarding with 10 highlighted, or none when skipped; «Ціль і серія» in Settings sets it with a stepper or turns it into a Weekly Goal. Only Words count. It is recorded in the XP log as `word-goal` (the last set on or before a day is in force) and met once by a `goal-met` record, so a past day keeps the goal the reader had then; a change applies from the same local day and a day already met stays met. «Без цілі» in Settings turns it off the same way, a `word-goal` with none. It replaces the Daily Limit.
_Avoid_: Target, quota, Daily Limit

**Weekly Goal**:
The number of Words Seen the reader aims for from Monday to Sunday of the local week, set in «Ціль і серія» instead of a Daily Goal. Recorded as `week-goal` beside a `word-goal` of none at one instant, so every day under it is an Active Day at 5 XP, as with no goal; a later `word-goal` ends it (ADR 0244).
_Avoid_: weekly quota, week target

**Streak return**:
Bringing back a Streak of at least 3 days that exactly one missed day broke, offered on the next day only and at most once in any 30 days, in the sheet «Повернути серію?». Kept as a freeze record of the missed day under a return id: the Streak keeps its length, the missed day earns no XP and is no Active Day (ADR 0244).
_Avoid_: repair, restore, streak saver

**Streak shown**:
The setting «Показувати серію»: off, the Streak is hidden wherever the reader sees it while it keeps counting; XP and the Level stay. «Без лічильників» hides it too, with every other counter (ADR 0244).
_Avoid_: hide streak (the old name of «Без лічильників»)

**Streak freeze**:
A cover for one missed day that keeps the Streak, used automatically. A new reader holds 2, one is added for every 7 Streak days, and at most 2 are held at once.
_Avoid_: Streak saver, repair, shield

**Break**:
A pause of the Streak the reader starts: up to 7 days, at most 7 Break days in any 30 days in a row, free; the reader can end it early, and the days it did not use come back. Break days keep the Streak and add nothing to it; a day that was already an Active Day when a Break started on it stays an Active Day of the Streak.
_Avoid_: Vacation, pause (the polite pause is a notification rule), repair

**Badge**:
A kept milestone, about 20 in all: Streak days, confirmed learned Entries, the first win in each group of Game Modes, Daily Crosswords in a row, the first right Game answer on a rarity-5 Word Levels, a flawless Game and a run of right answers. Every Badge belongs to one Badge family. A win for a Badge is a finished Game with at least 60% of the answers right, on target as its poster says; a Game lost with its last Life before its Round limit is none. The Core holds a catalogue of conditions; an Edition chooses its Badges, names them and adds its own from the catalogue's parameterised kinds. A Badge is never taken away, keeps the date it was earned, syncs through the Account and gives no XP.
_Avoid_: Achievement, trophy, medal

**Badge family**:
A group of Badges an Edition declares, with a name, a description, a shape and a tone that every Badge in it is drawn with. The shapes are `hexagon`, `shield`, `circle`, `tile`, `wedge`, `diamond` and `checker`. The UA Edition has six. A Badge earned but never opened is new and carries «НОВА».
_Avoid_: Badge category, Badge group, tier

**Badge families overview**:
The head of the Badges screen: a card for each Badge family with its mark, name, how many Badges it holds, its description and its shape («ФОРМА · Шестикутник»), above every Badge with its mark, name and status: the day it was earned, «12 з 30» for the next one of a count, or «Закрита»; the condition and the exact progress show in the Badge sheet. The UA Edition ships it off. Its own Feature Switch, `badgeFamiliesOverview`, needs `badges`.
_Avoid_: families screen, family list

**Profile**:
The screen of the reader's whole progress: Level and progress to the next, Streak, Best Streak, the Active Days calendar (the last 35 days across months, with Break and frozen days), confirmed learned Entries by rarity, Badges with progress, the Best result of each Game Mode and a button to share the Level; the reader's earlier numbers (Seen, Favorites, Known, Game results) stay available. Without an Account it offers to save the progress. Its header shows the avatar (the first letter of the reader's name, a neutral mark without one), the name and «Рівень N — назва»; the name is optional, trimmed, at most 24 characters, synced through the Account and never sent with Analytics or any counter.
_Avoid_: Account (the identity that syncs), dashboard, stats screen

**Progress reset**:
«Скинути прогрес»: a reset marker the reader writes into the XP log. Every value derived from the log, Badges and Best results included, counts only the records after the latest marker; the Daily Goal in force is written again after it. Favorites, Collections, History, Seen, Knowledge Marks and Reviews, Hidden Entries, the Mix, the Rarity Range, settings, the name and the Account stay.
_Avoid_: wipe, delete data, sign out

**Mascot**:
The Edition's character, a silent figure that moves and shows short lines from the Edition in onboarding, celebrations (a new Level, a Badge, the Daily Goal), Game reactions and empty states, and never interrupts the Feed. The Edition supplies its vector; the Core draws its states and their motion. It makes no sound: the interface sounds of the app are not its voice.
_Avoid_: Avatar, bot, assistant, voice (of the Mascot)

**Interface sound**:
One of the short sounds the app plays for a shout, a right answer, a wrong answer or a tap, behind the `sounds` Feature Switch and the «Звуки» setting. It belongs to the interface, never to the Mascot.
_Avoid_: Voice, music, notification sound (that is the sound of a notification)

**Account**:
The optional identity that keeps a reader's words and progress across devices, called SLOVO ID in code and docs, and shown to the reader under the name its Edition gives it (set in the Edition's config). One Account works in every Edition; each Edition's data stays separate. An email has one Account, which every Sign-in method reaches: a Sign-in code, Sign in with Google or Sign in with Apple. Knowledge Marks, the XP log and Badges sync through it. Without an Account everything lives on the device only.
_Avoid_: Cabinet, login, admin user (the admin's own sign-in, not an Account)

**Session**:
One device's sign-in to an Account, ended on that device or on all at once.
_Avoid_: Token, login

**Sync**:
The background exchange of the reader's words and progress between a device and their Account. It needs an Account and waits for the network when offline.
_Avoid_: Backup, replication, cloud save

**Sign-in code**:
The one-time six-digit code from the email that signs the reader in. The first right code for an email creates its Account.
_Avoid_: OTP, PIN, password

**Sign-in method**:
A way a reader proves an email to sign in: a Sign-in code, or Sign in with Google or Sign in with Apple, whose identity token the backend verifies. Whatever the method, the email's one Account signs in, and the first sign-in of an email creates it (ADR 0047). The Edition's Feature Switches `googleSignIn` and `signInWithApple` turn the Google and the Apple method on.
_Avoid_: Provider, login type, auth method

### Discovery

**Feed**:
The vertical stream of Entries the user swipes through, opened from the Dashboard; Corrections, Idioms, Synonym Rows and Tips are mixed in among Words. Every 5th card of the Cycle is a Correction's turn while the Cycle has unseen Corrections, every 7th an Idiom's turn while it has unseen Idioms, every 9th a Synonym Row's turn while it has unseen Synonym Rows and every 11th a Tip's turn while it has unseen Tips, each counted from its kind's last card, at the Mix kind weight «Звичайно» («Менше» spaces a kind's turns twice as far apart, «Більше» twice as close). When turns fall on one card the order is Correction, Idiom, Synonym Row, Tip, and each loser takes the next card. While Entries are due for Review, every 3rd card that is no other kind's turn is a Word due for Review, labelled «Повторення», and a Correction, an Idiom, a Synonym Row or a Tip due for Review takes the next turn of its kind before a new one, Seen in this Cycle or not. An Entry whose card the reader read in this app session today (on screen long enough to be Seen) and passed without a Knowledge Mark takes no Review slot or turn again that day; it stays due in «Вчу» and the Game and comes back the next local day. The day is kept in memory for the app session only: no record, no Sync. The Word of the Day and the Review slot stay Words only; once the Word of the Day's card opened the day, that Word takes no other card of the Feed that day. A landing on it («До картки →» on the Dashboard, the widget or the notification) when the reader is further on shows its card right before the reader's card, not back at its own: the next swipe goes on from the card the reader stopped on, and the landing's card leaves the Feed once the reader is on another card. Beside Entry cards the Feed shows Feed Notices, which take no turn.
_Avoid_: Timeline, home list, home screen

**Reader's Place**:
Which card of the Feed the reader is on, and so which page the Feed's pager shows: the Feed keeps the card, and the Reader's Place moves the pager with it, as the reader swipes, as the Feed comes into sight or leaves it, as a hide drops or puts back cards, and for a turn asked (a Correction opened from a Word) or a landing asked on today's Word of the Day, each taken once. It survives a reopen of the composition (ADR 0013).
_Avoid_: Feed position, scroll position

**Feed Notice**:
A Feed card that is not an Entry, shown one at a time, except that the Weekly Recap and Yesterday share one page, the week first, when both are due and fit on the screen together; else Yesterday takes the next page. The 1.0 list: the Weekly Recap, the Community Word, a first-week card, Yesterday («Пам’ятаєш учорашнє слово?»: yesterday's Word of the Day as a quiz of three meanings, its own and two of other Words, its part of speech first, each Word's Short Definition or else its primary Definition, while the card keeps the primary Definition; the right one sets Known as «Знаю» does, a wrong one Unknown as «Не знаю» does, which starts a Review), «Може, на сьогодні досить?», a Level milestone at Levels 5, 10 and 20 that suggests a wider rarity or a new Category, the offer to save progress, «Ціль дня виконано!» once the Daily Goal is met, the later onboarding questions and the notification re-ask. «Може, на сьогодні досить?» comes once a local day after 50 distinct Seen Entries, has no setting and never locks the Feed. The save-progress Notice comes without an Account on day 3 of the Streak and after the first new Level, at most twice in all; the notification explainer and its re-ask, 7 days after a refusal, once, come only to a reader who did not answer «Коли нагадати?» in onboarding. A reader who finished the old onboarding gets the Daily Goal choice once through a Feed Notice, skipped once a Daily Goal was chosen, «Без цілі» included, as in Settings. In the Feed a Feed Notice comes before a due Review, a due Review before a Quick Question and a Quick Question before the rest. It counts in no turn and no Review slot and makes nothing Seen; swiping past it closes it for the local day.
_Avoid_: Banner, tip (a Tip is an Entry)

**Seen**:
An Entry is Seen in the current Cycle once its card stayed on screen for a minimum dwell time in the Feed, or the user opened it from a notification or widget. The Dashboard's reveal of the Word of the Day makes it Seen, through the Feed's own Seen. In a Category's Feed an Entry never Seen before (not Seen in the current Cycle, not in History, not Hidden) becomes Seen after the same dwell time, through the Feed's own Seen, so it counts toward the Daily Goal and earns XP as any Seen Entry does; an Entry Seen before, such as a Favorite met again there, makes nothing Seen. Opening an Entry from Search, «Попередні слова», a Curated Collection, a Correction Type or a Category's screen, the Rarity Test and Feed Notices make nothing Seen.
_Avoid_: Viewed, read

**Cycle**:
One pass through all eligible Entries. The first Cycle opens with the Starter Words, shuffled among themselves; later Cycles have no such head. When every Entry is Seen, the user is told to wait for new Words, and the next swipe starts a new Cycle in which nothing is Seen yet.
_Avoid_: Round (that is a Game term), loop

**Knowledge Mark**:
What the reader says about an Entry on its card: Known («Знаю») or Unknown («Не знаю»). A side swipe sets it (right Known, left Unknown) or the «⋯» sheet does; a repeated swipe to the same side changes nothing, only «Зняти позначку» removes it, and undo within 4 s restores the previous state. A mark set from 0.8.13 on keeps the time it was set; only marks with a time count in a Weekly Recap. On a Correction, Known means "I already say it right". A mistake in any Game Mode is an Unknown mark; there is no separate list of hard words.
_Avoid_: Rating, grade

**Review**:
An Entry coming back to the Feed after 1, 3, 7, 30 or 90 local days. Unknown starts it at 1 day; Known on a Review moves it to the next step; Unknown at any step starts again at 1 day. Entries on the old 7-day step move on to 30 days. A Review overrides Seen: a due Entry comes back even if it is Seen in the current Cycle. Game answers never move a Review, except that a wrong answer marks the Entry Unknown.
_Avoid_: Repeat, flashcard, spaced repetition

**Due**:
An Entry is due for Review on or after its Review day, and stays due until the reader marks it. A Hidden Entry or an Entry that is not eligible is skipped until it is eligible again.

**Learned**:
An Entry that is Known on its 90-day Review. It stops coming back for Review and stays in the Cycle. Badges and the Profile count confirmed Entries: an Entry is confirmed when it is Known on a Review of 7 days or later, or answered right in a Game or a Quick Question.
_Avoid_: Mastered

**Self-check**:
A setting («Перевір себе», off by default) that hides the answer on an Entry card until the reader taps: a Word card shows only the Lemma with Stress, part of speech and Category, a Correction card only the non-standard form, an Idiom card only the expression and the chip of its Idiom Type, a Synonym Row card only its dominant («іти → ?»), a Tip card only its title and its non-standard form (only the title when it has none). The Knowledge Mark buttons work only after the reveal. It applies to the Feed, the Word of the Day included, and not to the widget or Share Cards.
_Avoid_: Quiz mode, test mode

**Due Quiz**:
The quiz «Перевір себе» on the «Вчу» list over the Words Due for Review today: for each, its Lemma and three meanings, as Yesterday asks them, each Word's Short Definition or else its primary Definition; the right meaning sets Known, any other Unknown. It shares its UI name with the Self-check setting and is not it: the Self-check hides the answer on Entry cards, the Due Quiz asks the Words due today.
_Avoid_: Self-check (for this quiz), Review quiz, flashcards

**Mix**:
The set of Categories of Words, plus Corrections as a whole with their own Categories under it, plus Idioms, Synonym Rows and Tips each as a whole, that the reader chose to see in the Feed, notifications, widgets and the Game. At least one Category of each list always stays in the Mix. A Category of Words can be in the Mix in part, with some of its Subcategories taken out: their Words are out, its Words without a Subcategory stay, and the last Subcategory taken out takes the Category out. The Mix also holds the Mix kind weights and the frequency of the Quick Question; rarity is the Rarity Range, a setting of its own. The Mix is the tab «Теми» in the centre of five (Стрічка, Ігри, Теми, Збережене, Профіль), its root screen «Мої Теми» with no way back, which also holds «Рідкість»; behind the `mixTab` Feature Switch, off giving the four tabs of before with «Мої Теми» and «Рідкість» in Settings.
_Avoid_: Filter, preferences

**Chosen Mix**:
The Mix as the reader chose it now on «Теми», against the Mix as kept and followed. A choice stands on the screen at once; the Mix keeps it after: the Categories of Words in one change once the taps settle, a choice taken back with no write, every other choice at once. The last tap wins, and a change that could not be kept goes back. While the reader is on «Теми», the Cycle, the plan, the Feed and the Game follow the Mix only once the reader leaves
_Avoid_: draft Mix, pending Mix

**Rarity Range**:
«Рідкість»: the rarities of Entries the reader wants, from a bottom to a top, «від 1 до 5» by default, «лише 3» when both are one. Only Entries within it appear anywhere new: the Feed, notifications, widgets, every Game Mode, and the Daily Crossword of Words. A Correction, Idiom, Synonym Row or Tip whose rarity is not written yet stays in every range (ADR 0217). A setting of its own, not part of the Mix; set on five slanted bars in the «Рідкість» sheet of «Мої Теми» on the tab «Теми», in Settings while that tab is off, and its top alone by the Rarity Test or the Vocabulary Size Test, which put the bottom back to 1 (ADR 0156); onboarding's «Рівень» sets nothing.
_Avoid_: Rarity Ceiling, Rarity Floor, ceiling, floor, difficulty, level, maximum difficulty

**Mix kind weight**:
«Менше», «Звичайно» or «Більше» for each of Corrections, Idioms, Synonym Rows and Tips in the Mix; Words fill the rest. «Вимкнено» stays a separate switch per kind. The questionnaire's «Навіщо» sets the starting weights.
_Avoid_: Ratio, priority

**Quick Question**:
A Feed slot that shows one Round over an Eligible Entry: a Round of an enabled Game Mode or a Word Meaning question, each with the same chance. The Mix sets its frequency: off, every 20th, every 10th (default) or every 6th card. A right answer earns 2 XP; a wrong one marks the Entry Unknown. It makes nothing Seen beyond its Entry's own rules.
_Avoid_: Pop quiz, Feed Game

**Word Meaning question**:
A round type of the Quick Question, not a Game Mode: the Lemma of a Word that is an Eligible Entry («„{word}“ — це…») and four Definitions shown whole, its own among them. Each Word shows its Short Definition, or its primary Definition when it has none, as the right option and as a Distractor alike; the Distractors are of other such Words, of the same part of speech first. A Word whose shown Definition holds its Lemma is never asked. The sheet shows the primary Definition. It has its own Feature Switch.
_Avoid_: Definition mode, meaning Game

**Questionnaire**:
The questions that tune the Feed to the reader. Onboarding asks two: «Рівень», how well the reader knows the language (sets the top of the Rarity Range, «Тільки починаю» «до 2» to «Мовний гурман» «до 5»; «Не знаю» opens the Rarity Test, whose result sets it) and «Навіщо» (sets the Mix kind weights); skipping them keeps the defaults. The interests question (unselected Categories become Hidden Categories), the vocabulary self-rating (decides whether to offer the Rarity Test) and the Mix review come later through Feed Notices. The reader can retake it from Settings, «Рівень» there without «Не знаю». Its answers reach the owner only as anonymous counters and as properties of the anonymous Analytics id.
_Avoid_: Survey, form

**Hidden Entry**:
An Entry the user disliked; it never appears in the Feed, notifications, widgets or the Game again unless unhidden. Any kind of Entry can be hidden from its card, and the Hidden screen lists Hidden Entries by kind, Synonym Rows («Синонімічні ряди») and Tips («Поради») included, while the Edition turns the kind on.
_Avoid_: Disliked, blocked, muted, hidden word

**Hidden Category**:
A Category, of Words or of Corrections, the user took out of their Mix, whether from the Mix itself, from a card's hide action or on the Hidden screen. Hiding a Category and taking it out of the Mix are one and the same; its Words or Corrections are excluded from everything new the same way as a Hidden Entry.
_Avoid_: Muted topic

**Eligible Entry**:
An Entry that may appear anywhere new (the Feed, notifications, widgets, the Game): not Retired, of a kind whose Feature Switch is in effect, in the user's Mix (a Word of a Category in the Mix; a Correction while Corrections and its Category are in; an Idiom while Idioms are in, a place name only while `placeNames` is on too; a Synonym Row while Synonym Rows are in; a Tip while Tips are in; each within the Rarity Range, or with no rarity written yet) and not Hidden. An Entry that is not eligible stays visible wherever the user already keeps it.
_Avoid_: Available, visible, active entry

**Comparison Key**:
The form a text is compared by, which the Core gives from the Edition's Language Traits for one purpose: a typed answer in the Game, a Search query, or a Definition or option among Distractors. Every Comparison Key folds case with the Edition's locale, takes out Stress marks, writes each character the Edition reads as an apostrophe as one and drops spaces at the ends; a Search query's also reads the Edition's Search letters alike (г/ґ, е/ё), and a Definition's reads the spaces between words as one. Two texts match when their Comparison Keys are equal.
_Avoid_: Normalized text, search key, folded form

**Search**:
«Пошук»: finding Entries by their visible text, behind a magnifier in the «Стрічка» header. It covers every Entry of a kind the Edition turns on that is neither Retired nor Hidden, the Mix and the Rarity Range aside, and ignores case, Stress, the kind of apostrophe, г/ґ and е/ё. A text matches from 2 characters when it or one of its words starts with the query; «За значенням», from 3 characters, finds Words by their Definition and the Synonym Rows that contain the query. Opening a result makes nothing Seen. The last 10 queries stay on the device.
_Avoid_: Lookup, filter, dictionary

**Rarity Test**:
«Перевірка рівня»: 10 Words, 2 of each rarity, each shown as its Lemma with Stress for «Знаю» or «Не знаю», which set the top of the Rarity Range to the highest rarity of which the reader knew at least half of the Words asked («до 1» when there is none). Optional in onboarding, from «Не знаю» on «Рівень», and again from Settings. It sets no Knowledge Mark, starts no Review and makes nothing Seen.
_Avoid_: Level test, placement test, quiz

**Vocabulary Size Test**:
«Скільки слів ти знаєш?»: 4 lists of 16 words, the commonest first, of which the reader taps those they know: 56 live Words spread over the 5 rarities and 8 made-up words of the Edition, which set the result back for a reader who taps words they don't know. It estimates how many Words of the Language Pack the reader knows, to a thousand, and sets the top of the Rarity Range by the Rarity Test's rule; when nothing can be told (more than half the made-up words tapped, or an estimate of 0) it offers the test again and keeps and sets nothing. It opens from its card on the tab «Ігри» and from Settings, where it takes the place of the Rarity Test's retake. Each result is kept and synced with its date, so the next one shows the change, and has a Share Card. It sets no Knowledge Mark, starts no Review, makes nothing Seen and earns no XP; the Mix, the Rarity Range and the Hidden Entries don't change it.
_Avoid_: Level test, vocabulary quiz, word count

**Weekly Recap**:
«Твій тиждень»: a Feed Notice on the first open of a local Monday about the Monday–Sunday week before it: the Entries Seen, the Favorites added, the Known marks set in that week (left out with the Knowledge Marks off) and the current Streak, with a Share Card behind a share icon. «Готово» folds it away for that week, and a toast offers «Повернути» once; the next Monday's comes as usual. No Weekly Recap follows a week without an Active Day. Its card and Yesterday's address the reader with «ти».
_Avoid_: Weekly report, digest, summary

**Community Word**:
«Слово тижня спільноти»: a Feed Notice on a local Monday right after the Weekly Recap, showing the Entry readers most added to Favorites in the last ISO week (the lower id on a tie) on a red card with the Mascot, with «Зберегли {n} читачів», or «Вибір читачів» while fewer than 10 readers added it. There is none when nobody added anything or the Entry is Hidden or Retired for the reader. A tap opens the Entry.
_Avoid_: Word of the week, top word, trending word, Word of the Day

**Community Counters**:
Anonymous counts of how many readers know an Entry, don't know it and saved it, shown under its mark buttons as «Знають {known} з {total} читачів · зберегли {saved}», and of its Favorites adds per ISO week, which choose the Community Word. A device sends only the changes it made itself after the update, with no Account, no device id and no Install id, never Game answers, and nothing while «Ділитися анонімною статистикою» is off; the server keeps totals, never one reader's marks. They are not Analytics.
_Avoid_: Stats, statistics (the reader's own numbers), ratings

**Analytics**:
Reader-consented product events (onboarding steps, Games started, finished and abandoned, Review, goals, Streak events, settings, screens, taps of named controls by screen and control id only) sent with the Install id as the distinct id through one port of the Core, to measure retention and goal completion. No advertising id, no location, no contacts, no session recording and no tracking prompt. One Settings switch, «Ділитися анонімною статистикою», turns off both Analytics and Community Counters. Distinct from Community Counters, which count Entries and never events.
_Avoid_: Tracking, telemetry, stats (the reader's own numbers)

**Statistics consent**:
The question the onboarding asks a reader whose phone's region is in the EEA or unknown, or whose phone's time zone is in the EEA, with two equal choices, before anything is sent: the answer sets «Ділитися анонімною статистикою», which is off for that reader until they choose and on for every other reader (ADR 0210).
_Avoid_: Cookie banner, GDPR prompt, tracking prompt, opt-in

**Mistake Report**:
«Повідомлення про помилку»: what a reader sends from an Entry card's menu about a mistake in that Entry: its type (typo, Stress, Definition or other), an optional comment of at most 500 characters (required for other), the Edition, the Entry id, the app version and the content version. From a pick Round's row in the Game Review, the flag «Погане питання?» sends one of type `options` about the Round's Distractors: the Round's Game Mode, every option with its key and text, the right option and the reader's choice, and the Entry the Round asked about. It carries no device id and no Install id; a signed-in reader's report names their Account, an anonymous one nothing. It waits on the device until it can be sent, and is kept on the server until the owner resolves it in the Owner admin's Content queue.
_Avoid_: Bug report, feedback, complaint

**Feedback**:
«Побажання»: what a reader writes the owner from Settings › «Допомога»: its kind (idea, bug or other), a text of at most 2000 characters and an optional reply email, with the Edition, the app version, the phone model and the Support code; a signed-in reader's Feedback names their Account. It goes out through the Send queue, at most 5 a day per IP, and the owner reads it in the Owner admin's «Побажання» (ADR 0245).
_Avoid_: Mistake Report (which is about one Entry), review, support ticket

**Send queue**:
The one Core queue of what a reader sends the owner, Mistake Reports and Feedback, each in its own device-only record of unsent items: it sends at launch, on each return and after an item taken, and keeps an item that met no network until it goes (ADR 0245).
_Avoid_: Outbox, retry queue

**Daily Limit**:
Retired in 1.0. The old setting «Ліміт на день» is replaced by the Daily Goal and by the Feed Notice «Може, на сьогодні досить?» after 50 Seen Entries. The word survives only in history.
_Avoid_: use Daily Goal or the 50-Seen Notice

**Mood**:
«настрій»: a set of Feed parameters the reader chooses once a local day on the Dashboard: a rarity band inside the Rarity Range (never crossing or lowering it) and a shift of each Mix kind weight. The Edition lists its moods (id, name, emoji) and names the four the Dashboard shows. The choice can be skipped or changed, ends with the local day and syncs; no Mood means the Feed as before. While `moodEffect` is on, a line under the check-in says what the picked Mood changed in the Feed (the Mood's `effect`), and a second tap on the picked Mood unpicks it: no Mood that day.
_Avoid_: Emotion, feeling, vibe, roulette

**Reserved**:
A Word already promised to a scheduled notification, so no other notification picks it. While `dailyWallpaper` is on and no notifications come, the Word of each coming morning is Reserved all the same, for the Daily Wallpaper File. Reserved is not Seen.

**Notification time**:
One of the user's local times of day at which a notification comes, such as 09:00. A new user has the Edition's default times; in onboarding «ДЗИНЬ!» («Коли нагадати?») offers the Word's time at the Edition's morning time and the Reminder's at its evening time (UA 09:00 / 20:30) under a switch that is on, each open to the time picker, «Готово» and «Без нагадувань». The Notification schedule (ADR 0243) sets them: 1 to 10 Word notifications a day split evenly from the first time to the last, the times between rounded to 5 minutes, and the evening Reminder's own time; one switch «Сповіщення» turns all of them on or off. The onboarding's answer becomes one Word a day at the Word's time and, with its switch on, the Reminder on at its time (ADR 0243, amended 26.12); «Без нагадувань» turns notifications off. Notification times stay on the device. Notifications come at most 14 days after the user last opened the app: the last one of the 14th day is a farewell with no Word, and nothing comes after it until the next open; the device holds at most 64 pending, so more a day reach fewer days ahead. The first Word notification of a day is the Word of the Day; the evening Reminder chooses between the Streak warning (Streak of 7 days or more, today below 5 XP, no freeze held), «Ціль ще не виконана» (on a day with a Daily Goal, while it is not met) and «Сьогодні ще не було слова» (on a day with no Daily Goal, a Weekly Goal's included, while it is no Active Day and has no Word Seen), or nothing; the polite pause covers all of them, and the farewell «Ми зупиняємо нагадування» comes on the 14th day without opening.
_Avoid_: Reminder, alarm, schedule

**Notification schedule**:
«Сповіщення» on one screen (ADR 0243): how many Word notifications a day (1 to 10), the first and the last Notification time, the days of the week they come on, their Word sources, and the evening Reminder «Нагадати про серію» with its time, which comes every day. At least one day and one Word source stay on. It stays on the device.
_Avoid_: Schedule settings, notification plan (the plan is what the device holds)

**Word source**:
Where a Word notification's Word comes from, «Які слова»: «Нові» (unseen in the Cycle), «Улюблені» (in Favorites) or «На повторення» (Due for Review on the notification's day). The sources on take turns over the times of a day; a source with no Word left gives a new Word.
_Avoid_: Word kind (a kind is an Entry kind), filter

**Word of the Day**:
One unseen Word fixed for the user's local calendar day; it is revealed on the Dashboard, opens the Feed and is the morning notification. It is pinned for the whole day: while it is Hidden, Retired or out of the Mix, one other Word stands in for it on the Dashboard and in the Feed alike, and once it is eligible again, such as restored from the Hidden Entries, it is the day's again in both. Each day its card was Seen joins the reader's archive «Слова дня» in Saved, synced, newest first; a Retired Word stays there.
_Avoid_: Daily word

**Pronunciation**:
The Word read aloud by a recorded narrator voice. Every live Word has a Recording in the default Narrator Voice, the others only on the owner's request; a Word without a Recording in the chosen voice shows a disabled sound button, and the device's voice reads only while `recordedOnly` is off (ADR 0195).
_Avoid_: Audio, TTS

**Narrator Voice**:
One of the Edition's recorded voices that read Words. The reader chooses one in Settings › «Голос диктора», behind the `narratorVoice` Feature Switch; a tap on a voice chooses it and reads the Edition's sample Word in it (UA: заплава). The Edition config declares each with a display name and a description, and one as the default (UA: Соломія, ADR 0224), which reads while the switch is off. The onboarding asks it in «ГОЛОС», right after the first Word (behind `voiceStep`, which depends on `narratorVoice`): «ОБИРАЮ» saves the voice picked, «Пропустити» keeps it as it was. The onboarding's steps, each under its switch, are the welcome, the Statistics consent where asked, the first Word, «ГОЛОС», «ГРАЙ!», «Рівень» and «Навіщо», «Звідки?», the Daily Goal and «Коли нагадати про слово?»; `ONBOARDING_STEPS` in `@slovo/contracts` is the one list.

**Recording**:
A Narrator Voice reading one Word, made ahead of time and keyed by Word id, Narrator Voice and Recording Kind. Recordings live in the Media Store and are cached on the device; only the Starter Media's are bundled in the app. Corrections, Idioms and Synonym Row members have none.

**Recording Kind**:
How a Recording reads its Word. The first and only Kind is `plain`, the Lemma in its first Stress; each later Kind comes with its own Feature Switch.

**Media Store**:
The Deployment's file storage for Recordings and Illustrations: Cloudflare R2 behind Cloudflare's CDN, at public URLs that carry the file's content hash. Postgres describes each file; the Media Store holds it.
_Avoid_: bucket, CDN (as names of the whole), assets (assets are the Edition's own files in the repo)

**Starter Media**:
The media the app bundles so a first launch works offline: the default Narrator Voice's Recordings of the first 300 Words of the default Mix, the sample Word in every voice, and those Words' Illustrations. Those 300 Words (the Starter Words) open the app's first Cycle, shuffled among themselves.

**Needs new recording** («потребує нового запису»):
The mark on a Word whose text or stress changed in the content database; Pronunciation hides for it until a new Recording of the new text reaches the device in a Patch, which clears the mark (ADR 0099).
_Avoid_: Stale audio, outdated recording

**Share Card**:
A branded image of an Entry, of the reader's Weekly Recap («Мій тиждень у SLOVO»), of their progress on the day it happens (a Level reached, a Badge earned, a Streak milestone), made for sharing outside the app or saving to Photos. It is a poster: what it shows stands on a red slanted band over its text, with the brand mark at the foot. A Word's Share Card also comes as a wallpaper («Шпалери»), the size of the phone's screen.
_Avoid_: Screenshot

**Widget Mode**:
What a home-screen widget shows, chosen per widget: Улюблене (the Favorites), one Collection, Категорія (one Word Category, while `widgetCategoryMode` is on) or Усі слова (every Eligible Entry, of which the Widget Snapshot carries a random 1000, the same for a week from Monday, so an Entry shown for an hour or a day stays when the app writes again; while `widgetCategoryMode` is on every Word Category with Eligible Words first gets an equal share of the 1000, so none is left empty). Every mode shows only Eligible Entries, and Усі слова also up to 100 Own Words, within the 1000, once the reader turns «Віджет» on under «Де показувати»; an Own Word on the widget has no buttons. With `widgetCategoryMode` the reader also sets the frequency («Нове слово») with which a widget moves to the next Entry.
_Avoid_: Game Mode, filter

**Widget Snapshot**:
Everything each Widget Mode may show, decided by the Core and ready to draw, which the app writes for the widget to read: into the App Group on iOS, into the app's private folder on Android. It also says whether today's Word of the Day was Seen (`wordOfTheDaySeenOn`), for the medium widget's sleeping Mascot. A Word may carry its first example (`example`), which the large widget shows. It may carry the Streak, which the round lock-screen widget draws under the SLOVO mark (`streak`), today's Daily Goal, which the Daily Goal lock-screen widget draws as a ring of the Words Seen against the goal (`dailyGoal`), and whether the lock-screen widget is on (`lockScreenWidget`). The widget's package adds, each only while its Feature Switch is on: that the heart, sound and share buttons are on (`buttons`), the Word Categories of the mode Категорія with their drawn Words (`categories`), the stock of the Widget Quiz (`quiz`) and the Pinned Word (`pinned`). The widget reads nothing else, and writes only Widget Wishes; Android's widget, which shows the mode Усі слова alone, writes nothing.
_Avoid_: Widget cache, widget database

**Widget Quiz**:
The quiz on a home-screen widget: a Word's Short Definition, or else its primary Definition, and four Lemmas, the Word's and three Distractor Lemmas, of which the reader taps one. The Core draws a stock of 40 questions into each Widget Snapshot, over Eligible Words the games may use; the widget only asks them one after another: after an answer «Далі →», or a few seconds, brings the next. A tap on the meaning opens the app, a tap between the options does not. It is not a Game: no XP, no Knowledge Mark, no Active Day.
_Avoid_: Widget game, Due Quiz, Quick Question

**Pinned Word**:
The one Entry, of any kind, the reader pinned from its card («Закріпити на віджеті»): every home-screen widget but the Widget Quiz and the Daily Goal shows it under «МОЄ СЛОВО» for 24 hours, or until they unpin it or pin another. It is kept on the device and shown whatever the Mix and the Rarity Range, unless the reader hid it or it is retired.
_Avoid_: Pinned Entry, sticky word, Word of the Day

**Widget Wish**:
What the widget writes when the reader taps the heart on it: the Entry, whether they want it among the Favorites, and the instant. The widget never writes the reader's state; the app applies the wishes through Favorites at its next opening, the latest wish of an Entry winning (ADR 0241).
_Avoid_: Widget action, widget favorite

**Daily Wallpaper File**:
The wallpaper pictures of today's Word of the Day and of the Reserved morning Words of the next days, one per local date, which the app draws and writes into the App Group with a file that lists them by date. The App Intent «Шпалери зі словом дня» hands a Shortcuts automation the picture of the local day, an error when there is none, or another that says the wallpapers are off while `dailyWallpaper` is off, which the file carries so it holds offline; it never hands an earlier day's Word. It is separate from the Widget Snapshot.
_Avoid_: Wallpaper cache, wallpaper snapshot

**Spotlight Snapshot**:
What the iPhone search may find, decided by the Core: each Entry in Favorites, any Collection or the Word of the Day archive once, and each Collection as «Колекція · {n} слів», Hidden and Retired Entries left out and never an Own Word. A local Swift module writes it into CoreSpotlight, replacing the whole index; with `spotlight` off it is empty.
_Avoid_: Search index cache

### Game

**Game**:
A run of Rounds in one Game Mode: up to 15 Rounds with 3 Lives by default. A Game Mode may set its own Lives, Round limit and time limit: «Виживання» has no Round limit, «На час» 60 seconds and no Lives, a mistake taking 3 of them. In every Game Mode up to 5 Rounds are drawn from eligible Entries that are Unknown or due for Review, the rest as before. Its Rounds grow harder by rarity: the first third asks Entries of rarity 1 and 2, the second up to 3, the last at most two of rarity 4 or 5 in every five Rounds, and a reader below Level 5 meets none of rarity 4 or 5, unless too few easier Entries are left. A wrong answer marks the Entry Unknown. At its end the Game shows its Game Review. The Daily Crossword is not a Game.
_Avoid_: Quiz, practice, test

**Game Mode**:
The kind of challenge in a Game. A Game Mode sets its Lives (or none), its Round limit (or none), its time limit (or none), the form of its answers and the group of the mode screen it stands in, and has its own Feature Switch. The games new to the reader (`NEW_GAMES` in the app, Flashcards among them) stand above every group under «Нове» until they are taken off that list. The Core modes, in their groups:

- The leading rows, with no title: «Вгадай слово» (`guess-word`), a Definition → pick the Word, getting harder as it goes (Rounds 6–10 an Example with a gap, Rounds 11–15 a Definition → type the Word); it asks about idioms of Idiom Type `idiom` the same way, with four idioms (place names never play), about Synonym Rows with «Що є синонімом до „{домінанта}“?», one member of the row right and members of other rows wrong (only while the Mix holds at least 4 Synonym Rows), and about Tips, each with its own Game question; «Виживання» (`survival`), 3 Lives and no Round limit.
- «Звук»: «Наголос» (`stress`), tap the stressed vowel.
- «Значення»: «Обери правильне» (`correction`), a sentence with a non-standard form → pick the standard equivalent; «Пари» (`pairs`), match 4 Words to 4 Definitions; «Фразеологізми» (`idiom-meaning`), an idiom or a proverb → pick its meaning; «Значення слова» (`word-definition`), a Lemma → pick its Definition out of 4, the Word Meaning question's Round, under an id of its own; «Синоніми» (`synonyms`), a Word → pick one of its one-word synonyms out of 4, never one of its root, the Distractors Lemmas of its part of speech, its Distractor pool first, never a synonym of the Word or of the right option, no option with Stress; it asks Synonym Rows too, in turns with Words; «Встав слово» (`fill-gap`), an Example with a gap at the Lemma, the Word's Short Definition (else its primary one) under it → pick the Word out of 4, in every Round, never a Word whose shown Definition holds its Lemma or its root. Each of these last three has 15 Rounds, 3 Lives and its own Best result. Also «Впиши слово» (`type-word`), a sentence with a non-standard form → type the standard form; «Звідки слово» (`origin`), pick the language a Word came from; «Англіцизми» (`anglicism`), the same as «Обери правильне» with anglicisms only; «Склади вислів» (`build-idiom`), tap an expression's own shuffled words into order by its Definition, with no decoy words; the last word tapped gives the answer, with no «Перевірити».
- «Букви»: «Анаграми» (`anagram`), assemble the Word from shuffled letters; «За літерами» (`by-letters`), type the Word by its Definition into one blank per letter, «Відкрити літеру» opening one letter at a time until one is left, at no cost.
- «Швидкість»: «На час» (`timed`), 60 seconds of play and no Lives, a Definition → pick the Word; a mistake takes 3 seconds of the play time; its clock stops while the answer banner shows and runs again as the Game moves on. A countdown 3-2-1 comes before each of its Games, «Ще раз!» too, and takes no play time. Its rules show before its first Game on the device, and later from the «i» of its card.

Editions may add modes through an Extension Point.

**Round**:
One prompt with exactly one right answer. The number and form of its options depend on the Game Mode: a pick of options, a tap on a vowel, a pair in a pairs grid, chips tapped in order (the letters of a Word or the words of an expression, no decoys), or typed text.
_Avoid_: Level, question

**Answer Form**:
The form a Round's answer takes, which the Game Mode decides: a pick of options, a tap on a vowel, a pair in a pairs grid, chips tapped in order, or typed text. Each Answer Form owns what a Round in it holds, the Round the reader sees, how an answer is judged and how many Rounds and Entries it spans; the Game keeps only Lives, Rounds passed, the Best result and the timer.
_Avoid_: Question type, answer type, input mode

**Life**:
One allowed mistake in a Game Mode with Lives; a wrong answer costs a Life, losing all Lives ends the Game.
_Avoid_: Heart, attempt

**Distractor**:
A wrong option in a Round. Among Word Distractors the Core first offers those that share the answer's form: a Plural-only noun for a Plural-only noun, a verb of the same Aspect and as reflexive as the answer for a verb; then the same gender; then the same ending. A Word Distractor never fits the answer too: it is not a Synonym of the answer, whichever of the two lists the other, and shares no Synonym with it. Among Correction Distractors («Обери правильне», «Англіцизми») a noun the Edition classes (Language Traits `nounClasses`: gender, number and, where the case form differs, animacy) takes only nouns of its class, so each fits the sentence frame as the right one does («Дякую за відгук / цінник / рецепт», never «за кадровик»); and every Correction Distractor has the right one's head part of speech as the Edition's signs tell it (Language Traits `partOfSpeechSigns`: endings of verbs and adjectives, lists of adverbs, pronouns and function words, phrases named whole such as «до речі» or «зважаючи на»; a noun its `nounClasses` list): a single word or a phrase headed alike, a phrase opening with a preposition a preposition, never a noun phrase for an adjective («щасливий кінець» for «випадковий»), a prepositional phrase for an adverb («протягом року» for «раптом») or a noun for an interjection («зустріч» for «вибач»); one whose part is unknown only for one unknown too. A Correction may carry three Distractors of its own, written in the form its standard sentence needs and plausible there, though wrong; «Обери правильне» then offers its standard form among those and takes none from other Corrections (ADR 0228). Without them, with fewer than three the Round is left out, never filled with another kind. Among them the Core offers standard forms in the right form's grammatical form, then those as written; within each, those whose main standard equivalent ends like the right one's (the sign of the same part of speech, a reflexive ending left out), then those ending like the right form; the same Correction Type only breaks a tie. The right option stands in the form its standard sentence needs only while three Distractors take that form; else it is the main standard equivalent as written and the Distractors stand as written too, so all four options are in their dictionary form («дивитися», not «дивимося», among infinitives); «Англіцизми» puts it in its sentence's frame alike the Distractors. A Word or an Idiom the editor keeps **out of the games** (`outOfGame`, for one no Distractor pool fits, ADR 0232) is never a Distractor and never asked, in a Game, the Quick Question, the Daily Crossword, the Due Quiz or Yesterday's quiz; the Feed, the widget, its card and the lists show it as any other.

**Best result**:
The highest result of one finished Game in a Game Mode: its right answers, in every Game Mode; one per Game Mode per Edition. Stored, since finished Games are not kept, and written only when a finished Game beats it; a Game left before its end never counts.
_Avoid_: High score, top score

**Game Review**:
The result screen's plain list «Огляд раундів» of every played Round in order, in every Game Mode: ✓ or ✗ and the word; each pair of «Пари» is one row. A row neither expands nor opens the Entry. Its answers are kept only until the result screen and are not stored.
_Avoid_: Mistakes list, answer log

**List Game**:
A Game started by «Грати» on a Collection, Favorites or History: it asks only the Eligible Entries of that list, its Distractors still from every eligible Entry. It needs 5 Entries the Game Mode can ask, and has as many Rounds as it can ask, 15 at most; only a Game Mode with a Round limit and no time limit plays one, never «Виживання» or «На час». It keeps no Best result and earns only the XP of its right Rounds, no finish or best bonus. «Ще раз!» plays the same list again; leaving returns to it. Behind the `listGame` Feature Switch.
_Avoid_: Custom game, list quiz

**Flashcards**:
«Картки»: a deal of up to 15 Eligible Words, shuffled, each shown with its Lemma, flipped by a tap to its meaning and answered by the Feed's swipe, right «Знаю», left «Не знаю», or by the button of the same name under it. «Знаю» needs no flip, while «Не знаю» on the front flips the card first; an answer writes the same Knowledge Mark as a Feed swipe at once; leaving midway keeps the answers. From the Games hub it deals from History when History holds 15 Eligible Words, else from all; from a list's «Грати», that list's Words. Needs 5. Its end shows the Words known and unknown and deals the unknown again. A guide of three steps shows over the first deal on the device, once. Not a Game: no Lives, no Best result, no Game XP. Behind the `flashcards` Feature Switch.
_Avoid_: Cards game, flip cards, deck

**Daily Crossword**:
«Кросворд дня»: one 5×5 crossing crossword a day, the same for every reader with the same Rarity Range on a local date. Its blocks leave runs of white cells, each run a Word within the Rarity Range, Hidden Entries included, numbered where it starts; across and down Words cross and share their letters, and a few crossing cells come pre-filled. One clue at a time, the current Word's primary Definition, is entered on the Letter Wheel. Solving it earns XP once a day; it is not a Game.
_Avoid_: Daily puzzle, crossword game, Word of the Day

**Letter Wheel**:
The Daily Crossword's ring of the current Word's letters, repeats kept, plus one decoy letter of the Edition's alphabet, shuffled by the day's seed and traced with a finger to enter the Word.
_Avoid_: keyboard, letter circle

**Crossword Hint**:
«Підказка»: fills the first empty letter of the Daily Crossword's current Word; it costs nothing and only marks the day as hinted, so its solve shows no «без підказок».
_Avoid_: reveal, help

**Solve time**:
The seconds the Daily Crossword was on screen until it was solved, kept and synced with its XP log record; a solve recorded before it has none.
