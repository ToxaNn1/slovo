import type { ReactNode } from 'react';
import { selfCheckTipCard, withoutStress, type TipCardModel } from '@slovo/core';
import { StyleSheet, View } from 'react-native';

import { WholeLinesText } from '../primitives/WholeLines';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { EntryKicker } from './EntryKicker';
import { KickerRow } from './KickerRow';
import { LinkChips } from './LinkChips';
import { fill, useEdition } from '../providers/EditionProvider';
import type { TextSize } from '../providers/FontSizeProvider';
import { Wedge } from '../primitives/Wedge';
import { entryCardFrame, space, titleSize, typeStyle, wedges, roleTextSize } from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { usePageTurnActions } from '../primitives/VerticalPager';
import { NonStandardForm } from './CorrectionCard';
import { capitalised } from './capitalised';
import { SourceLine } from './SourceLine';
import { CardTabs } from './CardTabs';
import { tipTabsOf, type TipTab } from './tip-tabs';
import { useCardFeatures } from './card-features';

/**
 * The Tip card's blocks inside the Entry card's frame (board XEntry2 e9), under
 * its head (`EntryCardHead`, the kicker «ПОРАДА» and the title over the red bar):
 * the non-standard form under «Так часто кажуть» when the Tip has one (kept
 * though the board has none, owner 13.11), then the rest: the one tab
 * «Правило», so no tab bar: the
 * explanation, the standard form and the Example's text in chips, and the
 * source line; with the card's `sourceTab` the sources leave it for a last tab «Джерело»,
 * and with its `tipExceptions` a Tip with exceptions gets «Винятки»
 * after it, their text and words in chips. VoiceOver reads each form with
 * its label. Under Self-check it keeps the non-standard form; the Entry card draws the button that reveals
 * the rest under them.
 */
export function TipCardBody({
  card,
  concealed,
}: {
  card: TipCardModel;
  /** Self-check: only the non-standard form under the head. */
  concealed: boolean;
}) {
  const { sourceTab, tipExceptions } = useCardFeatures();
  const strings = useEdition().strings.tipCard;
  const shown = selfCheckTipCard({ card, concealed });
  const { nonStandardForm } = shown.card;

  return (
    <>
      {nonStandardForm === undefined ? null : (
        <NonStandardForm
          testID="tip-non-standard"
          form={nonStandardForm}
          spoken={withoutStress(nonStandardForm)}
        />
      )}
      <CardTabs
        testID="tip"
        tabs={tipTabsOf(card, { exceptions: tipExceptions })}
        sources={sourceTab ? card.sourceNames : undefined}
        nameOf={({ key }) => strings.tabs[key]}
        disabled={shown.concealed}
      >
        {(tab) => <TipRule tab={tab} sourceLine={!sourceTab} />}
      </CardTabs>
    </>
  );
}

/**
 * A tab of board e9: «Правило», the explanation, the standard form and the
 * Example's text in chips, and the source line unless the sources have
 * their own tab «Джерело»; «Винятки» the same way, its text and its words in
 * chips, with no source line.
 */
function TipRule({ tab, sourceLine }: { tab: TipTab; sourceLine: boolean }) {
  const tokens = useTokens();
  const { voice, strings } = useEdition();
  return (
    <>
      <WholeLinesText
        {...roleTextSize('tipRule')}
        testID={tab.key === 'rule' ? 'tip-explanation' : 'tip-exceptions'}
        accessibilityLabel={withoutStress(tab.explanation)}
        {...voice}
        style={[typeStyle('tipRule', tokens), { color: tokens.colors.ink }]}
      >
        {capitalised(tab.explanation, voice.accessibilityLanguage)}
      </WholeLinesText>
      <LinkChips
        testID={tab.key === 'rule' ? 'tip-word' : 'tip-exception-word'}
        words={tab.chips}
        byIndex
      />
      {tab.key === 'rule' && sourceLine ? (
        <SourceLine
          testID="tip-source"
          template={strings.correctionCard.source}
          sourceNames={tab.sourceNames}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: space[2] },
});
