import { useComposition } from './composition';
import { useSubscribed } from './opening';

/** Whether the onboarding is open over the app. */
export function useOnboardingOpen(): boolean {
  const { onboarding } = useComposition();
  return useSubscribed(onboarding, (module) => module.state.status !== 'finished');
}
