import { withoutStress, type LocalDate, type WordCardModel } from '@slovo/core';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '../primitives/Button';
import { Mascot } from '../primitives/Mascot';
import { useEdition } from '../providers/EditionProvider';
import { useMascotShown } from '../decor/MascotShown';
import type { TextSize } from '../providers/FontSizeProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import { typeStyle, wordHero, roleTextSize } from '../tokens';
import { AccentGround } from './AccentGround';
import { CategoryChip } from './CategoryChip';
import { KickerRow, ReviewKickerRows } from './KickerRow';
import { ReviewLabel } from './ReviewLabel';
import { RevealDetail } from './reveal';
import { WordHeadline } from './EntryCardHead';
import { WordOfTheDayBadge } from './WordOfTheDayBadge';

/** A Lemma's first letter, in capitals, without its Stress mark. */
export function firstLetter(lemma: string): string {
  return (Array.from(withoutStress(lemma))[0] ?? '').toLocaleUpperCase();
}

/**
 * The red shout card of the Word of the Day in the Feed (XActions a1–a2),
 * under the halftone raster with a giant cream «?» behind it, while
 * Self-check keeps the meaning: it shouts «Лови слово!» over the Lemma, part
 * of speech and Category, with the shouting Mascot and the «Розкрити»
 * button. Revealed, the Word of the Day is the tabbed card.
 */
export function WordHero({
  card,
  day,
  lemmaSize,
  onReveal,
  corner,
  review = false,
}: {
  card: WordCardModel;
  day: LocalDate;
  lemmaSize: TextSize;
  onReveal: () => void;
  /** The corner actions, set in one row beside the card's kicker (`KickerRow`). */
  corner: ReactNode | undefined;
  /** Whether the Word is due for Review: «ПОВТОРЕННЯ» stands in one row with the kicker. */
  review?: boolean;
}) {
  const tokens = useTokens();
  const key = useSchemeColors('light');
  const { strings, voice } = useEdition();
  const mascotShown = useMascotShown();
  return (
    <AccentGround
      id="word-hero"
      testID="word-hero"
      letter="?"
      letterRole="giantLetter"
      letterAt={wordHero.letter.closed}
      style={styles.hero}
    >
      {review ? (
        <ReviewKickerRows
          testID="word-review-row"
          corner={corner}
          tag={<WordOfTheDayBadge day={day} />}
        >
          <ReviewLabel />
        </ReviewKickerRows>
      ) : (
        <KickerRow testID="word-kicker-row" corner={corner}>
          <WordOfTheDayBadge day={day} />
        </KickerRow>
      )}
      <RevealDetail step={0}>
        <Text
          {...roleTextSize('heroShout')}
          testID="word-hero-shout"
          {...voice}
          style={[typeStyle('heroShout', tokens), styles.shout, { color: key.ink }]}
        >
          {strings.wordOfTheDay.shout}
        </Text>
      </RevealDetail>
      <WordHeadline card={card} lemmaSize={lemmaSize} concealed wordOfTheDay tabbed={false} />
      {card.categoryName !== undefined && (
        <CategoryChip testID="word-category" name={card.categoryName} />
      )}
      <View style={styles.spacer} />
      {/* Without the Mascot the button keeps its place at the right. */}
      <View style={[styles.closedFoot, !mascotShown && styles.footWithoutMascot]}>
        <Mascot state="shouts" onRed width={wordHero.mascot} />
        <Button
          variant="onAccent"
          testID="word-reveal"
          label={strings.wordOfTheDay.reveal}
          onPress={onReveal}
        />
      </View>
    </AccentGround>
  );
}

const styles = StyleSheet.create({
  hero: {
    flexGrow: 1,
    minHeight: wordHero.minHeight,
    borderRadius: wordHero.radius,
    padding: wordHero.padding,
    gap: wordHero.gap,
  },
  shout: { maxWidth: wordHero.shoutWidth },
  spacer: { flexGrow: 1 },
  closedFoot: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  footWithoutMascot: { justifyContent: 'flex-end' },
});
