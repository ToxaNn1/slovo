import type { OwnWordPlace } from '@slovo/core';
import { NavigationRow, SettingsGroup, SwitchRow, TitledSheet } from '@slovo/ui';
import { useState } from 'react';

import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useOwnWordPlaces } from '@/saved/own-words';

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
 * Own Words besides Review, Collections and Search, with one line of what it
 * does. A switch takes effect at once; «Готово» only closes the sheet. «Ігри»
 * stands there only while «Пари», the one Game Mode that asks Own Words, is on.
 */
export function OwnWordPlacesRow() {
  const { places, setPlace } = useOwnWordPlaces();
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
      <TitledSheet
        visible={visible}
        title={strings.title}
        cancelLabel={strings.done}
        onClose={() => {
          setVisible(false);
        }}
        testID="own-words-places-sheet"
      >
        <SettingsGroup>
          {PLACES.filter((place) => place !== 'games' || pairs).map((place) => (
            <SwitchRow
              key={place}
              testID={`own-words-place-${place}`}
              label={strings[place].label}
              subtitle={strings[place].line}
              value={places[place]}
              onChange={(shown) => {
                setPlace(place, shown);
              }}
            />
          ))}
        </SettingsGroup>
      </TitledSheet>
    </>
  );
}
