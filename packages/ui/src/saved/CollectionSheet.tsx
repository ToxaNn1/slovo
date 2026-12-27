import type { Collection } from '@slovo/core';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { Button } from '../primitives/Button';
import { IconButton } from '../primitives/IconButton';
import { Mascot } from '../primitives/Mascot';
import { useNameSubmit } from '../primitives/useNameSubmit';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fill, useEdition } from '../providers/EditionProvider';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { useSchemeColors, useTokens } from '../providers/TokensProvider';
import {
  collectionCover,
  collectionSheet,
  oneLineBreakMode,
  pressedFade,
  roleTextSize,
  type TypeRole,
  typeStyle,
} from '../tokens';
import { CollectionCover, CollectionCoverPreview, CoverRow, NewCoverTile } from './CollectionCover';

/**
 * The «До колекції» sheet (redesign of 27.12, board 14B): the reader's Collections as covers in
 * two columns, a tap on one filing the Entry in it or taking it out at once; «Готово» only
 * closes. «Нова колекція», the first tile, or the one button of a reader with no Collections yet,
 * leads to a step of its own: the name field under the cover it is written on, «Створити», which
 * makes the Collection with the Entry in it and goes back to the covers, and a back tile. The
 * keyboard rises only on a tap on the field (owner 15.11). Needs a `SafeAreaProvider` above it.
 */
export function CollectionSheet({
  visible,
  collections,
  isFiled,
  onToggle,
  onCreate,
  onClose,
  onDismissed,
}: {
  visible: boolean;
  /** The Collections, newest first. */
  collections: readonly Collection[];
  /** Whether the Entry is in the Collection. */
  isFiled: (collectionId: string) => boolean;
  /** Files the Entry in the Collection, or takes it out. */
  onToggle: (collectionId: string, filed: boolean) => void;
  /**
   * Makes a Collection with the Entry in it; resolves to why the name is
   * refused, in the Edition's words, or nothing when it is made. Rejects when
   * the Collection could not be kept.
   */
  onCreate: (name: string) => Promise<string | undefined>;
  onClose: () => void;
  /** Runs once the sheet has slid away. */
  onDismissed?: (() => void) | undefined;
}) {
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onDismissed={onDismissed}
      top="grabber"
      testID="collection-sheet"
    >
      <SheetContent
        collections={collections}
        isFiled={isFiled}
        onToggle={onToggle}
        onCreate={onCreate}
        onClose={onClose}
      />
    </BottomSheet>
  );
}

function SheetContent({
  collections,
  isFiled,
  onToggle,
  onCreate,
  onClose,
}: Omit<Parameters<typeof CollectionSheet>[0], 'visible' | 'onDismissed'>) {
  const { strings } = useEdition();
  const { sheet } = strings.collections;
  const [naming, setNaming] = useState(false);
  const startNaming = () => {
    setNaming(true);
  };

  if (naming) {
    return (
      <NamingStep
        onCreate={onCreate}
        onLeave={() => {
          setNaming(false);
        }}
      />
    );
  }
  if (collections.length === 0) {
    return (
      <Blocks loose>
        <Title text={sheet.title} />
        <NoCollections onPress={startNaming} />
        <Button
          testID="collection-new"
          size="covers"
          label={sheet.newCollection}
          onPress={startNaming}
        />
      </Blocks>
    );
  }
  return (
    <Blocks>
      <Title text={sheet.title} />
      <Covers collections={collections} isFiled={isFiled} onToggle={onToggle} onNew={startNaming} />
      <Button testID="collection-done" size="covers" label={sheet.done} onPress={onClose} />
    </Blocks>
  );
}

/** The sheet's blocks one under another, no taller than the board leaves them; the covers scroll in them. */
function Blocks({ loose = false, children }: { loose?: boolean; children: ReactNode }) {
  const compact = useCompactLayout();
  const { height } = useWindowDimensions();
  const { tallest } = collectionSheet;
  return (
    <View
      style={[
        styles.blocks,
        loose && styles.loose,
        compact && styles.compact,
        { maxHeight: height * (compact ? tallest.compact : tallest.regular) },
      ]}
    >
      {children}
    </View>
  );
}

function Title({ text }: { text: string }) {
  const compact = useCompactLayout();
  return (
    <HeaderText
      text={text}
      role={compact ? 'collectionSheetTitleCompact' : 'collectionSheetTitle'}
    />
  );
}

function HeaderText({ text, role }: { text: string; role: TypeRole }) {
  const tokens = useTokens();
  const { voice } = useEdition();
  return (
    <WholeWordsText
      accessibilityRole="header"
      {...roleTextSize(role)}
      {...voice}
      text={text}
      typeRole={role}
      style={[typeStyle(role, tokens), { color: tokens.colors.ink }]}
    />
  );
}

/** «Нова колекція» and the reader's Collections, two in a row. */
function Covers({
  collections,
  isFiled,
  onToggle,
  onNew,
}: Pick<Parameters<typeof CollectionSheet>[0], 'collections' | 'isFiled' | 'onToggle'> & {
  onNew: () => void;
}) {
  const { strings, count } = useEdition();
  const { sheet, count: countText } = strings.collections;
  const covers = collections.map((collection, index) => {
    const filed = isFiled(collection.id);
    const holds = count(countText, collection.count);
    return (
      <CollectionCover
        key={collection.id}
        testID={`collection-row-${collection.id}`}
        index={index}
        name={collection.name}
        count={holds}
        filed={filed}
        accessibilityLabel={fill(sheet.rowLabel, { name: collection.name, count: holds })}
        onPress={() => {
          onToggle(collection.id, !filed);
        }}
      />
    );
  });
  const tiles = [
    <NewCoverTile key="new" testID="collection-new" label={sheet.newCollection} onPress={onNew} />,
    ...covers,
  ];
  const rows = Array.from({ length: Math.ceil(tiles.length / 2) }, (_, row) =>
    tiles.slice(row * 2, row * 2 + 2),
  );
  return (
    <SheetScrollView
      testID="collection-covers"
      style={styles.scroll}
      contentContainerStyle={styles.covers}
    >
      {rows.map((pair, row) => (
        <CoverRow key={pair[0]?.key ?? row} alone={pair.length === 1}>
          {pair}
        </CoverRow>
      ))}
    </SheetScrollView>
  );
}

/** The dashed frame of a reader with no Collections yet. A tap starts one too; VoiceOver has the button under it. */
function NoCollections({ onPress }: { onPress: () => void }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const compact = useCompactLayout();
  const { height, mascot } = collectionSheet.empty;
  return (
    <Pressable
      testID="collection-sheet-empty"
      accessible={false}
      onPress={onPress}
      style={({ pressed }) => [
        styles.empty,
        { borderColor: colors.ink, minHeight: compact ? height.compact : height.regular },
        pressed && styles.pressed,
      ]}
    >
      <Mascot state="waits" width={compact ? mascot.compact : mascot.regular} />
      <Text
        {...roleTextSize('collectionSheetEmpty')}
        {...voice}
        style={[typeStyle('collectionSheetEmpty', tokens), styles.centred, { color: colors.muted }]}
      >
        {strings.collections.sheet.empty}
      </Text>
    </Pressable>
  );
}

/** The step that names a new Collection. A refused name waits, with its reason, until it is changed. */
function NamingStep({
  onCreate,
  onLeave,
}: Pick<Parameters<typeof CollectionSheet>[0], 'onCreate'> & {
  /** Goes back to the covers: the Collection is made, or the reader thought better of it. */
  onLeave: () => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { strings, voice } = useEdition();
  const { sheet } = strings.collections;
  const compact = useCompactLayout();
  const [name, setName] = useState('');
  const { refusal, refused, clearRefusal, submit } = useNameSubmit(
    onCreate,
    'Could not make the Collection',
  );
  // A name with no letter yet, or one just refused, makes nothing.
  const unusable = name.trim() === '' || refused;

  async function create() {
    if (unusable) return;
    if (await submit(name)) onLeave();
  }

  return (
    <Blocks loose={!compact}>
      <View style={styles.stepHeader}>
        <IconButton
          testID="collection-new-back"
          icon="back"
          fill="sheet"
          accessibilityLabel={strings.back}
          onPress={onLeave}
        />
        <View style={styles.stepTitle}>
          <HeaderText
            text={sheet.newCollection}
            role={compact ? 'collectionStepTitleCompact' : 'collectionStepTitle'}
          />
        </View>
      </View>
      <CollectionCoverPreview name={name} refused={refused} />
      <View>
        <Text
          {...roleTextSize('collectionFieldLabel')}
          {...voice}
          // The field reads it as its own name.
          accessible={false}
          style={[typeStyle('collectionFieldLabel', tokens), styles.label, { color: colors.muted }]}
        >
          {sheet.namePlaceholder}
        </Text>
        <TextInput
          {...roleTextSize('collectionFieldText')}
          testID="collection-name"
          lineBreakModeIOS={oneLineBreakMode}
          accessibilityLabel={sheet.namePlaceholder}
          {...voice}
          value={name}
          onChangeText={(text) => {
            setName(text);
            clearRefusal();
          }}
          onSubmitEditing={() => void create()}
          // Keeps the field focused after a return, so a refused name can be corrected.
          submitBehavior="submit"
          returnKeyType="done"
          autoCapitalize="sentences"
          autoCorrect={false}
          spellCheck={false}
          selectionColor={colors.accent}
          style={[
            typeStyle('collectionFieldText', tokens),
            styles.field,
            {
              backgroundColor: colors.background,
              borderColor: refusal === undefined ? colors.ink : colors.accent,
              color: colors.ink,
            },
          ]}
        />
        {refusal !== undefined && <Refusal text={refusal} />}
      </View>
      <Button
        testID="collection-create"
        size="covers"
        label={sheet.create}
        disabled={unusable}
        onPress={() => void create()}
      />
    </Blocks>
  );
}

/** Why the name was not kept, after a red slanted «!». */
function Refusal({ text }: { text: string }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { ink: keyInk } = useSchemeColors('light');
  const { voice } = useEdition();
  return (
    <View style={styles.refusal}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.refusalMark, { backgroundColor: colors.accent }]}
      >
        <Text
          {...roleTextSize('collectionRefusalMark')}
          style={[typeStyle('collectionRefusalMark', tokens), { color: keyInk }]}
        >
          !
        </Text>
      </View>
      <Text
        {...roleTextSize('collectionRefusal')}
        testID="collection-refusal"
        {...voice}
        style={[typeStyle('collectionRefusal', tokens), styles.refusalText, { color: colors.ink }]}
      >
        {text}
      </Text>
    </View>
  );
}

const { empty, field, refusal, ringRoom } = collectionSheet;

const styles = StyleSheet.create({
  blocks: { flexShrink: 1, gap: collectionSheet.gap },
  loose: { gap: collectionSheet.looseGap },
  compact: { marginHorizontal: 0 - collectionSheet.compactOut },
  scroll: { marginHorizontal: 0 - ringRoom },
  covers: { padding: ringRoom, gap: collectionCover.gap.down },
  empty: {
    flexShrink: 1,
    borderWidth: collectionCover.add.border,
    borderStyle: 'dashed',
    borderRadius: empty.radius,
    alignItems: 'center',
    justifyContent: 'center',
    gap: empty.gap,
  },
  pressed: { opacity: pressedFade },
  centred: { textAlign: 'center' },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: collectionSheet.gap },
  stepTitle: { flex: 1, minWidth: 0 },
  label: { marginBottom: collectionSheet.labelGap },
  field: {
    minHeight: field.height,
    borderWidth: field.border,
    borderRadius: field.radius,
    paddingHorizontal: field.padding,
  },
  refusal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: refusal.gap,
    marginTop: collectionSheet.refusalTop,
  },
  refusalMark: {
    width: refusal.side,
    height: refusal.side,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ skewX: refusal.skew }],
  },
  refusalText: { flexShrink: 1 },
});
