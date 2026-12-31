import type { OwnWord } from '@slovo/core';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, type HostInstance } from 'react-native';

import { EntryKicker } from '../entries/EntryKicker';
import { useScrimHole } from '../primitives/FeedPageGround';
import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { OwnWordTitle, useOwnWordFrame } from '../saved/OwnWordFrame';
import { entryCardFrame, roleTextSize, space, typeStyle } from '../tokens';

/**
 * An Own Word in the Feed, in the frame of an Entry's card (mock-up 10.2 Б): the kicker that says whose it is, the word, its
 * part of speech and the meaning, cut where the page ends. The card fills its
 * page, and a tap anywhere on it opens the word's screen, the same card with all of the
 * meaning, the marks and what the reader can do with it. Over a Feed Background
 * the scrim opens under its meaning, as under an Entry's.
 */
export function OwnWordFeedCard({ word, onOpen }: { word: OwnWord; onOpen: () => void }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const frame = useOwnWordFrame();
  const { strings, voice } = useEdition();
  const { one, partsOfSpeech } = strings.ownWords;
  const card = useRef<HostInstance>(null);
  const [height, setHeight] = useState<number>();
  const [textEnd, setTextEnd] = useState<number>();
  const holeOwner = useId();
  const tellHole = useScrimHole();
  useLayoutEffect(() => {
    tellHole?.(
      holeOwner,
      card.current,
      height === undefined || textEnd === undefined
        ? undefined
        : { from: textEnd, to: height + FOOT },
    );
  }, [tellHole, holeOwner, height, textEnd]);
  useEffect(() => () => tellHole?.(holeOwner, null, undefined), [tellHole, holeOwner]);
  return (
    <Pressable
      ref={card}
      testID="feed-own-word"
      accessibilityRole="button"
      accessibilityLabel={[one, word.text, partsOfSpeech[word.partOfSpeech], word.meaning].join(
        ', ',
      )}
      {...voice}
      onPress={onOpen}
      onLayout={({ nativeEvent }) => {
        setHeight(nativeEvent.layout.height);
      }}
      style={({ pressed }) => frame(pressed)}
    >
      <EntryKicker testID="feed-own-word-kicker" label={one} />
      <OwnWordTitle word={word} testID="feed-own-word" />
      <Text
        testID="feed-own-word-meaning"
        {...roleTextSize('definition')}
        numberOfLines={MEANING_LINES}
        onLayout={({ nativeEvent: { layout } }) => {
          setTextEnd(layout.y + layout.height);
        }}
        style={[typeStyle('definition', tokens), styles.meaning, { color: colors.ink }]}
      >
        {word.meaning}
      </Text>
    </Pressable>
  );
}

/** The room the Feed's page leaves under the card, empty over a photo, which has no shadow in it. */
const FOOT = entryCardFrame.shadow + space[6];

/** The most lines of the meaning, so the longest word and meaning stay inside the card on an iPhone SE. */
const MEANING_LINES = 7;

const styles = StyleSheet.create({ meaning: { flexShrink: 1 } });
