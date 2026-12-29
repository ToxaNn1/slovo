import { Redirect } from 'expo-router';

import { editionStrings } from '@/edition/edition';
import { useEditionInEffect } from '@/edition/remote-switches';
import { useSegmentParam } from '@/route-params';
import { OwnWordScreen } from '@/saved/own-word-screen';

/**
 * An Own Word opened from the Feed, a notification or the widget: beside the
 * tabs, not in Saved, so the way back is the screen the reader was on, the
 * Feed on the very card. This hidden tab stays mounted, so each word is drawn afresh.
 */
export default function OwnWordRoute() {
  const ownWordId = useSegmentParam('ownWordId');
  if (!useEditionInEffect().isFeatureEnabled('ownWords')) return <Redirect href="/feed" />;
  return (
    <OwnWordScreen
      key={ownWordId}
      ownWordId={ownWordId}
      stack="link"
      back={editionStrings.tabs.home}
    />
  );
}
