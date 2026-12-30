import { Redirect } from 'expo-router';

import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useQueryParam, useSegmentParam } from '@/route-params';
import { OwnWordScreen } from '@/saved/own-word-screen';

/** An Own Word opened in Saved: from «Мої слова», «Вчу» or a Collection, whose name comes as `back`. */
export default function SavedOwnWordScreen() {
  const ownWordId = useSegmentParam('ownWordId');
  const back = useQueryParam('back') ?? editionStrings.tabs.saved;
  // Turned off remotely while the reader is on it: its tab goes, and so does the screen.
  if (!useEditionInEffect().isFeatureEnabled('ownWords')) return <Redirect href="/saved" />;
  return <OwnWordScreen ownWordId={ownWordId} stack="saved" back={back} />;
}
