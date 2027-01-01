# Feed Music of the UA Edition

The pieces the reader may have play quietly in the Feed (CONTEXT.md, Feed Music). Every reader downloads them with the app, 8.6 MB in all, so a piece is at most 2 MB (the Edition check refuses a heavier one): AAC in `.m4a`, about 64 kbit/s, 2 to 3 minutes. It plays round and round, so its first second fades in and its last two fade out. Level it to -20 LUFS.

To add one: the file here, its id, title and author in `tokens.json` under `feedMusic.pieces`, its name in `strings.json` under `settings.feedMusic.names`, its id in `apps/mobile/jest.feed-music.cjs`, and its source in the table. The screen names one source and one licence for all the pieces (`feedMusic.source`, `feedMusic.licence`, `settings.feedMusic.licenceNote`), so a piece from elsewhere needs that changed first.

All are by Kevin MacLeod (incompetech.com), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): the app must show the title, the author, the source, the licence and that the music was changed. Each was levelled, faded in and out and, but for `liutnia.m4a`, cut to its first 170 seconds.

| File          | Name in the app | Title                | Source                                                                                    |
| ------------- | --------------- | -------------------- | ----------------------------------------------------------------------------------------- |
| `tysha.m4a`   | Серед тиші      | Heart of Nowhere     | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Heart%20of%20Nowhere.mp3       |
| `kazkar.m4a`  | Казкар          | Teller of the Tales  | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Teller%20of%20the%20Tales.mp3  |
| `liutnia.m4a` | Лютня           | Suonatore di Liuto   | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Suonatore%20di%20Liuto.mp3     |
| `hory.m4a`    | Гори            | Skye Cuillin         | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Skye%20Cuillin.mp3             |
| `verba.m4a`   | Верба і світло  | Willow and the Light | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Willow%20and%20the%20Light.mp3 |
| `vytoky.m4a`  | Витоки          | For Originz          | https://incompetech.com/music/royalty-free/mp3-royaltyfree/For%20Originz.mp3              |
