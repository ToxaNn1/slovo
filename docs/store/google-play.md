# Google Play kit

Everything the Play Console asks for SLOVO (`app.slovo.uk`, ADR 0249), ready to paste. The texts are the live App Store copy ([app-store.md](app-store.md)) adapted to Google Play's limits and to the first Android release, which has a home-screen widget but no lock-screen one (ADR 0249). The page says the same as the App Store's (owner, 31.12): the description is word for word the live one but for the lock screen, which Android has no widget on. Graphics are in [google-play/](google-play/), made by [frames.py](frames.py) from a release build of 31.12 on the live content (large emulator, light Theme).

## Store listing (Ukrainian, default language `uk-UA`)

### App name (30)

`SLOVO: слово дня українською` (28)

### Short description (80)

`Рідкісні українські слова щодня: наголос, тлумачення, кросворд дня та ігри` (74)

### Full description (4000)

1243 characters.

```text
Мова багатша, ніж ти думаєш. SLOVO повертає рідкісні й забуті українські слова — ті, яких ти ще не чув.

Щоранку на тебе чекає Слово дня: тлумачення, наголос і приклад вживання. Слова відбираємо з академічних словників української мови, а тлумачення й приклади пишемо власні.

Гортай Стрічку рідкісних слів, як новини. Хочеш почути, як слово звучить? Торкнись голосу — і диктор прочитає його вголос (озвучку поступово додаємо до всіх слів).

Слово запам’ятовується, коли з ним граєш. Кросворд дня щодня новий, а на вкладці «Ігри» слова стають грою: де наголос, пари, анаграми, обери правильне, на час.

Збирай слова, які зачепили, у свої колекції. Повторення через 1, 3, 7, 30 і 90 днів повертають слово саме тоді, коли воно почне забуватись, — доки не стане твоїм.

Що є в SLOVO:
— Слово дня з тлумаченням, наголосом і прикладом
— Стрічка рідкісних слів, яку можна підлаштувати під себе
— Кросворд дня та ігри на наголос і значення
— «Як правильно?»: наголоси, кальки й суржик без нудних правил
— Колекції та повторення за розкладом
— Віджети на головному екрані
— Стрічка, ігри й колекції працюють без інтернету

Акаунт зберігає колекції, повторення й прогрес, тож нічого не загубиться при зміні телефона.

SLOVO безкоштовний.

Тримай слово.
```

### Contact details

- Email: support@slovoapp.org (the address the site and the app give for help).
- Website: https://slovoapp.org
- Privacy policy: https://slovoapp.org/uk/privacy

## Graphics

| File                              | Size      | Play field         |
| --------------------------------- | --------- | ------------------ |
| `google-play/icon-512.png`        | 512×512   | App icon           |
| `google-play/feature-graphic.png` | 1024×500  | Feature graphic    |
| `google-play/01-slova.png`        | 1080×1920 | Phone screenshot 1 |
| `google-play/02-slovo-dnya.png`   | 1080×1920 | Phone screenshot 2 |
| `google-play/03-krosvord.png`     | 1080×1920 | Phone screenshot 3 |
| `google-play/04-naholos.png`      | 1080×1920 | Phone screenshot 4 |
| `google-play/05-vidzhet.png`      | 1080×1920 | Phone screenshot 5 |
| `google-play/06-kolektsii.png`    | 1080×1920 | Phone screenshot 6 |

The scenes, order and captions are the App Store's: «Слова, яких ти ще не чув», «Одне рідкісне слово щодня», «Кросворд дня — щодня новий», «Де наголос? Перевір себе», «Слово на головному екрані», «Збирай свої колекції слів». Only the fifth differs: Android has no lock-screen widget. The feature graphic says «SLOVO» and «Слова, яких ти ще не чув». Frames are 9:16 because Play refuses screenshots longer than 2:1 (the App Store's are 1206×2622). Rebuild: `python3 -I docs/store/frames.py docs/store/google-play <spec.json>` (the spec format is in the script).

## App content forms

Each answer names its source. «Privacy» is the privacy policy, `editions/uk/legal/privacy.md`, live at https://slovoapp.org/uk/privacy.

### Privacy policy

https://slovoapp.org/uk/privacy (live, 200 on 25.12).

### Ads

**No, the app contains no ads.** Privacy, «Чого SLOVO не робить»: «Не використовує рекламних ідентифікаторів і не показує реклами»; `apps/mobile/package.json` has no ad SDK.

### Advertising ID

**No.** Privacy, «Коротко» and «Чого SLOVO не робить»; no ad or attribution SDK. Check after the first store build that the merged manifest has no `com.google.android.gms.permission.AD_ID`; if a library adds it, block it in `apps/mobile/app.config.ts` `blockedPermissions`.

### App access

**All functionality is available without special access.** The Account is optional (privacy, «Без Акаунта SLOVO»: «Акаунт SLOVO — необовʼязковий»); signing in only adds Sync. Anyone can make an Account with an email code or Google, so no test credentials are needed.

### Target audience and content

- Age groups: **13–15, 16–17, 18+.** Privacy, «Діти»: SLOVO does not ask for or know a reader's age. Leaving out under 13 keeps the app out of the Families policy, which PostHog and Sentry would have to meet.
- Appeals to children: **No.** The content is a dictionary of rare words.

### Content rating (IARC questionnaire)

Submitted 31.12.2026 from accounts@slovoapp.org. The form asks whether the app mentions a thing at all, not only whether it shows it, and a dictionary of rare words mentions much, so the answers are as exact as the Entries.

- Category: **Reference, News, or Educational**; an educational app: **Yes** (Google names dictionaries as an example).
- Violence, sexuality, alcohol, tobacco, drugs: **Yes, mentioned in text only**, never shown or encouraged («каменувати», «фалос», «оковита», «табака», «кокаїніст»).
- Crude humour or mild bad language: **Yes, mild and infrequent**, as on the App Store page.
- Discriminatory language: **Yes, infrequent.** A few Entries are slurs of peoples and faiths («татарва», «бусурман», «гяур»).
- Gambling: **No.** The form asks about playing for money or a gambling theme; the app has neither.
- Fear, sexual violence: **No.**
- Content that comes from a server: **Yes** (content Patches, ADR 0090).
- Users interact or exchange content: **No.** There is no chat, and Google does not count sharing through other apps.
- Shares the user's location, digital purchases (ADR 0233), a browser: **No.**

Rating given: **12+** in most countries, Parental guidance in Europe (PEGI), USK 6 in Germany, ESRB Everyone 10+ in the US. The owner accepted it (31.12): no appeal, and no Entry is retired for it. Fill the form again if the content changes in kind.

### Government apps, financial features, health, news

None. SLOVO is not a government, financial, health or news app.

### Data safety

Overview:

- Collects or shares any required user data types: **Yes.**
- All data encrypted in transit: **Yes.** Every request goes over HTTPS to slovoapp.org (Cloudflare), PostHog EU, Sentry EU and Expo.
- Users can ask for their data to be deleted: **Yes.** In the app: Налаштування → Акаунт SLOVO → Видалити Акаунт SLOVO (privacy, «Як видалити Акаунт SLOVO»). Web: https://slovoapp.org/uk/delete-account, from `editions/uk/legal/delete-account.md`, which goes live when spec #2834 reaches `main` (404 on 25.12).
- Shared data: **none.** Every processor (Railway, Neon, ZeptoMail, Cloudflare, Sentry, PostHog, Expo) is a service provider acting for SLOVO, which Play does not count as sharing (privacy, «Хто обробляє дані»). Google sign-in is the reader's own choice.

Collected data types:

| Play category → type                        | Collected | Optional | Purposes                              | Source in privacy                                                                                       |
| ------------------------------------------- | --------- | -------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Personal info → Email address               | Yes       | Yes      | App functionality, Account management | «Акаунт SLOVO і синхронізація»: email for sign-in and Sync; email codes through ZeptoMail               |
| Personal info → Name                        | Yes       | Yes      | App functionality                     | «Коротко»: the name, if the reader gives one, is synced                                                 |
| Personal info → User IDs                    | Yes       | Yes      | Account management                    | «Акаунт SLOVO і синхронізація»: the Google (or Apple) account number to know the reader again           |
| App activity → App interactions             | Yes       | Yes      | Analytics                             | «Анонімна статистика використання»: PostHog events, off under the «Анонімна статистика» switch          |
| App activity → In-app search history        | Yes       | Yes      | Analytics                             | «Слова, яких не знайшов пошук»: one-word searches that found nothing, under the same switch             |
| App activity → Other user-generated content | Yes       | Yes      | App functionality                     | «Повідомлення про помилку» (comment), «Посилання на колекцію» (collection name)                         |
| App activity → Other actions                | Yes       | Yes      | App functionality                     | «Акаунт SLOVO і синхронізація»: favourites, collections, «Знаю» / «Не знаю», Streak and XP, when synced |
| App info and performance → Crash logs       | Yes       | No       | Analytics                             | «Звіти про збої й швидкість»: Sentry crash reports with no personal data                                |
| App info and performance → Diagnostics      | Yes       | No       | Analytics                             | «Звіти про збої й швидкість»: launch sessions and launch time in Sentry                                 |
| Device or other IDs                         | Yes       | No       | App functionality, Analytics          | «Оновлення застосунку» (Expo's EAS-Client-ID), Sentry's session id, PostHog's random id                 |

Ephemeral processing: leave **No** for every type (the data is stored).

Not collected: location, financial info, health, messages, photos and videos, audio, files, calendar, contacts, web browsing (privacy, «Чого SLOVO не робить»; `apps/mobile/app.config.ts` asks only `INTERNET`, `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`, `VIBRATE` and `SCHEDULE_EXACT_ALARM`, and blocks `RECORD_AUDIO` and storage).

### Store settings

- App or game: **App.** Category: **Education** (the App Store's primary category). Tags: Education, Reference, Language learning if offered.
- Countries: **every country Play offers except Russia and Belarus**, the EU included (owner, 31.12, for both stores). Set for the closed test (Alpha) on 31.12. Production's list stays locked until the closed test ends: set the same countries there.
