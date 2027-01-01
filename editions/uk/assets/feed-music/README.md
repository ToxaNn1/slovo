# Feed Music of the UA Edition

The pieces the reader may have play quietly in the Feed (CONTEXT.md, Feed Music). Every reader downloads them with the app, so a piece is at most 2 MB (the Edition check refuses a heavier one): AAC in `.m4a`, about 96 kbit/s, 2 to 3 minutes, no voice. It plays round and round, so its first second fades in and its last two fade out. Level it to -20 LUFS.

To add one: the file here, its id and author in `tokens.json` under `feedMusic`, its name in `strings.json` under `settings.feedMusic.names`, its id in `apps/mobile/jest.feed-music.cjs`, and its licence and source in the table.

| File        | Name in the app | Author | Licence and source                                              |
| ----------- | --------------- | ------ | --------------------------------------------------------------- |
| `proba.m4a` | Пробна мелодія  | SLOVO  | Our own, synthesised for the tests only. Replace before release |
