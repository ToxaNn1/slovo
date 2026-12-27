import { withoutStress, type CollectionItem } from '@slovo/core';
import { useId, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { EntryRow } from '../entries/EntryRow';
import { Button } from '../primitives/Button';
import { IconButton } from '../primitives/IconButton';
import { RowChevron } from '../primitives/RowChevron';
import { TakenOut } from '../primitives/TakenOut';
import { Wedge } from '../primitives/Wedge';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { fill, useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { collectionScreen, space, typeStyle, wedges, roleTextSize } from '../tokens';
import { OwnWordRow } from './OwnWordRow';

/**
 * The head of a Collection's screen (board 09): the back tile on the left and
 * «⋯» on the right, red while the Collection menu is open; under them the
 * Collection's name and how many Words it holds.
 */
export function CollectionHeader({
  name,
  count,
  back,
  menu,
}: {
  name: string;
  /** «5 слів», in the Edition's words. */
  count: string;
  back: { label: string; onPress: () => void; testID?: string };
  /** «⋯»: none while the Collection is gone. */
  menu?: { label: string; open: boolean; onPress: () => void; testID?: string } | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View style={styles.header}>
      <View style={styles.tiles}>
        <IconButton
          testID={back.testID}
          icon="back"
          accessibilityLabel={back.label}
          onPress={back.onPress}
        />
        {menu !== undefined && (
          <IconButton
            testID={menu.testID}
            icon="more"
            fill={menu.open ? 'accent' : 'sunken'}
            accessibilityLabel={menu.label}
            onPress={menu.onPress}
          />
        )}
      </View>
      {/* A long name shrinks to its widest word, never breaking inside one (app pass 07.12). */}
      <View style={styles.title}>
        <WholeWordsText
          {...roleTextSize('collectionTitle')}
          accessibilityRole="header"
          {...voice}
          text={name}
          typeRole="collectionTitle"
          style={[typeStyle('collectionTitle', tokens), { color: colors.ink }]}
        />
      </View>
      <Text
        {...roleTextSize('collectionWordCount')}
        testID="collection-count"
        {...voice}
        style={[typeStyle('collectionWordCount', tokens), { color: colors.muted }]}
      >
        {count}
      </Text>
    </View>
  );
}

/**
 * An Entry or an Own Word of a Collection on its screen (board 09): the Lemma
 * over its short meaning and the chevron on the right. A tap opens it; a swipe
 * (or the VoiceOver action) takes it out of this Collection only: the row folds
 * away, then `onRemove` runs, and the row stays folded until it resolves: one
 * that could not be taken out is back. Needs a `GestureHandlerRootView` above it.
 */
export function CollectionWordRow({
  item,
  collectionName,
  onPress,
  onRemove,
}: {
  item: CollectionItem;
  collectionName: string;
  onPress: () => void;
  onRemove: () => Promise<void>;
}) {
  const { strings } = useEdition();
  const { entries } = strings.collections;
  const [leaving, setLeaving] = useState(false);
  const shared = {
    onPress,
    accessory: <RowChevron tone="ink" size={collectionScreen.chevron} />,
    actions: [
      {
        name: 'remove',
        label: entries.remove,
        accessibilityLabel: fill(entries.removeLabel, {
          title: item.kind === 'entry' ? withoutStress(item.row.title) : item.word.text,
          name: collectionName,
        }),
        tone: 'destructive' as const,
        onPress: () => {
          setLeaving(true);
        },
      },
    ],
  };
  return (
    <TakenOut
      as="row"
      leaving={leaving}
      onGone={() => {
        void onRemove().then(() => {
          setLeaving(false);
        });
      }}
    >
      {item.kind === 'entry' ? (
        <EntryRow {...shared} row={item.row} testID={`collection-row-${item.entryId}`} />
      ) : (
        <OwnWordRow {...shared} word={item.word} testID={`collection-row-${item.word.ownWordId}`} />
      )}
    </TakenOut>
  );
}

/** «Поділитися посиланням» at the foot of a Collection's screen (board 09): the ink button with a red wedge. */
export function CollectionShareButton({
  label,
  onPress,
  busy = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  /** Whether the link is on the way from the backend: a spinner, and no tap. */
  busy?: boolean;
  testID?: string;
}) {
  const { colors } = useTokens();
  const gradient = useId();
  const { bottom } = useSafeAreaInsets();
  return (
    // The footer reaches `fade` up over the list and draws the fade inside its own box:
    // an Svg placed outside its parent's bounds never showed on iOS (01.12).
    <View pointerEvents="box-none" style={styles.footer}>
      {/* The list above fades into the button's ground, so a row cut at its edge reads
      as going on, not as hidden under it (app pass 29.11). */}
      <Svg pointerEvents="none" width="100%" height={collectionScreen.fade}>
        <Defs>
          <LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.background} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.background} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${gradient})`} />
      </Svg>
      {/* The button sits on the home indicator's edge, not a padding above it (07.12). */}
      <View
        style={[
          styles.button,
          {
            backgroundColor: colors.background,
            paddingBottom: Math.max(bottom, collectionScreen.footerBottom),
          },
        ]}
      >
        <Button
          testID={testID}
          variant="inverse"
          label={label}
          mark={
            <Wedge
              points={wedges.wedge}
              color={colors.accent}
              width={collectionScreen.mark.width}
              height={collectionScreen.mark.height}
            />
          }
          onPress={onPress}
          busy={busy}
          oneLine
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[3] },
  tiles: { flexDirection: 'row', justifyContent: 'space-between' },
  title: { marginTop: collectionScreen.titleTop, marginBottom: collectionScreen.countGap },
  footer: { marginTop: -collectionScreen.fade },
  button: { paddingHorizontal: space[5], paddingTop: collectionScreen.footerPadding },
});
