# @slovo/video

The landing's 2D videos, made with Remotion: `pnpm --filter @slovo/video dev` opens the studio, `render` renders. The look (Рупор, colours, fonts, sounds, safe zone) comes from `@slovo/studio-scenes`, which is frozen with the deprecated Studio (CLAUDE.md); sounds: `packages/studio-scenes/src/assets/sounds/SOUNDS.md`.

`src/snapshot.json` is a slice of the UA Edition's content snapshot (ADR 0090): the backend's `GET /v1/editions/uk/content/snapshot` answer with only the Words the videos name by id kept and every other kind emptied. `src/words.ts` parses it once with `ContentSnapshotSchema`; to refresh a Word, save the snapshot again and cut it the same way.

## Word posts

`WordPost` (`src/post/WordPost.tsx`) is not used: the owner rejected it on 2026-12-15, and posts are theme carousels made outside the repo. It is a 1080×1350 carousel with a red cover, cream word slides and a red end slide. Render one slide at a time with `--props` (`slide`: `cover`, `word` or `end`), and give every word slide the carousel's longest word as `fitTo` so the word keeps one size and place:

```sh
pnpm --filter @slovo/video exec remotion still src/index.ts WordPost out/2.png \
  --props='{"slide":"word","band":"Слово 1 / 3","fitTo":"пустослівʼя","entry":{"word":"нехлюй","stress":4,"pos":"іменник, чоловічий рід","meaning":"…","example":"«…»","author":"Всеволод Нестайко"}}'
```
