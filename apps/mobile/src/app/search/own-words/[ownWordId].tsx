import { Redirect } from 'expo-router';

import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useSegmentParam } from '@/route-params';
import { OwnWordScreen } from '@/saved/own-word-screen';

/** An Own Word a Search result opens. */
export default function SearchOwnWordScreen() {
  const ownWordId = useSegmentParam('ownWordId');
  if (!useEditionInEffect().isFeatureEnabled('ownWords')) return <Redirect href="/search" />;
  return <OwnWordScreen ownWordId={ownWordId} stack="search" back={editionStrings.search.title} />;
}
