'use no memo';
// Split from the Game Round, whose modules the React Compiler skips.

import type { GivenAnswer, Round } from '@slovo/core';

import { StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { roleTextSize, typeStyle, vowelButtonsLayout } from '../tokens';
import { letterLabel } from './letter-label';
import { useRoundLook } from './round-look';
import { RoundAsk, RoundCard, RoundKicker } from './RoundCard';
import { VowelButtons } from './VowelButtons';

/**
 * A Round of the vowel form: its Word stands in the card with each vowel a
 * button, which VoiceOver reads by its place among the letters. The
 * Edition's hint stands under the card, e.g. «Торкнись голосної, на яку
 * падає наголос». On the ground (board «slogo game last») the mode and the
 * Round, «НАГОЛОС · 1/10», and the label in ink, «Де наголос?», head the
 * Word beside the Mascot, and the Word with its hint stands in the middle of
 * the room under them.
 */
export function VowelRound({
  round,
  label,
  prompt,
  onAnswer,
}: {
  round: Extract<Round, { form: 'vowel' }>;
  /** The label VoiceOver reads before the vowel buttons. */
  label: string;
  prompt: string;
  onAnswer: (given: Extract<GivenAnswer, { form: 'vowel' }>) => void;
}) {
  const { strings, voice } = useEdition();
  const tokens = useTokens();
  const { inkHeaded, kicker } = useRoundLook();
  const hint = (
    <Text
      testID="game-stress-hint"
      {...roleTextSize(inkHeaded ? 'roundHint' : 'roundExplanation')}
      {...voice}
      style={[
        typeStyle(inkHeaded ? 'roundHint' : 'roundExplanation', tokens),
        inkHeaded && styles.hint,
        { color: tokens.colors.muted },
      ]}
    >
      {strings.game.round.stressHint}
    </Text>
  );
  const buttons = (
    <VowelButtons
      key={round.number}
      text={round.prompt}
      vowels={round.vowels}
      answer={round.answer?.form === 'vowel' ? round.answer : undefined}
      onAnswer={(position) => {
        onAnswer({ form: 'vowel', position });
      }}
      texts={{
        vowelLabel: (letter, place) => letterLabel(strings.game.letters, letter, place),
        correct: strings.game.round.correct,
        chosen: strings.game.round.chosen,
      }}
      testID="game-vowels"
    />
  );
  if (!inkHeaded)
    return (
      <>
        <RoundCard label={label} prompt={prompt} highlight={undefined} gap={undefined}>
          {buttons}
        </RoundCard>
        {hint}
      </>
    );
  // On the ground the board sets the Word and its hint together in the middle of the room.
  return (
    <RoundCard
      label={label}
      prompt={prompt}
      highlight={undefined}
      gap={undefined}
      head={
        <View>
          {kicker !== undefined && <RoundKicker kicker={kicker} />}
          <RoundAsk ask={label} heading />
        </View>
      }
    >
      <View style={styles.word}>
        {buttons}
        {hint}
      </View>
    </RoundCard>
  );
}

const styles = StyleSheet.create({
  hint: { textAlign: 'center' },
  word: { gap: vowelButtonsLayout.hintGap },
});
