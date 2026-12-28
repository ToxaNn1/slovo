import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { Icon } from '../primitives/Icon';
import { rowActionProps, type RowAction } from '../primitives/SwipeableRow';
import { Wedge } from '../primitives/Wedge';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { collectionCard, collectionMarks, entryRow, typeStyle, roleTextSize } from '../tokens';

/** The fills of the cards in turn: panel, ink, sunken. */
const FILLS = ['panel', 'ink', 'sunken'] as const;

type Fill = (typeof FILLS)[number];

/** The fill of the Collection at a place among the Collections, on its card and on its cover. */
export function collectionFillAt(index: number): Fill {
  return FILLS[index % FILLS.length] ?? 'panel';
}

/**
 * The paint of the Collection at a place among the Collections: its ground, the
 * ink of its text and the colour of its mark, in turn: panel, warm or cream, then sunken.
 */
function useCollectionPaint(index: number): { ground: string; ink: string; mark: string } {
  const { colors, colorScheme } = useTokens();
  return {
    panel: { ground: colors.panel, ink: colors.onPanel, mark: colors.onPanel },
    // On light the panel is the ink itself, so the second fill is the warm one; on dark it is cream.
    ink:
      colorScheme === 'light'
        ? { ground: colors.highlight, ink: colors.ink, mark: colors.accent }
        : { ground: colors.ink, ink: colors.background, mark: colors.accent },
    sunken: { ground: colors.surfaceSunken, ink: colors.ink, mark: colors.accent },
  }[collectionFillAt(index)];
}

/** An action a card offers to VoiceOver as a custom action, such as rename or delete. */
export type CollectionCardAction = Pick<RowAction, 'name' | 'accessibilityLabel' | 'onPress'>;

/**
 * A Collection's card on the Collections screen: its mark, its name in two
 * lines at most and how many Entries it holds. The cards take their fill in
 * turn by their place, panel, warm or cream, then sunken, and their mark in turn too. A
 * tap opens the Collection, a long press its menu; the actions go to
 * VoiceOver as custom actions. «Мої слова» wears the card too, with neither: it
 * cannot be renamed, deleted or shared.
 */
export function CollectionCard({
  index,
  name,
  count,
  accessibilityLabel,
  actions = [],
  onPress,
  onLongPress,
  testID,
}: {
  /** The card's place among the cards, which picks its fill and its mark. */
  index: number;
  name: string;
  /** The Entries it holds, in the Edition's plural form, e.g. «17 слів». */
  count: string;
  /** The Collection as VoiceOver reads it, e.g. «Для листів, 17 слів». */
  accessibilityLabel: string;
  actions?: readonly CollectionCardAction[];
  /** Opens the Collection. */
  onPress: () => void;
  /** Opens the Collection's menu. */
  onLongPress?: () => void;
  testID?: string;
}) {
  const tokens = useTokens();
  const { voice } = useEdition();
  const paint = useCollectionPaint(index);
  const mark = collectionMarks[index % collectionMarks.length] ?? collectionMarks[0];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      {...rowActionProps(actions)}
      {...voice}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: paint.ground },
        pressed && styles.pressed,
      ]}
    >
      <Wedge
        points={mark}
        color={paint.mark}
        width={collectionCard.mark}
        height={collectionCard.mark}
      />
      <View style={styles.text}>
        {/* The name takes up to three lines of whole words at the size of its neighbours, shrinking
            no further than `nameFloor` and ending in «…» past it; the card grows with a larger text
            (#2257, app pass 07.12). */}
        <WholeWordsText
          {...roleTextSize('collectionCardName')}
          text={name}
          typeRole="collectionCardName"
          lines={collectionCard.nameLines}
          leastScale={collectionCard.nameFloor}
          style={[typeStyle('collectionCardName', tokens), { color: paint.ink }]}
        />
        <Text
          {...roleTextSize('collectionCardCount')}
          numberOfLines={1}
          style={[typeStyle('collectionCardCount', tokens), styles.count, { color: paint.ink }]}
        >
          {count}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * The first card of the Collections grid (board 09): a dashed outline as tall
 * as a Collection's card, the red «+» tile at the top and «Нова колекція» at
 * the foot. A tap asks for a new Collection.
 */
export function NewCollectionCard({
  label,
  onPress,
  testID,
}: {
  /** «Нова колекція», in the Edition's language. */
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const { plus } = collectionCard;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...voice}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        styles.newCard,
        { borderColor: colors.ink },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.plusEdge, { backgroundColor: colors.accentEdge }]}>
        <View style={[styles.plus, { backgroundColor: colors.accent }]}>
          <Icon name="plus" size={plus.glyph} color={colors.onAccent} />
        </View>
      </View>
      <WholeWordsText
        {...roleTextSize('collectionCardName')}
        text={label}
        typeRole="collectionCardName"
        lines={2}
        style={[typeStyle('collectionCardName', tokens), { color: colors.ink }]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: collectionCard.radius,
    flex: 1,
    minWidth: 0,
    minHeight: collectionCard.height,
    padding: collectionCard.padding,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  newCard: { borderWidth: collectionCard.newBorder, borderStyle: 'dashed' },
  plusEdge: {
    alignSelf: 'flex-start',
    borderRadius: collectionCard.plus.radius,
    paddingBottom: collectionCard.plus.depth,
  },
  plus: {
    width: collectionCard.plus.side,
    height: collectionCard.plus.side,
    borderRadius: collectionCard.plus.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: entryRow.pressedOpacity },
  text: { gap: collectionCard.textGap },
  count: { opacity: collectionCard.countOpacity },
});
