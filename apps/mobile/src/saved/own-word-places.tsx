import type { OwnWordPlace } from '@slovo/core';
import { NavigationRow, OwnWordPlacesSheet, SettingsGroup } from '@slovo/ui';
import { useState } from 'react';
import { Platform } from 'react-native';

import { useComposition } from '@/composition';
import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useSubscribed } from '@/opening';
import { useOwnWordList, useOwnWordPlaces } from '@/saved/own-words';

const { places: strings } = editionStrings.ownWords;

/** The places in the order the sheet lists them. */
const PLACES = [
  'feed',
  'games',
  'widget',
  'notifications',
] as const satisfies readonly OwnWordPlace[];

/**
 * The row «Де показувати» and its sheet: a switch for each place that may show
 * Own Words besides Review, Collections and Search, with a picture of the
 * reader's newest word there and one line of what it does. A switch takes
 * effect at once; «Готово» only closes the sheet. «Ігри» stands there only
 * while «Пари», the one Game Mode that asks Own Words, is on, and «Віджет»
 * only on iOS, as Android has no widget.
 */
export function OwnWordPlacesRow() {
  const { places, setPlace } = useOwnWordPlaces();
  const [newest] = useOwnWordList();
  // An Own Word comes in place of the day's first Word notification.
  const first = useSubscribed(useComposition().notifications, ({ state }) => state.schedule.first);
  const pairs = useEditionInEffect().isFeatureEnabled('gamePairs');
  const [visible, setVisible] = useState(false);
  return (
    <>
      <SettingsGroup>
        <NavigationRow
          testID="own-words-places"
          label={strings.title}
          onPress={() => {
            setVisible(true);
          }}
        />
      </SettingsGroup>
      <OwnWordPlacesSheet
        visible={visible}
        places={PLACES.filter(
          (place) => (place !== 'games' || pairs) && (place !== 'widget' || Platform.OS === 'ios'),
        ).map((place) => ({
          place,
          shown: places[place],
          ...strings[place],
        }))}
        word={newest?.text ?? strings.sampleWord}
        clock={first.replace(/^0/, '')}
        texts={strings}
        onChange={setPlace}
        onClose={() => {
          setVisible(false);
        }}
      />
    </>
  );
}
