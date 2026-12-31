import { useOnFeedPhoto } from '../providers/FeedBackgroundProvider';
import { useOnAccent } from './on-accent';

/**
 * Whether a part of the Feed draws calmer: straight over a Feed Background,
 * with no plates, frames, rules or date (mock «А», owner 31.12, a look to try).
 * Not on the red card of the closed Word of the Day, which keeps its own
 * ground. The look is this hook, `calmLook` in the tokens and `WordChipLine`:
 * the hook answering `false` turns it off.
 */
export function useCalmLook(): boolean {
  const onPhoto = useOnFeedPhoto();
  const onAccent = useOnAccent();
  return onPhoto && !onAccent;
}
