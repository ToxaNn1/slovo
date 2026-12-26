import type { Collection } from '@slovo/core';
import { useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { BottomSheet } from '../primitives/BottomSheet';
import { ChoiceMark } from '../primitives/ChoiceMark';
import { fill, useEdition } from '../providers/EditionProvider';
import { Button } from '../primitives/Button';
import { SheetTitle } from '../primitives/SheetParts';
import { fitsWidth, UnseenMeasure, useTextFit } from '../primitives/TextFit';
import { WholeWordsText } from '../primitives/WholeWordsText';
import {
  oneLineBreakMode,
  minTouchTarget,
  sheetLayout,
  space,
  typeStyle,
  roleTextSize,
} from '../tokens';
import { useTokens } from '../providers/TokensProvider';
import { useNameSubmit } from '../primitives/useNameSubmit';

/**
 * The «До колекції» sheet (design 2c): the reader's Collections with a
 * checkbox and a count each, which apply at once; «+ Нова колекція» opens a
 * name field, and «Створити» makes the Collection with the Entry in it;
 * «Готово» only closes. The Collections are the Core's, and with none yet the
 * name field is open at once; the keyboard rises only on a tap on the field (owner 15.11). Needs a `SafeAreaProvider` above it.
 */
export function CollectionSheet({
  visible,
  entryTitle,
  collections,
  isFiled,
  onToggle,
  onCreate,
  onClose,
  onDismissed,
}: {
  visible: boolean;
  /** What the Entry's row leads with, shown over the Collections. */
  entryTitle: string;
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
      testID="collection-sheet"
    >
      <SheetContent
        entryTitle={entryTitle}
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
  entryTitle,
  collections,
  isFiled,
  onToggle,
  onCreate,
  onClose,
}: Omit<Parameters<typeof CollectionSheet>[0], 'visible'>) {
  const tokens = useTokens();
  const { colors, radii } = tokens;
  const { strings, voice, count } = useEdition();
  const sheet = strings.collections.sheet;
  const [creating, setCreating] = useState(collections.length === 0);
  const [name, setName] = useState('');
  const placement = useHeadwordPlacement(entryTitle);
  const list = useRef<ScrollViewInstance>(null);
  const { refusal, clearRefusal, submit } = useNameSubmit(
    onCreate,
    'Could not make the Collection',
  );

  // A name with no letter yet makes nothing, so «Створити» waits dimmed.
  const blank = name.trim() === '';

  async function create() {
    if (blank) return;
    if (await submit(name)) {
      setName('');
      setCreating(false);
    }
  }

  return (
    <>
      <View
        testID="collection-sheet-header"
        onLayout={placement.onHeaderLayout}
        style={placement.beside === false ? styles.headerStacked : styles.header}
      >
        <View
          testID="collection-sheet-title"
          onLayout={placement.onTitleLayout}
          style={styles.title}
        >
          <SheetTitle>{sheet.title}</SheetTitle>
        </View>
        {/* Beside the band while its widest word fits there at full size, else on a line of its
            own under it: shrunk to fit beside it, a long Lemma fell to a few points (#2258), and
            it never breaks inside a word (#2257). Hidden until the place is known. */}
        <View style={[styles.entry, placement.beside === undefined && styles.hidden]}>
          <WholeWordsText
            {...roleTextSize('sheetLemma')}
            {...voice}
            text={entryTitle}
            typeRole="sheetLemma"
            lines={2}
            style={[
              typeStyle('sheetLemma', tokens),
              styles.entryText,
              { color: colors.accentText },
            ]}
          />
        </View>
        {/* Every word of the title on its own line, at the size it is drawn at, to find the widest. */}
        <UnseenMeasure>
          <Text
            {...roleTextSize('sheetLemma')}
            testID="collection-sheet-entry-words"
            onTextLayout={placement.onWordsLayout}
            style={typeStyle('sheetLemma', tokens)}
          >
            {entryTitle.split(' ').join('\n')}
          </Text>
        </UnseenMeasure>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        ref={list}
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        // With the keyboard up the list is short: the name field and a refusal under it scroll into
        // view instead of sitting under «Готово» (final recheck 07.12).
        onContentSizeChange={() => {
          if (creating) list.current?.scrollToEnd();
        }}
      >
        {collections.map((collection, index) => {
          const filed = isFiled(collection.id);
          return (
            <Pressable
              key={collection.id}
              testID={`collection-row-${collection.id}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: filed }}
              accessibilityLabel={fill(sheet.rowLabel, {
                name: collection.name,
                count: count(strings.collections.count, collection.count),
              })}
              {...voice}
              onPress={() => {
                onToggle(collection.id, !filed);
              }}
              style={[
                styles.row,
                index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
              ]}
            >
              <ChoiceMark kind="checkbox" on={filed} />
              {/* At the largest text size the name keeps whole words, shrinking to fit (#2257). */}
              <View style={styles.name}>
                <WholeWordsText
                  {...roleTextSize('rowLabel')}
                  {...voice}
                  text={collection.name}
                  typeRole="rowLabel"
                  style={[typeStyle('rowLabel', tokens), { color: colors.ink }]}
                />
              </View>
              <Text
                {...roleTextSize('rowSub')}
                style={[typeStyle('rowSub', tokens), styles.count, { color: colors.muted }]}
                {...voice}
              >
                {count(strings.collections.count, collection.count)}
              </Text>
            </Pressable>
          );
        })}
        {creating ? (
          <View style={styles.creation}>
            <View style={styles.creationRow}>
              <TextInput
                {...roleTextSize('fieldText')}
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
                placeholder={sheet.namePlaceholder}
                placeholderTextColor={colors.muted}
                returnKeyType="done"
                autoCapitalize="sentences"
                autoCorrect={false}
                spellCheck={false}
                selectionColor={colors.accent}
                style={[
                  typeStyle('fieldText', tokens),
                  styles.field,
                  {
                    backgroundColor: colors.background,
                    borderColor: refusal === undefined ? colors.accent : colors.heart,
                    borderRadius: radii.button,
                    color: colors.ink,
                  },
                ]}
              />
              <Pressable
                testID="collection-create"
                accessibilityRole="button"
                {...voice}
                disabled={blank}
                accessibilityState={{ disabled: blank }}
                onPress={() => void create()}
                style={[
                  styles.create,
                  {
                    backgroundColor: blank ? colors.tile : colors.accent,
                    borderRadius: radii.button,
                  },
                  blank && { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
                ]}
              >
                <Text
                  {...roleTextSize('textButton')}
                  style={[
                    typeStyle('textButton', tokens),
                    { color: blank ? colors.muted : colors.background },
                  ]}
                >
                  {sheet.create}
                </Text>
              </Pressable>
            </View>
            {refusal !== undefined && (
              <Text
                {...roleTextSize('fieldProblem')}
                testID="collection-refusal"
                {...voice}
                style={[typeStyle('fieldProblem', tokens), { color: colors.ink }]}
              >
                {refusal}
              </Text>
            )}
          </View>
        ) : (
          <Pressable
            testID="collection-new"
            accessibilityRole="button"
            {...voice}
            onPress={() => {
              setCreating(true);
            }}
            style={styles.newCollection}
          >
            <Text
              {...roleTextSize('textButton')}
              style={[typeStyle('textButton', tokens), { color: colors.accentText }]}
            >
              {sheet.newCollection}
            </Text>
          </Pressable>
        )}
      </ScrollView>
      <Button testID="collection-done" label={sheet.done} onPress={onClose} />
    </>
  );
}

/**
 * Whether the Entry's title goes beside the sheet's title band: only when its widest word fits
 * the room the band leaves at full size; `undefined` until the header, the band and the words
 * are measured.
 */
function useHeadwordPlacement(title: string) {
  const { room: headerWidth, widest, onRoomLayout, onMeasureLayout } = useTextFit(title);
  const [titleWidth, setTitleWidth] = useState<number>();
  const beside =
    headerWidth === undefined || titleWidth === undefined || widest === undefined
      ? undefined
      : fitsWidth(widest, headerWidth - titleWidth - space[3]);
  return {
    beside,
    onHeaderLayout: onRoomLayout,
    onTitleLayout: (event: LayoutChangeEvent) => {
      if (event.nativeEvent.layout.width > 0) setTitleWidth(event.nativeEvent.layout.width);
    },
    onWordsLayout: onMeasureLayout,
  };
}

const styles = StyleSheet.create({
  // One line, the Entry's title beside the band to its foot: a wrapping row aligned on
  // baselines left a tall empty band under the turned title (app pass 29.11).
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    columnGap: space[3],
  },
  // The Entry's title on a line of its own under the band, at the right edge as beside it.
  headerStacked: { flexDirection: 'column', rowGap: space[2] },
  // Hugs the band in both layouts, so its measured width is the band's alone.
  title: { alignSelf: 'flex-start' },
  // A width of its own, never the text's: a view that hugs the text narrows as it shrinks.
  entry: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  hidden: { opacity: 0 },
  entryText: { textAlign: 'right' },
  list: { flexGrow: 0, flexShrink: 1 },
  row: {
    minHeight: sheetLayout.rowHeight,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[4],
    paddingVertical: space[2],
  },
  name: { flex: 1, minWidth: 0 },
  count: { flexShrink: 0 },
  newCollection: { minHeight: minTouchTarget, justifyContent: 'center', marginTop: space[3] },
  creation: { marginTop: space[3], gap: space[2] },
  creationRow: { flexDirection: 'row', gap: space[3] },
  field: {
    flex: 1,
    minHeight: sheetLayout.rowHeight,
    borderWidth: 1,
    paddingHorizontal: space[4],
  },
  create: {
    minHeight: sheetLayout.rowHeight,
    paddingHorizontal: space[5],
    alignItems: 'center',
    justifyContent: 'center',
  },
});
