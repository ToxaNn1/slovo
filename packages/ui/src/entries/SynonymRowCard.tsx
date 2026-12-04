import type { ReactNode } from 'react';
import {
  STRESS_MARK,
  selfCheckSynonymRowCard,
  stressLabel,
  withoutStress,
  type SynonymRowCardModel,
  type SynonymRowMemberModel,
} from '@slovo/core';
import { Pressable, StyleSheet, View } from 'react-native';

import { useWholeBlock, WholeLinesText } from '../primitives/WholeLines';
import { EntryKicker } from './EntryKicker';
import { KickerRow } from './KickerRow';
import { fill, useEdition } from '../providers/EditionProvider';
import { useWordTextSizes, type TextSize } from '../providers/FontSizeProvider';
import { Wedge } from '../primitives/Wedge';
import {
  entryCardFrame,
  roleAt,
  space,
  synonymRowList,
  titleSize,
  typeRoles,
  typeStyle,
  wedges,
  roleTextSize,
} from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { usePageTurnActions } from '../primitives/VerticalPager';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useFlyingText } from './reveal';
import { ExampleText } from './WordCard';
import { capitalised } from './capitalised';
import { SourceLine } from './SourceLine';
import { CardTabs } from './CardTabs';
import { synonymRowPagesOf, type SynonymRowPage } from './word-tabs';
import { useCardFeatures } from './card-features';

/**
 * The Synonym Row card's blocks inside the Entry card's frame (board XEntry2
 * e8), under its head (`EntryCardHead`: the kicker «СИНОНІМИ» over the dominant
 * on one line with its stressed vowel in red and the red bar): the meaning, the members in the row's order
 * one per row with their Stress and, at the row's right end, their shade
 * notes, the Example and, when the row has sources, a line
 * naming them. A member the Core links to a Word is a button that opens it;
 * any other member is plain text. VoiceOver reads each member after the
 * head. Under Self-check it keeps only the head; the Entry card draws the button that reveals the rest
 * under them. The members sit four to a page, a tab each
 * («Ряд · 1/2»), the meaning on the first page and the Example and the
 * sources on the last. With `sourceTab` the sources leave the
 * last page for their own last tab «Джерело».
 */
export function SynonymRowCardBody({
  card,
  concealed,
  onOpenWord,
}: {
  card: SynonymRowCardModel;
  /** Self-check: nothing under the head. */
  concealed: boolean;
  /** Opens the Word a linked member names, Hidden or out of the Mix alike. */
  onOpenWord: ((wordId: string) => void) | undefined;
}) {
  const { sourceTab } = useCardFeatures();
  const strings = useEdition().strings.synonymRowCard;
  const shown = selfCheckSynonymRowCard({ card, concealed });

  return (
    <>
      {shown.concealed ? null : (
        <CardTabs
          testID="synonymRow"
          tabs={synonymRowPagesOf(shown.card)}
          sources={sourceTab ? card.sourceNames : undefined}
          nameOf={(page) =>
            fill(strings.page, { page: String(page.number), pages: String(page.pages) })
          }
        >
          {(page) => (
            <SynonymRowContent
              card={shown.card}
              page={page}
              sourceLine={!sourceTab}
              onOpenWord={onOpenWord}
            />
          )}
        </CardTabs>
      )}
    </>
  );
}

/**
 * One page of the revealed row at the font size of the frame it sits in: its
 * members, the meaning on the first page, the Example and the sources on the
 * last. Without `sourceLine` the sources sit in the «Джерело» tab instead.
 */
function SynonymRowContent({
  card,
  page,
  sourceLine,
  onOpenWord,
}: {
  card: SynonymRowCardModel;
  page: SynonymRowPage;
  sourceLine: boolean;
  onOpenWord: ((wordId: string) => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const sizes = useWordTextSizes();
  const edition = useEdition();
  const { voice } = edition;
  const strings = edition.strings.synonymRowCard;
  const turnActions = usePageTurnActions();
  const first = page.number === 1;
  const last = page.number === page.pages;
  const { firstIndex, members } = page;
  const memberSize = roleAt(
    'synonymMember',
    (sizes.definition.fontSize * typeRoles.synonymMember.size) / typeRoles.definition.size,
  );
  return (
    <>
      {first && (
        <WholeLinesText
          {...roleTextSize('definition')}
          testID="synonym-row-meaning"
          // The voices break a word at its Stress mark, so VoiceOver reads the text without it.
          accessibilityLabel={withoutStress(card.meaning)}
          {...voice}
          {...turnActions}
          style={[typeStyle('definition', tokens), sizes.definition, { color: colors.ink }]}
        >
          {capitalised(card.meaning, voice.accessibilityLanguage)}
        </WholeLinesText>
      )}
      <View testID="synonym-row-members">
        {members.map((member, index) => (
          <Member
            key={firstIndex + index}
            testID={`synonym-row-member-${String(firstIndex + index)}`}
            member={member}
            size={{ fontSize: memberSize.fontSize, lineHeight: memberSize.lineHeight }}
            topLine={index > 0}
            onOpenWord={onOpenWord}
          />
        ))}
      </View>
      {!last || card.example === undefined ? null : (
        <ExampleText testID="synonym-row-example" example={card.example} size={sizes.example} />
      )}
      {!last || !sourceLine ? null : (
        <SourceLine
          testID="synonym-row-source"
          template={strings.source}
          sourceNames={card.sourceNames}
        />
      )}
    </>
  );
}

/**
 * One member's row: its text with Stress and, at the row's right end, its
 * shade note, under a hairline unless it is the first. A member linked to a
 * Word is a button in the accent colour; any other is plain text. A clamped
 * card shows the row whole or not at all, so its headword is never cut or
 * faded (owner check 29.11).
 */
function Member({
  member,
  size,
  topLine,
  testID,
  onOpenWord,
}: {
  member: SynonymRowMemberModel;
  size: TextSize;
  /** The hairline over the row, between it and the one above. */
  topLine: boolean;
  testID: string;
  onOpenWord: ((wordId: string) => void) | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const { wordId, shadeNote } = member;
  const spoken = stressLabel(strings.wordCard, member.text, member.stressedVowels);
  const label = shadeNote === undefined ? spoken : `${spoken}, ${shadeNote}`;
  const whole = useWholeBlock();
  const rowStyle = [
    styles.member,
    { borderTopWidth: topLine ? synonymRowList.line : 0, borderTopColor: colors.line },
  ];
  const text = (
    <>
      <View style={styles.memberText}>
        <WholeWordsText
          {...roleTextSize('synonymMember')}
          testID={`${testID}-text`}
          text={capitalised(member.text, voice.accessibilityLanguage)}
          typeRole="synonymMember"
          size={size}
          style={[
            typeStyle('synonymMember', tokens),
            { color: wordId === undefined ? colors.ink : colors.accentText },
          ]}
        />
      </View>
      {shadeNote === undefined ? null : (
        <WholeLinesText
          {...roleTextSize('shadeNote')}
          testID={`${testID}-shade`}
          style={[typeStyle('shadeNote', tokens), styles.shade, { color: colors.muted }]}
        >
          {capitalised(shadeNote, voice.accessibilityLanguage)}
        </WholeLinesText>
      )}
    </>
  );
  const row =
    wordId === undefined ? (
      <View testID={testID} accessible accessibilityLabel={label} {...voice} style={rowStyle}>
        {text}
      </View>
    ) : (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        {...voice}
        disabled={onOpenWord === undefined}
        // A short member grows to a full touch target.
        hitSlop={{ top: space[2], bottom: space[2], left: space[1], right: space[1] }}
        onPress={() => onOpenWord?.(wordId)}
        style={rowStyle}
      >
        {text}
      </Pressable>
    );
  // A plain view around the row reports it as one block, a button or not.
  return <View {...whole}>{row}</View>;
}

const styles = StyleSheet.create({
  header: { gap: space[2] },
  // A member over its shade note, both at the left: one column, nothing to squeeze.
  member: {
    gap: space[1],
    paddingVertical: synonymRowList.rowPadding,
  },
  // A member keeps its width whole; one wider than the row shrinks to fit it, never split.
  memberText: { maxWidth: '100%' },
  shade: { fontStyle: 'normal' },
});
