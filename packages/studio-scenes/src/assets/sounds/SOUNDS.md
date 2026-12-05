# The videos' sounds

One sound set for every SLOVO video: the Studio's and the landing's (`apps/video`)
play these files through `SFX` and `SOUNDS` of `@slovo/studio-scenes`. Every `.wav`
here is synthesised by `make.py`: Python's
standard library only, seeded, so a run writes the same files again.

```sh
python3 -I packages/studio-scenes/src/assets/sounds/make.py
```

These synthesised files use no sample, recording or third-party sound. Each is
our own work, made by this script, and free to use as part of the SLOVO videos
(dedicated to the public domain, CC0). The studio's recorded story effects
(below) are third-party recordings, every one under CC0 1.0. The app's sounds in `editions/uk/assets/sounds` are
not used here. The fonts come from the Edition's assets
(`src/edition/fonts.tsx`).

`apps/video/src/sound.tsx` places them in the landing videos: `Sfx` for an effect on a
frame, `Knock` for a tile landing, `Horn` for Рупор's shout, `Bed` for the bed
under a whole video, `Voice` for a recorded word (none yet, see below). The
end card brings its own sounds (`EndCardSound` in `apps/video/src/EndCard.tsx`).

## The calm minor set

Since 30.11 `pad`, `chime`, `horn` and `miss` are the owner's calm pick: D minor
(pad D F A, chime D5 then F5, horn the D minor triad, miss A3 against B♭3), softer attacks,
darker partials and peaks 6 dB under the other sounds (`CALM` in `make.py`).

## The mix

The levels live in `levels` in `src/sound.tsx`:

| What     | Level                           | Note                                                                                         |
| -------- | ------------------------------- | -------------------------------------------------------------------------------------------- |
| pad      | 0.5                             | fades in over 0.5 s and out over the last second                                             |
| beat     | 0.65                            | comes in at full level, so its first downbeat lands under the shout; fades out only          |
| horn     | 0.4                             | the same in every video (`Horn`); `hornLength` is its 27 frames                              |
| end card | swish 0.45, chime 0.55, pop 0.5 | the swish 2 frames before the card, the chime on «Тримай слово.», the pop on the store badge |

The videos are heard mostly on phone speakers, which play next to nothing
under 300 Hz. So the kick has a 2–4 kHz click, the bass an octave doubled and
saturated, the hats are loud, the knocks and the stamp carry a 1–5 kHz layer,
and the pad has a soft upper voice at 440–1200 Hz.

The final loudness, −14 LUFS and −1 dBTP, is a separate ffmpeg `loudnorm`
pass over the rendered video, not done in Remotion.

| File                          | Source                                                                                               | Licence       | Used for                                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------- |
| `pop.wav`                     | synthesised: sine blip bending up + click                                                            | CC0, own work | a letter appearing (Promo act 1); a caption or a speech bubble popping in; the store badge on the end card |
| `knock-1.wav` … `knock-3.wav` | synthesised: band-passed noise, a 1–5 kHz clack, a sine ring and thump, three pitches                | CC0, own work | a letter tile landing                                                                                      |
| `crack.wav`                   | synthesised: noise snap + random crackles                                                            | CC0, own work | cracks over the tiles (Promo act 2)                                                                        |
| `rubble.wav`                  | synthesised: 26 low knocks scattered over 1.2 s                                                      | CC0, own work | the letters falling into a heap                                                                            |
| `whoosh.wav`, `swish.wav`     | synthesised: noise with a sweeping filter                                                            | CC0, own work | the red sweep, Рупор bursting in, phones and cards sliding in                                              |
| `horn.wav`                    | synthesised: detuned saws, band-passed and softly clipped                                            | CC0, own work | Рупор's shout through the megaphone                                                                        |
| `chime.wav`                   | synthesised: two bell strikes from inharmonic partials                                               | CC0, own work | «Тримай слово.» landing on the end card                                                                    |
| `deflate.wav`                 | synthesised: square wave sliding down + air hiss                                                     | CC0, own work | the boss going down (episode «бундючний»)                                                                  |
| `miss.wav`                    | synthesised: two muffled Karplus-Strong plucks a semitone apart                                      | CC0, own work | a wrong Stress guess («Де наголос?»); quietly, the line stuck at «як його…» («бундючний»)                  |
| `chord.wav`                   | synthesised: open D arpeggio (D A D E A, no third) of Karplus-Strong plucks                          | CC0, own work | the right Stress («Де наголос?»)                                                                           |
| `pluck.wav`                   | synthesised: one Karplus-Strong pluck, D5                                                            | CC0, own work | the Stress mark landing on its vowel («Табло», «бундючний»)                                                |
| `inflate.wav`                 | synthesised: triangle and saw creeping up 200→400 Hz, rubber creaks                                  | CC0, own work | the boss swelling (episode «бундючний»)                                                                    |
| `flap.wav`                    | synthesised: two short noise ticks                                                                   | CC0, own work | a split-flap cell flipping («Табло»); quiet ticks under a line typing in                                   |
| `stamp.wav`                   | synthesised: sine thud, a 350 Hz body, paper slap and a 1–5 kHz smack                                | CC0, own work | the «СЛОВО ДНЯ» stamp («Табло»)                                                                            |
| `pad.wav`                     | synthesised: D minor 9 chord of detuned saws, low-passed, breathing, with a soft D and A voice above | CC0, own work | the bed under every video                                                                                  |
| `beat.wav`                    | synthesised: kick with a click, snap, hats and a two-octave bass, one bar at 120 BPM, loops          | CC0, own work | the rhythm from Рупор's shout on                                                                           |

## The owner's beat

`beat.wav` holds the place of the owner's beat. To use the real track, put it
here and point the `beat` import of `src/edition/sounds.ts` at it; every video
takes it from the shout on, at full level from its first beat and faded out
by `Bed`. A full-length track
that should play from the first frame goes in place of `pad.wav` the same way.

## The voice

Nothing is recorded yet: Рупор's shout is the horn alone. `Voice` in
`apps/video/src/sound.tsx` is the slot for the word spoken aloud. Put a recording in
`apps/video/voice/<lemma>.wav`, add it to the table above with its source and
licence, import it in the video and place `<Voice src={…} at={…} />` right
after the shout (about `hornLength` frames after `Horn`), under the tiles
landing. Without `src` it plays nothing.

## The studio's story effects

Since 01.12 the studio (the `*.mp3` here) also
carries 40 real recordings for what happens in a story: animals, water,
weather, steps, doors, people, things. A Scenario and a free-style module name
them by id like our own sounds: `STUDIO_SOUNDS` in `packages/contracts/src/studio-freestyle.ts`
holds each id with its meaning, and the free-style prompt lists them from there.
The landing videos do not use them.

Every one comes from [Freesound](https://freesound.org) and is under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain
dedication), checked on its own page on 01.12.2026; no attribution is owed, the
authors are named here anyway. The file is the sound's Freesound preview
(128 kbps MP3) made mono at 44.1 kHz, cut to its sound (silence under −45 dB
off both ends), at most 2.8 s (a longer take keeps its loudest 2.8 s or its
start, with a fade), brought to −18 LUFS or a −1.5 dB peak, whichever is lower,
and saved as 96 kbps MP3: about 1 MB for the 40.

Kenney's site refused the container (403), so nothing comes from it; Freesound's
CC0 filter covered every sound the owner listed. A new effect follows the same
path: CC0 only, its row here, its id and meaning in `STUDIO_SOUNDS` and its file in `sounds.ts`.

| File              | Source                                                                                      | Author           | Licence |
| ----------------- | ------------------------------------------------------------------------------------------- | ---------------- | ------- |
| `goose.mp3`       | [«Goose Honks - Multiple»](https://freesound.org/people/el_boss/sounds/740196/)             | el_boss          | CC0 1.0 |
| `duck.mp3`        | [«single quack from a duck»](https://freesound.org/people/Mikes-MultiMedia/sounds/418509/)  | Mikes-MultiMedia | CC0 1.0 |
| `hen.mp3`         | [«Chicken»](https://freesound.org/people/D4XX/sounds/607245/)                               | D4XX             | CC0 1.0 |
| `rooster.mp3`     | [«Rooster Crow 1»](https://freesound.org/people/BenjaminNelan/sounds/435508/)               | BenjaminNelan    | CC0 1.0 |
| `dog.mp3`         | [«FX_Dog Barking.wav»](https://freesound.org/people/davidmenke/sounds/231762/)              | davidmenke       | CC0 1.0 |
| `cat.mp3`         | [«cat meow»](https://freesound.org/people/tuberatanka/sounds/110011/)                       | tuberatanka      | CC0 1.0 |
| `cow.mp3`         | [«z-moo01.wav»](https://freesound.org/people/Zozzy/sounds/59245/)                           | Zozzy            | CC0 1.0 |
| `sheep.mp3`       | [«sheep 2.mp3»](https://freesound.org/people/esperar/sounds/171151/)                        | esperar          | CC0 1.0 |
| `horse.mp3`       | [«horse neigh shortened.wav»](https://freesound.org/people/shadoWisp/sounds/269571/)        | shadoWisp        | CC0 1.0 |
| `frog.mp3`        | [«Frog.ogg»](https://freesound.org/people/egomassive/sounds/536759/)                        | egomassive       | CC0 1.0 |
| `birds.mp3`       | [«Happy Bird Singing»](https://freesound.org/people/se2001/sounds/511094/)                  | se2001           | CC0 1.0 |
| `crow.mp3`        | [«Caw.ogg»](https://freesound.org/people/egomassive/sounds/536732/)                         | egomassive       | CC0 1.0 |
| `splash.mp3`      | [«Big Water Splash»](https://freesound.org/people/qubodup/sounds/442773/)                   | qubodup          | CC0 1.0 |
| `drip.mp3`        | [«water drop 1.aif»](https://freesound.org/people/beskhu/sounds/273870/)                    | beskhu           | CC0 1.0 |
| `bubbles.mp3`     | [«Bubbles.wav»](https://freesound.org/people/erkanozan/sounds/51745/)                       | erkanozan        | CC0 1.0 |
| `rain.mp3`        | [«rain1.wav»](https://freesound.org/people/inframatico/sounds/530975/)                      | inframatico      | CC0 1.0 |
| `thunder.mp3`     | [«thunder3.ogg»](https://freesound.org/people/Josh74000MC/sounds/475094/)                   | Josh74000MC      | CC0 1.0 |
| `wind.mp3`        | [«wind_gust_short_sqeeeek.wav»](https://freesound.org/people/sqeeeek/sounds/381853/)        | sqeeeek          | CC0 1.0 |
| `fire.mp3`        | [«Fire Crackling»](https://freesound.org/people/AntumDeluge/sounds/188038/)                 | AntumDeluge      | CC0 1.0 |
| `steps-grass.mp3` | [«walk grass night 1»](https://freesound.org/people/FOSSarts/sounds/740145/)                | FOSSarts         | CC0 1.0 |
| `steps-wood.mp3`  | [«Indoor Footsteps.wav»](https://freesound.org/people/WakuWakuWakuWaku/sounds/366111/)      | WakuWakuWakuWaku | CC0 1.0 |
| `door-knock.mp3`  | [«Knocking on Wood Door (1)»](https://freesound.org/people/Flem0527/sounds/629987/)         | Flem0527         | CC0 1.0 |
| `door.mp3`        | [«dorm door opening.wav»](https://freesound.org/people/pagancow/sounds/15419/)              | pagancow         | CC0 1.0 |
| `creak.mp3`       | [«Wooden Creak»](https://freesound.org/people/Mafon2/sounds/377552/)                        | Mafon2           | CC0 1.0 |
| `page.mp3`        | [«Page Turn»](https://freesound.org/people/davidbain/sounds/136778/)                        | davidbain        | CC0 1.0 |
| `paper.mp3`       | [«Crumpling Paper»](https://freesound.org/people/aldenroth2/sounds/272015/)                 | aldenroth2       | CC0 1.0 |
| `cloth.mp3`       | [«Clothes Rustling 1»](https://freesound.org/people/WasabiWielder/sounds/334219/)           | WasabiWielder    | CC0 1.0 |
| `crowd.mp3`       | [«Murmur.wav»](https://freesound.org/people/stewadosan/sounds/466767/)                      | stewadosan       | CC0 1.0 |
| `laugh.mp3`       | [«Woman laugh»](https://freesound.org/people/Kalibrk/sounds/433921/)                        | Kalibrk          | CC0 1.0 |
| `gasp.mp3`        | [«Gasp.»](https://freesound.org/people/bacruz666/sounds/341908/)                            | bacruz666        | CC0 1.0 |
| `kiss.mp3`        | [«Cartoon Smooch»](https://freesound.org/people/Breviceps/sounds/444493/)                   | Breviceps        | CC0 1.0 |
| `applause.mp3`    | [«Applause 1.WAV»](https://freesound.org/people/Sandermotions/sounds/277022/)               | Sandermotions    | CC0 1.0 |
| `cheer.mp3`       | [«Cheer 2.wav»](https://freesound.org/people/jayfrosting/sounds/333404/)                    | jayfrosting      | CC0 1.0 |
| `bell.mp3`        | [«Ringing bell - happy.wav»](https://freesound.org/people/domrodrig/sounds/116779/)         | domrodrig        | CC0 1.0 |
| `glass-clink.mp3` | [«clinking glass.aiff»](https://freesound.org/people/TheWah/sounds/104815/)                 | TheWah           | CC0 1.0 |
| `glass-break.mp3` | [«Glass Break»](https://freesound.org/people/avrahamy/sounds/141563/)                       | avrahamy         | CC0 1.0 |
| `car.mp3`         | [«Car passing by.wav»](https://freesound.org/people/hinzebeat/sounds/171447/)               | hinzebeat        | CC0 1.0 |
| `phone.mp3`       | [«Phone Ringing Sound.wav»](https://freesound.org/people/fspera/sounds/528111/)             | fspera           | CC0 1.0 |
| `clock.mp3`       | [«Ticking Clock»](https://freesound.org/people/AntumDeluge/sounds/188033/)                  | AntumDeluge      | CC0 1.0 |
| `heartbeat.mp3`   | [«Four Heartbeats HQ_BeatSmith.wav»](https://freesound.org/people/Lunardrive/sounds/22416/) | Lunardrive       | CC0 1.0 |
