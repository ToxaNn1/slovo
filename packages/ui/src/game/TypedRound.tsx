'use no memo';
// Split from the Game Round, whose modules the React Compiler skips.

import type { GivenAnswer, Round, RoundBlank, TextRange } from '@slovo/core';
import { useState } from 'react';
import { Keyboard } from 'react-native';

import { fill, useEdition } from '../providers/EditionProvider';
import { letterLabel } from './letter-label';
import { RoundCard, type RoundFace } from './RoundCard';
import { TypedAnswer } from './TypedAnswer';

/**
 * A Round of the typed form: its field stands under the card in place of the
 * options, with the Word's blanks and «Відкрити літеру» in a Round that shows
 * blanks.
 */
export function TypedRound({
  round,
  label,
  prompt,
  highlight,
  face,
  onAnswer,
  onOpenLetter,
}: {
  round: Extract<Round, { form: 'typed' }>;
  /** The label the card reads over the prompt. */
  label: string;
  prompt: string;
  /** The part of the prompt to mark, the Round's own unless its look moves it. */
  highlight: TextRange | undefined;
  /** The restyled look of the Round's card; the plain prompt if none. */
  face: RoundFace | undefined;
  onAnswer: (given: Extract<GivenAnswer, { form: 'typed' }>) => void;
  /** «Відкрити літеру» in a Round with blanks. */
  onOpenLetter: () => void;
}) {
  return (
    <>
      <RoundCard
        label={label}
        prompt={prompt}
        highlight={highlight}
        gap={round.gap}
        definition={round.definition}
        face={face}
      />
      <TypedRoundAnswer
        key={round.number}
        blanks={round.blanks}
        judged={round.answer === undefined ? undefined : round.answer.right ? 'right' : 'wrong'}
        onAnswer={(text) => {
          onAnswer({ form: 'typed', text });
        }}
        onOpenLetter={onOpenLetter}
      />
    </>
  );
}

/**
 * A typed Round's answer under its card: the Word's blanks, if the Round
 * shows them, with «Відкрити літеру», and the field, which keeps what the
 * reader typed until the Round is answered. VoiceOver reads each blank by its
 * place among the letters. The keyboard goes as the answer is given, so the
 * sheet shows whole.
 */
function TypedRoundAnswer({
  blanks,
  judged,
  onAnswer,
  onOpenLetter,
}: {
  /** The Word's blanks, as the Core opens them; none in a Round that shows none. */
  blanks: readonly RoundBlank[] | undefined;
  /** How the answer was judged, once it is given: the field and its buttons take nothing more. */
  judged: 'right' | 'wrong' | undefined;
  onAnswer: (text: string) => void;
  onOpenLetter: () => void;
}) {
  const { strings } = useEdition();
  const { letters, openLetter, round } = strings.game;
  const [text, setText] = useState('');
  return (
    <TypedAnswer
      value={text}
      onChangeText={setText}
      onSubmit={() => {
        Keyboard.dismiss();
        onAnswer(text);
      }}
      blanks={blanks}
      judged={judged}
      onOpenLetter={blanks === undefined ? undefined : onOpenLetter}
      texts={{
        label: round.typed.label,
        submit: round.typed.submit,
        openLetter,
        blankLabel: (place, letter) =>
          letter === undefined
            ? fill(letters.empty, { place: letters.ordinals[place] ?? String(place + 1) })
            : letterLabel(letters, letter, place),
      }}
      testID="game-typed"
    />
  );
}
