import { createContext, useContext, type ReactNode } from 'react';

const MascotShownContext = createContext(true);

/**
 * Says whether the Mascot shows below: the Edition's `mascot` Feature Switch
 * in effect. While it is off the Mascot shows nowhere, and every place that
 * holds it closes up as if it had none.
 */
export function MascotShownProvider({ shown, children }: { shown: boolean; children: ReactNode }) {
  return <MascotShownContext value={shown}>{children}</MascotShownContext>;
}

/** Whether the Mascot shows; it does outside a provider. */
export function useMascotShown(): boolean {
  return useContext(MascotShownContext);
}
