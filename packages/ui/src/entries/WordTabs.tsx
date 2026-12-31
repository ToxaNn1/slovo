import { withoutStress, type WordCardModel } from '@slovo/core';
import { StyleSheet, View } from 'react-native';

import { WholeLinesText } from '../primitives/WholeLines';
import { useEdition } from '../providers/EditionProvider';
import { useWordTextSizes } from '../providers/FontSizeProvider';
import { useTokens } from '../providers/TokensProvider';
import { exampleMark, space, typeStyle, roleTextSize } from '../tokens';
import { useCalmLook } from './calm-look';
import { capitalised } from './capitalised';
import { NumberedDefinitions } from './NumberedDefinitions';
import { CardTabs } from './CardTabs';
import { LinkChips } from './LinkChips';
import { ExampleMark } from './ExampleMark';
import {
  DetailSection,
  ExampleText,
  OftenSaid,
  SynonymRowLine,
  WordDefinition,
  WordHistory,
  WordIllustration,
} from './WordCard';
import { useWordChips } from './word-chips';
import { wordTabsOf, type WordTab } from './word-tabs';

/**
 * The Word card's tabs under its Lemma: «Суть», «Приклад»,
 * «Звʼязки» and «Історія», without the empty ones, «Суть» selected first, in
 * the Entry card's tabs (`CardTabs`), and while `sourceTab` is on «Джерело»
 * last.
 */
export function WordTabs({
  card,
  onOpenCorrection,
  onOpenWord,
  onOpenSynonymRow,
  onHistoryShown,
  sources,
  disabled = false,
}: {
  card: WordCardModel;
  onOpenCorrection: ((correctionId: string) => void) | undefined;
  onOpenWord: ((wordId: string) => void) | undefined;
  onOpenSynonymRow: ((synonymRowId: string) => void) | undefined;
  onHistoryShown: (() => void) | undefined;
  /** The names of the Word's sources for the «Джерело» tab, only while `sourceTab` is on. */
  sources: readonly string[] | undefined;
  /** Self-check conceals the card: the tabs are there but disabled until the reveal. */
  disabled?: boolean;
}) {
  const { strings } = useEdition();
  return (
    <CardTabs
      testID="word"
      tabs={wordTabsOf(card)}
      nameOf={({ key }) => strings.wordCard.tabs[key]}
      sources={sources}
      disabled={disabled}
    >
      {(tab) => (
        <TabContent
          tab={tab}
          card={card}
          onOpenCorrection={onOpenCorrection}
          onOpenWord={onOpenWord}
          onOpenSynonymRow={onOpenSynonymRow}
          onHistoryShown={onHistoryShown}
        />
      )}
    </CardTabs>
  );
}

/** What the selected tab shows. */
function TabContent({
  tab,
  card,
  onOpenCorrection,
  onOpenWord,
  onOpenSynonymRow,
  onHistoryShown,
}: {
  tab: WordTab;
  card: WordCardModel;
  onOpenCorrection: ((correctionId: string) => void) | undefined;
  onOpenWord: ((wordId: string) => void) | undefined;
  onOpenSynonymRow: ((synonymRowId: string) => void) | undefined;
  onHistoryShown: (() => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings: editionStrings, voice } = useEdition();
  const strings = editionStrings.wordCard;
  const sizes = useWordTextSizes();
  const chips = useWordChips();
  const calm = useCalmLook();
  const body = [typeStyle('sectionText', tokens), { color: colors.ink }];
  switch (tab.key) {
    case 'essence':
      return (
        <>
          <WordIllustration card={card} />
          <WordDefinition card={card} numbered={tab.meanings.length > 0} />
          {tab.meanings.length === 0 ? null : (
            <View testID="word-meanings" style={styles.paragraphs}>
              <NumberedDefinitions definitions={tab.meanings} style={body} />
            </View>
          )}
          {card.synonymRow === undefined ? null : (
            <SynonymRowLine synonymRow={card.synonymRow} onOpen={onOpenSynonymRow} />
          )}
          <OftenSaid card={card} onOpenCorrection={onOpenCorrection} />
          {tab.history === undefined ? null : (
            <WordHistory history={tab.history} onShown={onHistoryShown} />
          )}
        </>
      );
    case 'example': {
      const [first, ...rest] = tab.examples;
      return (
        <>
          <View style={styles.quote}>
            <ExampleMark testID="word-example-mark" edge="open" />
            {/* The first Example is the tab's large quote, closed by a mark like the one over it (owner 14.11). */}
            <ExampleText
              testID="word-example"
              example={first}
              size={sizes.definition}
              quoted={false}
            />
            <ExampleMark testID="word-example-close-mark" edge="close" />
          </View>
          {rest.map((example, index) => (
            <ExampleText key={index} example={example} size={sizes.example} quoted={false} />
          ))}
        </>
      );
    }
    case 'links':
      return (
        <>
          {[
            {
              key: 'synonyms',
              // A Synonym opens its Word when SLOVO has it, or as a Word Chip turns the card.
              words: tab.synonyms.map(({ text, wordId }) => ({
                text,
                chip:
                  chips !== undefined && (wordId !== undefined || chips.ownWords)
                    ? { chip: { kind: 'synonym' as const, text, wordId }, chips }
                    : undefined,
                onPress:
                  wordId === undefined || onOpenWord === undefined
                    ? undefined
                    : () => {
                        onOpenWord(wordId);
                      },
              })),
              ...strings.linkLabels.synonyms,
            },
            {
              key: 'antonyms',
              words: tab.antonyms.map((text) => ({ text })),
              ...strings.linkLabels.antonyms,
            },
          ]
            .filter(({ words }) => words.length > 0)
            .map(({ key, words, one, many }) => (
              <View key={key} testID={`word-${key}`} style={styles.links}>
                <WholeLinesText
                  {...roleTextSize('linksLabel')}
                  style={[typeStyle('linksLabel', tokens), { color: colors.muted }]}
                  {...voice}
                >
                  {words.length === 1 ? one : many}
                </WholeLinesText>
                <LinkChips
                  testID={`word-${key}`}
                  words={words}
                  asWritten
                  line={calm && chips !== undefined}
                />
              </View>
            ))}
        </>
      );
    case 'history':
      return (
        <>
          <DetailSection testID="word-etymology" title={strings.etymology}>
            {/* A paragraph per group of the dictionary's etymology, apart, so it reads as steps. */}
            <View style={styles.paragraphs}>
              {tab.etymology.map((paragraph, index) => (
                <WholeLinesText
                  {...roleTextSize('sectionText')}
                  key={index}
                  accessibilityLabel={withoutStress(paragraph)}
                  {...voice}
                  style={body}
                >
                  {capitalised(paragraph, voice.accessibilityLanguage)}
                </WholeLinesText>
              ))}
            </View>
          </DetailSection>
        </>
      );
  }
}

const styles = StyleSheet.create({
  quote: { gap: exampleMark.gap },
  paragraphs: { gap: space[2] },
  links: { gap: space[2] },
});
