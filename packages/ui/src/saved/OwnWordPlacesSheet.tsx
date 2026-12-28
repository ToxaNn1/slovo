import type { OwnWordPlace } from '@slovo/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { capitalised } from '../entries/capitalised';
import { BottomSheet, SheetScrollView } from '../primitives/BottomSheet';
import { Mascot } from '../primitives/Mascot';
import { PressedTile } from '../primitives/PressedTile';
import { WholeWordsText } from '../primitives/WholeWordsText';
import { useEdition } from '../providers/EditionProvider';
import { useCompactLayout } from '../providers/FontSizeProvider';
import { useInterfaceSounds } from '../providers/InterfaceSoundsProvider';
import { useTokens } from '../providers/TokensProvider';
import { useTextScale } from '../text-scale';
import {
  ownWordPlaces,
  roleTextSize,
  space,
  STACK_AT_FONT_SCALE,
  typeStyle,
  withAlpha,
} from '../tokens';
import { PlacePicture } from './PlacePicture';
import { PlaceSwitch } from './PlaceSwitch';

/** How far a title too wide for its line shrinks. */
const TITLE_LEAST = 0.5;

/** One place of the sheet: whether it shows Own Words, its name and what turning it on does. */
export interface OwnWordPlaceRow {
  readonly place: OwnWordPlace;
  readonly shown: boolean;
  readonly label: string;
  readonly line: string;
}

/**
 * The sheet «Де показувати» (boards QdA of 28.12.2026): the title plate with
 * the Mascot beside it, a row per place with a picture of how the reader's
 * word looks there, its name, its switch and one line, and the button that
 * closes the sheet. A tap anywhere on a row turns its switch at once. While
 * every place is off the Mascot sleeps and a line says the words are shown
 * nowhere.
 */
export function OwnWordPlacesSheet({
  visible,
  places,
  word,
  clock,
  texts,
  onChange,
  onClose,
  testID = 'own-words-places-sheet',
}: {
  visible: boolean;
  places: readonly OwnWordPlaceRow[];
  /** The word the pictures show. */
  word: string;
  /** The time on the picture of a locked phone, as the reader's notification comes. */
  clock: string;
  texts: { readonly title: string; readonly done: string; readonly noneShown: string };
  onChange: (place: OwnWordPlace, shown: boolean) => void;
  onClose: () => void;
  testID?: string;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const sounds = useInterfaceSounds();
  const layout = ownWordPlaces[useCompactLayout() ? 'compact' : 'regular'];
  const none = places.every(({ shown }) => !shown);
  // The scroll reaches the sheet's edges, so it cuts nothing of a switch's ring.
  const side = space[5] - layout.sideOut;
  return (
    <BottomSheet visible={visible} onClose={onClose} testID={testID}>
      <View
        style={[
          styles.content,
          { gap: layout.gap, paddingTop: layout.top, marginHorizontal: 0 - layout.sideOut },
        ]}
      >
        <View style={styles.head}>
          <TitlePlate title={texts.title} />
          <View style={styles.mascot}>
            <Mascot state={none ? 'sleeps' : 'happy'} width={layout.mascot} />
          </View>
        </View>
        {none && (
          <Text
            {...roleTextSize('placesNone')}
            {...voice}
            testID={`${testID}-none`}
            style={[typeStyle('placesNone', tokens), { color: colors.ink }]}
          >
            {texts.noneShown}
          </Text>
        )}
        <SheetScrollView
          testID={`${testID}-content`}
          style={{ marginHorizontal: 0 - side }}
          contentContainerStyle={{ paddingHorizontal: side, paddingBottom: layout.rowsBottom }}
        >
          {places.map((row) => (
            <PlaceRow key={row.place} row={row} word={word} clock={clock} onChange={onChange} />
          ))}
        </SheetScrollView>
        <View style={{ marginBottom: layout.foot }}>
          <PressedTile
            tone="accent"
            radius={ownWordPlaces.button.radius}
            accessibilityLabel={texts.done}
            onPress={() => {
              sounds.play('tap');
              onClose();
            }}
            faceStyle={[styles.button, { minHeight: layout.button }]}
            testID={`${testID}-cancel`}
          >
            <Text
              {...roleTextSize('buttonLabel')}
              {...voice}
              style={[typeStyle('buttonLabel', tokens), { color: colors.onAccent }]}
            >
              {texts.done}
            </Text>
          </PressedTile>
        </View>
      </View>
    </BottomSheet>
  );
}

/** The sheet's title on a turned plate with an accent edge, on one line. */
function TitlePlate({ title }: { title: string }) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const role = useCompactLayout() ? 'placesTitleCompact' : 'placesTitle';
  const edge = String(ownWordPlaces.plate.edge);
  return (
    <View
      style={[
        styles.plate,
        { backgroundColor: colors.ink, boxShadow: `${edge}px ${edge}px 0 ${colors.accent}` },
      ]}
    >
      <Text
        {...roleTextSize(role)}
        {...voice}
        accessibilityRole="header"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={TITLE_LEAST}
        style={[typeStyle(role, tokens), { color: colors.background }]}
      >
        {title}
      </Text>
    </View>
  );
}

/** One place: its picture, and its name and switch over its line. VoiceOver reads the row as one switch. */
function PlaceRow({
  row: { place, shown, label, line },
  word,
  clock,
  onChange,
}: {
  row: OwnWordPlaceRow;
  word: string;
  clock: string;
  onChange: (place: OwnWordPlace, shown: boolean) => void;
}) {
  const tokens = useTokens();
  const { colors, colorScheme } = tokens;
  const { voice } = useEdition();
  const compact = useCompactLayout();
  const layout = ownWordPlaces[compact ? 'compact' : 'regular'];
  const nameRole = compact ? 'placeNameCompact' : 'placeName';
  const lineRole = compact ? 'placeLineCompact' : 'placeLine';
  // At the largest text sizes the switch drops under the name instead of squeezing it.
  const stacked = useTextScale() > STACK_AT_FONT_SCALE;
  const testID = `own-words-place-${place}`;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={line}
      accessibilityState={{ checked: shown }}
      {...voice}
      onPress={() => {
        onChange(place, !shown);
      }}
      style={[
        styles.row,
        {
          paddingVertical: layout.rowPadding,
          borderTopColor: withAlpha(colors.ink, ownWordPlaces.lineAlpha[colorScheme]),
        },
      ]}
    >
      <PlacePicture
        place={place}
        word={shown ? capitalised(word, voice.accessibilityLanguage) : undefined}
        clock={clock}
        testID={`${testID}-picture`}
      />
      <View style={[styles.text, { gap: layout.textGap }]}>
        <View style={[styles.rowHead, stacked && styles.stackedHead]}>
          <View style={!stacked && styles.name}>
            <WholeWordsText
              {...roleTextSize(nameRole)}
              text={label}
              typeRole={nameRole}
              style={[typeStyle(nameRole, tokens), { color: colors.ink }]}
            />
          </View>
          <PlaceSwitch value={shown} />
        </View>
        <Text
          {...roleTextSize(lineRole)}
          style={[typeStyle(lineRole, tokens), { color: colors.muted }]}
        >
          {line}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { flexShrink: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[4],
  },
  plate: {
    flexShrink: 1,
    paddingVertical: ownWordPlaces.plate.paddingVertical,
    paddingHorizontal: ownWordPlaces.plate.paddingHorizontal,
    transform: [{ rotate: `${String(ownWordPlaces.plate.turn)}deg` }],
  },
  // The Mascot keeps room around its figure; the plate stands beside the figure itself.
  mascot: { margin: 0 - space[4] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: ownWordPlaces.row.gap,
    borderTopWidth: ownWordPlaces.row.line,
  },
  text: { flex: 1 },
  rowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: ownWordPlaces.row.headGap,
  },
  stackedHead: { flexDirection: 'column', alignItems: 'stretch' },
  name: { flex: 1 },
  button: { alignItems: 'center', justifyContent: 'center' },
});
