import type { ReactNode } from 'react';
import { withoutStress, type IdiomCardModel } from '@slovo/core';
import { StyleSheet, View } from 'react-native';

import { WholeLinesText } from '../primitives/WholeLines';
import { EntryKicker } from './EntryKicker';
import { KickerRow } from './KickerRow';
import { fill, useEdition } from '../providers/EditionProvider';
import { useWordTextSizes, type TextSize } from '../providers/FontSizeProvider';
import { Wedge } from '../primitives/Wedge';
import {
  entryCardFrame,
  exampleMark,
  roleAt,
  titleSize,
  space,
  typeRoles,
  typeStyle,
  wedges,
  roleTextSize,
} from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { usePageTurnActions } from '../primitives/VerticalPager';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { capitalised } from './capitalised';
import { SourceLine } from './SourceLine';
import { NumberedDefinitions } from './NumberedDefinitions';
import { CardTabs } from './CardTabs';
import { ExampleMark } from './ExampleMark';
import { useFlyingText } from './reveal';
import { ExampleText } from './WordCard';
import { idiomTabsOf, type IdiomTab } from './word-tabs';
import { useCardFeatures } from './card-features';

/**
 * The Idiom card's blocks inside the Entry card's frame, under its head
 * (`EntryCardHead`: the kicker of its Idiom Type, «ФРАЗЕОЛОГІЗМ» or «ТОПОНІМ»,
 * over the expression and the red bar, board XEntry2 e7): the primary Definition and the others, the Examples,
 * «Походження» and, when the Idiom has sources, a line naming them. It draws
 * only the sections the Core put in the card. VoiceOver reads its
 * Definition after the head. Under Self-check it keeps only the head; the Entry card draws the button that reveals the
 * rest under them. The rest sits in the tabs «Суть», «Звідки» and «Приклад».
 */
export function IdiomCardBody({
  card,
  concealed,
}: {
  card: IdiomCardModel;
  /** Self-check: nothing under the head. */
  concealed: boolean;
}) {
  const { sourceTab } = useCardFeatures();
  const strings = useEdition().strings.idiomCard;

  return (
    <>
      <CardTabs
        testID="idiom"
        tabs={idiomTabsOf(card)}
        nameOf={({ key }) => strings.tabs[key]}
        sources={sourceTab ? card.sourceNames : undefined}
        disabled={concealed}
      >
        {(tab) => <IdiomTabContent tab={tab} sourceTab={sourceTab} />}
      </CardTabs>
    </>
  );
}

/** What the selected tab of an Idiom card shows. */
function IdiomTabContent({ tab, sourceTab }: { tab: IdiomTab; sourceTab: boolean }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const sizes = useWordTextSizes();
  const { voice, strings: editionStrings } = useEdition();
  // In the Feed, VoiceOver turns to the next or previous card from the Definition too.
  const turnActions = usePageTurnActions();
  const body = [typeStyle('sectionText', tokens), { color: colors.ink }];
  switch (tab.key) {
    case 'essence':
      return (
        <>
          <WholeLinesText
            {...roleTextSize('idiomEssence')}
            testID="idiom-definition"
            accessibilityLabel={withoutStress(tab.definition)}
            {...voice}
            {...turnActions}
            style={[
              typeStyle('idiomEssence', tokens),
              // «Суть» is larger than a Definition, and grows with it at the user's font size.
              roleAt(
                'idiomEssence',
                (sizes.definition.fontSize * typeRoles.idiomEssence.size) /
                  typeRoles.definition.size,
              ),
              { color: colors.ink },
            ]}
          >
            {capitalised(tab.definition, voice.accessibilityLanguage)}
          </WholeLinesText>
          <NumberedDefinitions definitions={tab.meanings} style={body} />
          {sourceTab ? null : (
            <SourceLine
              testID="idiom-source"
              template={editionStrings.idiomCard.source}
              sourceNames={tab.sourceNames}
            />
          )}
        </>
      );
    case 'origin':
      return (
        <WholeLinesText
          {...roleTextSize('idiomEtymology')}
          testID="idiom-etymology"
          accessibilityLabel={withoutStress(tab.etymology)}
          {...voice}
          style={[typeStyle('idiomEtymology', tokens), { color: colors.ink }]}
        >
          {capitalised(tab.etymology, voice.accessibilityLanguage)}
        </WholeLinesText>
      );
    case 'example': {
      const [first, ...rest] = tab.examples;
      return (
        <>
          <View style={styles.quote}>
            <ExampleMark testID="idiom-example-mark" edge="open" />
            {/* The first Example is the tab's large quote, closed by a mark like the one over it (owner 14.11). */}
            <ExampleText
              testID="idiom-example"
              example={first}
              size={sizes.definition}
              quoted={false}
            />
            <ExampleMark testID="idiom-example-close-mark" edge="close" />
          </View>
          {rest.map((example, index) => (
            <ExampleText key={index} example={example} size={sizes.example} quoted={false} />
          ))}
        </>
      );
    }
  }
}

const styles = StyleSheet.create({
  header: { gap: space[2] },
  quote: { gap: exampleMark.gap },
});
