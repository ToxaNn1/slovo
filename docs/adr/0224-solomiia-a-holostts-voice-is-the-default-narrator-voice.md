---
summary: Соломія, the HolosTTS preset voice `Speaker_43`, is the fifth Narrator Voice of the UA Edition and its default; the generator has two engines, HolosTTS on ONNX Runtime for Соломія and ukrainian-tts for the four first voices, each in a Python of its own in the Recordings image; a HolosTTS Recording is levelled to the loudness of Оксана's; the owner knows the preset voices come without their owners' consent and takes that risk; a backlog is recorded by the same job run from the owner's laptop with a larger batch (amends 0099, 0195).
---

# Соломія, a HolosTTS voice, is the default Narrator Voice

Owner decision of 2026-12-05. This ADR amends ADR 0099 (the engine that generates Recordings) and ADR 0195 (which voice is the default).

**Why.** The owner found the ukrainian-tts voices only passable and compared four engines by ear on long Words with one and two Stresses: ukrainian-tts v6, HolosTTS, Respeecher and ElevenLabs v4. He chose the HolosTTS preset voice `Speaker_43`. HolosTTS reads the phonemes `ipa-uk` makes of the Lemma with its combining acute, so the Word's Stress decides the stress it reads; it supports Ukrainian alone, so it never reads a Word that looks the same in Russian the Russian way, as ElevenLabs did. It is MIT-licensed, runs on a CPU and costs nothing per Recording.

## Decision

- **The voice.** The UA Edition declares a fifth Narrator Voice, Соломія (`solomiia`), and names her the default. Оксана, Тарас, Марта and Остап stay declared and keep their Recordings.
- **Two engines.** `generate.py` reads Соломія with HolosTTS on ONNX Runtime (`--engine holos`) and the four first voices with ukrainian-tts. ukrainian-tts is locked to Python 3.10 and ONNX Runtime has no wheels for it, so each engine has its own locked environment and its own model files checked by SHA256 in `recordings.Dockerfile`. The Recordings service sends each request to the engine of its voice, one engine after the other, each within half of a run's time limit.
- **Loudness.** HolosTTS reads about 10 dB quieter than ukrainian-tts. The generator levels each of its Recordings to the loudness of Оксана's (-16 dBFS RMS, peak under 0.95), so a change of voice in the app is no change of volume.
- **The Stress spot-check** covers both engines: for HolosTTS it compares the stressed syllable of the phonemes with the vowel the Word marks.
- **The job** is as ADR 0195 has it: every live Word in the default voice, the others for the Words in all voices. With a new default, every live Word misses a Recording, so the job records them all, 50 a run. `RECORDINGS_BATCH` sets the batch, and the owner records the backlog by running the job from his laptop (`docs/deploy.md`).
- **Consent.** The author of HolosTTS writes that its preset voices were taken without their owners' consent. The owner knows and takes the risk. A Recording is replaced by recording its Word again, so the voice can be swapped for a consented or licensed one in a day.

## Consequences

- A reader who never chose a voice hears Соломія once the app carries this Edition config; a reader who chose a voice, the onboarding's choice included, keeps it.
- New Words get a Recording in Соломія alone. Оксана reads a new Word only when the owner adds the other voices to it in the admin, as Тарас, Марта and Остап already do.
- The Starter Media of the next app build are Соломія's, once her Recordings are in the Media Store.
- The Recordings image grows by the HolosTTS environment and about 550 MB of model files; the engine itself holds under 1 GB while it reads.
