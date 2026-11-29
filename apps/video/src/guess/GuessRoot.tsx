import { Composition } from 'remotion';

import '../look';
import { Guess, guessEpisodes, guessLength } from './Guess';

/** «Вгадай значення»: one Composition per episode: Guess, Guess2. */
export function GuessCompositions() {
  return (
    <>
      {guessEpisodes.map((_, episode) => (
        <Composition
          key={episode}
          id={episode === 0 ? 'Guess' : `Guess${episode + 1}`}
          component={Guess}
          defaultProps={{ episode }}
          durationInFrames={guessLength}
          fps={30}
          width={1080}
          height={1920}
        />
      ))}
    </>
  );
}
