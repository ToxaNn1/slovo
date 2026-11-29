import { mountFreestyleFrame } from '@slovo/studio-scenes/freestyle-frame';

import { startFrameRecorder } from './features/freestyle/frame-recording';
import { RECORD_QUERY } from './features/freestyle/record-protocol';

/*
 * The frame page of a free-style video (#2256), served on its own policy and
 * always opened in a sandboxed frame: the page's Player, or with `?record`
 * the recorder of the browser fallback.
 */
if (new URLSearchParams(location.search).has(RECORD_QUERY)) {
  startFrameRecorder();
} else {
  const root = document.getElementById('root');
  if (root === null) throw new Error('freestyle-frame.html has no #root');
  mountFreestyleFrame(root);
}
